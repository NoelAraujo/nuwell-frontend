import type { AlvoEquacao, DocumentoAnotacoesEquacao, MarcaEquacao, SeletorEquacao } from './types.ts';
import type { EstruturaEquacao } from './structure.ts';
import { resolverRegiaoMatriz } from './reconcile.ts';

export interface OpcoesPreviaMarca {
  tipo: MarcaEquacao['tipo'] | null;
  cor: string;
  rotulo?: string;
  marcaEditando?: string | null;
  seletor?: SeletorEquacao | null;
  /** O chamador usa `preview:...`: id canônico inválido de propósito, nunca persiste por acidente. */
  prefixo: string;
}

function rotuloDaPrevia(tipo: MarcaEquacao['tipo'], rotulo: string | undefined): string | undefined {
  if (tipo !== 'rotulo') return undefined;
  const texto = (rotulo ?? '').trim();
  return texto ? rotulo : 'Rótulo';
}

/** Cópia por leitura de propriedades (funciona com proxies reativos); sem structuredClone. */
function copiarSeletor(s: SeletorEquacao): SeletorEquacao | undefined {
  if (s.tipo === 'trecho' || s.tipo === 'matriz') return { tipo: s.tipo, inicio: s.inicio, fim: s.fim, latex: s.latex };
  if (s.tipo === 'regiaoMatriz')
    return {
      tipo: 'regiaoMatriz',
      matriz: s.matriz,
      linhas: [s.linhas[0], s.linhas[1]],
      colunas: [s.colunas[0], s.colunas[1]],
    };
  return undefined;
}

function copiarAlvo(a: AlvoEquacao): AlvoEquacao {
  const s = a.seletor;
  if (s.tipo === 'pendente') {
    const anterior = s.anterior ? copiarSeletor(s.anterior) : undefined;
    return {
      id: a.id,
      seletor: anterior
        ? ({ tipo: 'pendente', motivo: s.motivo, anterior } as SeletorEquacao)
        : { tipo: 'pendente', motivo: s.motivo },
    };
  }
  return { id: a.id, seletor: copiarSeletor(s) as SeletorEquacao };
}

function copiarMarca(m: MarcaEquacao): MarcaEquacao {
  const copia: MarcaEquacao = { id: m.id, alvo: m.alvo, tipo: m.tipo, cor: m.cor };
  if (m.rotulo !== undefined) copia.rotulo = m.rotulo;
  return copia;
}

/**
 * Documento apenas para pré-visualizar a marca no KaTeX. Puro: não muta entradas,
 * não valida contra o DOM e nunca deve ser salvo. Devolve o original se nada resolve.
 */
export function comPreviaDeMarca(
  documento: DocumentoAnotacoesEquacao,
  estrutura: EstruturaEquacao,
  options: OpcoesPreviaMarca,
): DocumentoAnotacoesEquacao {
  const { tipo, cor, prefixo } = options;
  if (!tipo) return documento;
  const rotulo = rotuloDaPrevia(tipo, options.rotulo);
  const marcas = documento.marcas ?? [];

  if (options.marcaEditando) {
    const id = options.marcaEditando;
    if (!marcas.some((m) => m.id === id)) return documento;
    const novas = marcas.map((m) => {
      const copia = copiarMarca(m);
      if (m.id !== id) return copia;
      copia.tipo = tipo;
      copia.cor = cor;
      if (rotulo !== undefined) copia.rotulo = rotulo;
      else delete copia.rotulo;
      return copia;
    });
    return {
      ...documento,
      alvos: documento.alvos.map(copiarAlvo),
      comentarios: documento.comentarios.map((c) => ({ ...c })),
      marcas: novas,
    };
  }

  const seletor = options.seletor ? copiarSeletor(options.seletor) : undefined;
  if (!seletor) return documento;
  const alvos = documento.alvos.map(copiarAlvo);
  const idAlvo = `${prefixo}-alvo`;
  let final: SeletorEquacao;

  if (seletor.tipo === 'trecho') {
    const ok = estrutura.nos.some(
      (n) => n.inicio === seletor.inicio && n.fim === seletor.fim && n.latex === seletor.latex,
    );
    if (!ok) return documento;
    final = seletor;
  } else if (seletor.tipo === 'matriz') {
    const ok = estrutura.matrizes.some(
      (m) => m.inicio === seletor.inicio && m.fim === seletor.fim && m.latex === seletor.latex,
    );
    if (!ok) return documento;
    final = seletor;
  } else if (seletor.tipo === 'regiaoMatriz') {
    const persistente = alvos.find((a) => a.id === seletor.matriz && a.seletor.tipo === 'matriz');
    let matrizId: string;
    if (persistente) {
      matrizId = persistente.id;
    } else {
      const transitoria = estrutura.matrizes.find((m) => m.id === seletor.matriz);
      if (!transitoria) return documento;
      const existente = alvos.find(
        (a) =>
          a.seletor.tipo === 'matriz' &&
          a.seletor.inicio === transitoria.inicio &&
          a.seletor.fim === transitoria.fim &&
          a.seletor.latex === transitoria.latex,
      );
      if (existente) matrizId = existente.id;
      else {
        matrizId = `${prefixo}-matriz`;
        alvos.push({
          id: matrizId,
          seletor: { tipo: 'matriz', inicio: transitoria.inicio, fim: transitoria.fim, latex: transitoria.latex },
        });
      }
    }
    final = { ...seletor, matriz: matrizId };
    if (!resolverRegiaoMatriz(final as Extract<SeletorEquacao, { tipo: 'regiaoMatriz' }>, estrutura, alvos))
      return documento;
  } else {
    return documento;
  }

  alvos.push({ id: idAlvo, seletor: final });
  const marca: MarcaEquacao = { id: `${prefixo}-marca`, alvo: idAlvo, tipo, cor };
  if (rotulo !== undefined) marca.rotulo = rotulo;
  return {
    ...documento,
    alvos,
    comentarios: documento.comentarios.map((c) => ({ ...c })),
    marcas: [...marcas.map(copiarMarca), marca],
  };
}
