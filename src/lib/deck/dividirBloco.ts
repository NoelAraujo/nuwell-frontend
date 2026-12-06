import { etapasEquacao } from '../block-studio/equacao/etapas.ts';
import type { Block, BlockId } from '../types.ts';
import { clonarJson } from './clonarJson.ts';
import { particionarUnidades, segmentarTexto, type IdiomaParticao } from './particionar.ts';

export interface OpcoesDividirBloco {
  /** `'slides'` divide em 2 partes equilibradas; `'animado'` pode gerar 2–4 blocos para revelação progressiva. */
  modo?: 'slides' | 'animado';
  idioma?: IdiomaParticao;
  idsExistentes?: ReadonlySet<BlockId>;
}

const ALIGNED_ENV = /\\begin\{aligned\*?\}([\s\S]*?)\\end\{aligned\*?\}/;

function proximoIdParte(baseId: BlockId, usados: Set<BlockId>): BlockId {
  let n = 2;
  let candidato = `${baseId}-${n}`;
  while (usados.has(candidato)) {
    n += 1;
    candidato = `${baseId}-${n}`;
  }
  usados.add(candidato);
  return candidato;
}

function fatiarEmGrupos<T>(itens: readonly T[], quantidade: number): T[][] {
  const grupos: T[][] = [];
  const total = itens.length;
  let inicio = 0;
  for (let i = 0; i < quantidade; i++) {
    const restantes = total - inicio;
    const gruposRestantes = quantidade - i;
    const tam = Math.ceil(restantes / gruposRestantes);
    grupos.push(itens.slice(inicio, inicio + tam));
    inicio += tam;
  }
  return grupos.filter((g) => g.length > 0);
}

/**
 * Quebra um único bloco longo (`texto`, `lista`, `equacao` com `aligned`, ou `codigo`)
 * em 2 ou mais blocos independentes. Retorna `null` se o bloco não tiver divisão útil.
 */
export function dividirBlocoEmPartes(bloco: Block, opcoes: OpcoesDividirBloco = {}): Block[] | null {
  const modo = opcoes.modo ?? 'slides';
  const idioma = opcoes.idioma ?? 'pt-BR';
  const usados = new Set<BlockId>(opcoes.idsExistentes ?? []);
  usados.add(bloco.id);

  const criarParte = <T extends Block>(indice: number, data: T['data']): T => {
    const id = indice === 0 ? bloco.id : proximoIdParte(bloco.id, usados);
    const base: Record<string, unknown> = { id, type: bloco.type, data };
    if (bloco.aparencia) base.aparencia = clonarJson(bloco.aparencia);
    return base as T;
  };

  if (bloco.type === 'texto') {
    const bruto = bloco.data.texto?.trim() ?? '';
    if (!bruto) return null;

    const paragrafos = bruto
      .split(/\r?\n\s*\r?\n/u)
      .map((p) => p.trim())
      .filter(Boolean);

    if (paragrafos.length >= 2) {
      const alvo = modo === 'animado' ? Math.min(4, paragrafos.length) : 2;
      const particao = particionarUnidades(paragrafos, alvo, idioma);
      const grupos = particao ? particao.grupos : fatiarEmGrupos(paragrafos, alvo);
      return grupos.map((g, idx) => criarParte(idx, { ...clonarJson(bloco.data), texto: g.join('\n\n') }));
    }

    const frases = segmentarTexto(bruto, idioma);
    if (!frases || frases.length < 2) return null;
    const alvo = modo === 'animado' ? Math.min(3, frases.length) : 2;
    const particao = particionarUnidades(frases, alvo, idioma);
    const grupos = particao ? particao.grupos : fatiarEmGrupos(frases, alvo);
    return grupos.map((g, idx) => criarParte(idx, { ...clonarJson(bloco.data), texto: g.join('').trim() }));
  }

  if (bloco.type === 'lista') {
    const itens = bloco.data.itens ?? [];
    if (itens.length < 2) return null;
    const alvo = modo === 'animado' ? Math.min(3, itens.length) : 2;
    const particao = particionarUnidades(itens, alvo, idioma);
    const gruposItens = particao ? particao.grupos : fatiarEmGrupos(itens, alvo);

    const estrutura = bloco.data.estrutura;
    const temEstruturaAlinhada = Array.isArray(estrutura) && estrutura.length === itens.length;
    let offset = 0;

    return gruposItens.map((grupo, idx) => {
      const dados = clonarJson(bloco.data);
      dados.itens = [...grupo];
      if (idx > 0) dados.titulo = '';
      if (temEstruturaAlinhada && estrutura) {
        dados.estrutura = clonarJson(estrutura.slice(offset, offset + grupo.length));
      } else {
        delete dados.estrutura;
      }
      offset += grupo.length;
      return criarParte(idx, dados);
    });
  }

  if (bloco.type === 'equacao') {
    const latex = bloco.data.latex ?? '';
    const etapas = etapasEquacao(latex, 1);
    if (!etapas.temAligned || etapas.linhas.length < 2) return null;
    const match = ALIGNED_ENV.exec(latex);
    if (!match || match.index === undefined) return null;

    const prefixo = latex.slice(0, match.index);
    const sufixo = latex.slice(match.index + match[0].length);
    const alvo = modo === 'animado' ? Math.min(3, etapas.linhas.length) : 2;
    const grupos = fatiarEmGrupos(etapas.linhas, alvo);

    return grupos.map((linhasGrupo, idx) => {
      const dados = clonarJson(bloco.data);
      dados.latex = `${prefixo}\\begin{aligned}${linhasGrupo.join('\\\\')}\\end{aligned}${sufixo}`;
      delete dados.linhasVisiveis;
      if (idx < grupos.length - 1) dados.legenda = '';
      return criarParte(idx, dados);
    });
  }

  if (bloco.type === 'codigo') {
    const linhas = (bloco.data.codigo ?? '').split('\n');
    const naoVazias = linhas.filter((l) => l.trim().length > 0);
    if (naoVazias.length < 4) return null;

    const alvo = modo === 'animado' ? Math.min(3, Math.floor(naoVazias.length / 2)) : 2;
    if (alvo < 2) return null;

    let cortes: number[];
    if (alvo === 2) {
      const meio = Math.ceil(linhas.length / 2);
      // Prefere cortar numa linha em branco próxima do meio, se existir
      let corte = meio;
      for (let delta = 0; delta <= 3; delta++) {
        if (meio + delta < linhas.length - 1 && linhas[meio + delta]?.trim() === '') {
          corte = meio + delta + 1;
          break;
        }
        if (meio - delta > 1 && linhas[meio - delta]?.trim() === '') {
          corte = meio - delta + 1;
          break;
        }
      }
      cortes = [corte, linhas.length];
    } else {
      cortes = [];
      for (let i = 1; i <= alvo; i++) {
        cortes.push(Math.round((linhas.length * i) / alvo));
      }
    }

    const destaquesOrig = bloco.data.linhasDestacadas ?? [];
    const partes: Block[] = [];
    let inicio = 0;
    for (let idx = 0; idx < cortes.length; idx++) {
      const fim = cortes[idx]!;
      const fatia = linhas.slice(inicio, fim);
      if (fatia.some((l) => l.trim().length > 0)) {
        const dados = clonarJson(bloco.data);
        dados.codigo = fatia.join('\n').replace(/^\n+|\n+$/g, '');
        if (idx > 0 && dados.titulo) dados.titulo = `${dados.titulo} (${idx + 1})`;
        if (destaquesOrig.length > 0) {
          const desloc = inicio;
          const novosDestaques = destaquesOrig.filter((ln) => ln > desloc && ln <= fim).map((ln) => ln - desloc);
          if (novosDestaques.length > 0) dados.linhasDestacadas = novosDestaques;
          else delete dados.linhasDestacadas;
        }
        partes.push(criarParte(partes.length, dados));
      }
      inicio = fim;
    }
    return partes.length >= 2 ? partes : null;
  }

  return null;
}

/** Verifica rapidamente se um bloco pode ser quebrado internamente em partes. */
export function blocoPodeSerDividido(bloco: Block, idioma: IdiomaParticao = 'pt-BR'): boolean {
  return dividirBlocoEmPartes(bloco, { modo: 'slides', idioma }) !== null;
}
