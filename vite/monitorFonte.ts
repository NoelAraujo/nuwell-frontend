/**
 * Monitor de fonte ao vivo no servidor (`projetos/<nome>/origem/` → `deck.ndjson`).
 *
 * Observa exclusivamente `projetos/<nome>/origem/` (nunca `deck.ndjson`) apenas para
 * projetos com `vinculo-fonte.json` em `modo: 'ao-vivo'` e `pausado: false`.
 * Recompila de forma debounced e serializada via `exclusive(nome)`, preservando o
 * último `deck.ndjson` válido no disco quando a fonte tem erro de sintaxe.
 */
import { createHash, randomUUID } from 'node:crypto';
import { watch, type FSWatcher } from 'node:fs';
import { lstat, mkdir, readFile, readdir, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, posix, resolve, sep } from 'node:path';
import { abrir, paraNDJSON, type Deck } from '../src/lib/deck/ndjson.ts';
import { arquivoValido, nomeValido, urlDaImagem } from '../src/lib/deck/projetos.ts';
import { converterBeamer } from '../src/lib/importacao/beamer.ts';
import { converterMarkdown } from '../src/lib/importacao/markdown.ts';
import {
  ARQUIVO_VINCULO_FONTE,
  arquivoEditavelDeFonte,
  arquivoTemporarioDeFonte,
  caminhoOrigemSeguro,
  detectarSlideModificado,
  type ArquivoOrigemResumo,
  type DiagnosticoFonte,
  type EstadoCompilacaoFonte,
  type EstadoMonitorFonte,
  type FormatoFonte,
  type VinculoFonteArquivo,
} from '../src/lib/importacao/vinculoFonte.ts';
import type { NucleoDeProjetos } from './projetos.ts';

const LIMITE_BYTES_ARQUIVO = 5 * 1024 * 1024;
const LIMITE_ARQUIVOS_ORIGEM = 500;
const DEBOUNCE_PADRAO_MS = 200;
const EXTENSAO_TEXTO_COMPILAVEL = /\.(?:tex|bib|md|markdown)$/i;

export interface OpcoesMonitorFonte {
  nucleo: NucleoDeProjetos;
  exclusive: <T>(nome: string, fn: () => Promise<T>) => Promise<T>;
  aoAtualizarDeck: (nome: string) => Promise<void>;
  aoEmitirEvento: (nome: string, evento: Record<string, unknown>) => void;
  debounceMs?: number;
}

interface EntradaOrigem {
  relativo: string;
  absoluto: string;
  tamanho: number;
  mtimeMs: number;
}

interface CacheAsset {
  mtimeMs: number;
  size: number;
  hash: string;
}

const MIME_ORIGEM_BINARIO: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.pdf': 'application/pdf',
};
const LIMITE_BYTES_BINARIO = 20 * 1024 * 1024;

function sha256Texto(texto: string) {
  return createHash('sha256').update(texto, 'utf8').digest('hex');
}
const sha256Bytes = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

function formatoDoPrincipal(principal: string): FormatoFonte {
  return /\.(?:md|markdown)$/i.test(principal) ? 'markdown' : 'latex';
}

function dentroDaRaiz(raizReal: string, alvoReal: string): boolean {
  return alvoReal === raizReal || alvoReal.startsWith(`${raizReal}${sep}`);
}

async function escreverAtomico(destino: string, conteudo: string | Uint8Array): Promise<void> {
  await mkdir(dirname(destino), { recursive: true });
  const temp = resolve(dirname(destino), `.${basename(destino)}.${randomUUID()}.tmp`);
  try {
    if (typeof conteudo === 'string') {
      await writeFile(temp, conteudo, 'utf8');
    } else {
      await writeFile(temp, conteudo);
    }
    await rename(temp, destino);
  } catch (erro) {
    await rm(temp, { force: true }).catch(() => {});
    throw erro;
  }
}

async function lerJsonSeExistir<T>(caminho: string): Promise<T | null> {
  try {
    const bruto = await readFile(caminho, 'utf8');
    return JSON.parse(bruto) as T;
  } catch (erro) {
    if ((erro as NodeJS.ErrnoException).code === 'ENOENT') return null;
    return null;
  }
}

function estadoInativo(caminhoOrigem = ''): EstadoMonitorFonte {
  return {
    modo: 'nenhum',
    estado: 'inativo',
    pausado: false,
    formato: null,
    principal: '',
    caminhoOrigem,
    seguirSlideEditado: true,
    ultimaAtualizacaoEm: '',
    dependencias: [],
    diagnosticos: [],
  };
}

export function criarMonitorFonte(opcoes: OpcoesMonitorFonte) {
  const { nucleo, exclusive, aoAtualizarDeck, aoEmitirEvento } = opcoes;
  const debounceMs = Math.max(0, opcoes.debounceMs ?? DEBOUNCE_PADRAO_MS);

  const watchers = new Map<string, FSWatcher>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const estadosRuntime = new Map<string, EstadoCompilacaoFonte>();
  const diagnosticosPorProjeto = new Map<string, DiagnosticoFonte[]>();
  const cacheAssets = new Map<string, CacheAsset>();
  let closed = false;

  const dirOrigemDe = (nome: string) => resolve(nucleo.caminhoDoProjeto(nome), 'origem');
  const caminhoVinculoDe = (nome: string) => resolve(nucleo.caminhoDoProjeto(nome), ARQUIVO_VINCULO_FONTE);

  async function lerVinculo(nome: string): Promise<VinculoFonteArquivo | null> {
    if (!nomeValido(nome)) return null;
    const dados = await lerJsonSeExistir<Partial<VinculoFonteArquivo>>(caminhoVinculoDe(nome));
    if (!dados || dados.versao !== 1) return null;
    if (dados.modo !== 'ao-vivo' && dados.modo !== 'convertido') return null;
    if (dados.formato !== 'markdown' && dados.formato !== 'latex') return null;
    if (typeof dados.principal !== 'string') return null;
    const vinculo: VinculoFonteArquivo = {
      versao: 1,
      modo: dados.modo,
      pausado: Boolean(dados.pausado),
      formato: dados.formato,
      principal: dados.principal,
      seguirSlideEditado: dados.seguirSlideEditado !== false,
      ultimaRevisaoFonte: typeof dados.ultimaRevisaoFonte === 'string' ? dados.ultimaRevisaoFonte : '',
      ultimaAtualizacaoEm: typeof dados.ultimaAtualizacaoEm === 'string' ? dados.ultimaAtualizacaoEm : '',
      dependencias: Array.isArray(dados.dependencias)
        ? dados.dependencias.filter((item): item is string => typeof item === 'string')
        : [],
    };
    // Migração silenciosa: Modo ao Vivo agora é exclusivo de LaTeX (.tex).
    // Projetos antigos com vínculo Markdown ao vivo passam automaticamente para 'convertido' (editável em NDJSON + painel Markdown).
    if (vinculo.formato === 'markdown' && vinculo.modo === 'ao-vivo') {
      pararMonitor(nome);
      const migrado: VinculoFonteArquivo = {
        ...vinculo,
        modo: 'convertido',
        pausado: false,
        ultimaAtualizacaoEm: new Date().toISOString(),
      };
      await gravarVinculo(nome, migrado).catch(() => {});
      return migrado;
    }
    return vinculo;
  }

  async function gravarVinculo(nome: string, vinculo: VinculoFonteArquivo): Promise<void> {
    await escreverAtomico(caminhoVinculoDe(nome), `${JSON.stringify(vinculo, null, 2)}\n`);
  }

  function montarEstado(nome: string, vinculo: VinculoFonteArquivo | null): EstadoMonitorFonte {
    const caminhoOrigem = dirOrigemDe(nome);
    if (!vinculo) return estadoInativo(caminhoOrigem);
    const diagnosticos = diagnosticosPorProjeto.get(nome) ?? [];
    let estado: EstadoCompilacaoFonte;
    if (vinculo.modo === 'convertido') {
      estado = 'convertido';
    } else if (vinculo.pausado) {
      estado = 'pausado';
    } else {
      estado = estadosRuntime.get(nome) ?? 'ao-vivo';
    }
    return {
      modo: vinculo.modo,
      estado,
      pausado: vinculo.pausado,
      formato: vinculo.formato,
      principal: vinculo.principal,
      caminhoOrigem,
      seguirSlideEditado: vinculo.seguirSlideEditado,
      ultimaAtualizacaoEm: vinculo.ultimaAtualizacaoEm,
      dependencias: [...vinculo.dependencias],
      diagnosticos: [...diagnosticos],
    };
  }

  function emitirStatus(nome: string, estado: EstadoMonitorFonte) {
    aoEmitirEvento(nome, {
      type: 'source:status',
      nome,
      ...estado,
    });
  }

  function emitirDiagnosticos(nome: string, diagnosticos: DiagnosticoFonte[]) {
    aoEmitirEvento(nome, {
      type: 'source:diagnostics',
      nome,
      diagnosticos,
    });
  }

  /**
   * Resolve um caminho relativo dentro de `projetos/<nome>/origem/` validando confinamento por `realpath`.
   * Rejeita `..`, caminhos absolutos, symlinks apontando para fora de `origem/` e caracteres nulos.
   */
  async function resolverCaminhoSeguroEmOrigem(
    nome: string,
    caminhoRel: string,
    permitirInexistente: boolean,
  ): Promise<
    | { ok: true; relativo: string; absoluto: string; origemReal: string }
    | { ok: false; motivo: 'invalido' | 'nao-encontrado' }
  > {
    const seguro = caminhoOrigemSeguro(caminhoRel);
    if (!seguro) return { ok: false, motivo: 'invalido' };

    const dirOrigem = dirOrigemDe(nome);
    let origemReal: string;
    try {
      origemReal = await realpath(dirOrigem);
    } catch {
      return { ok: false, motivo: 'nao-encontrado' };
    }

    const candidato = resolve(origemReal, seguro);
    if (!dentroDaRaiz(origemReal, candidato)) {
      return { ok: false, motivo: 'invalido' };
    }

    // Verifica se o alvo já existe (usando lstat para detectar symlinks quebrados ou externos)
    try {
      const infoLink = await lstat(candidato);
      if (infoLink.isSymbolicLink()) {
        const alvoReal = await realpath(candidato);
        if (!dentroDaRaiz(origemReal, alvoReal)) {
          return { ok: false, motivo: 'invalido' };
        }
        return { ok: true, relativo: seguro, absoluto: alvoReal, origemReal };
      }
      const alvoReal = await realpath(candidato);
      if (!dentroDaRaiz(origemReal, alvoReal)) {
        return { ok: false, motivo: 'invalido' };
      }
      return { ok: true, relativo: seguro, absoluto: alvoReal, origemReal };
    } catch (erro) {
      if ((erro as NodeJS.ErrnoException).code !== 'ENOENT') {
        return { ok: false, motivo: 'invalido' };
      }
      if (!permitirInexistente) {
        return { ok: false, motivo: 'nao-encontrado' };
      }
    }

    // Para arquivo novo, sobe até o ancestral existente mais próximo e valida que ele está dentro de `origemReal`.
    let atual = dirname(candidato);
    while (true) {
      try {
        const atualReal = await realpath(atual);
        if (!dentroDaRaiz(origemReal, atualReal)) {
          return { ok: false, motivo: 'invalido' };
        }
        break;
      } catch (erro) {
        if ((erro as NodeJS.ErrnoException).code !== 'ENOENT') {
          return { ok: false, motivo: 'invalido' };
        }
        if (atual === origemReal || atual === dirname(atual)) {
          return { ok: false, motivo: 'invalido' };
        }
        atual = dirname(atual);
      }
    }

    return { ok: true, relativo: seguro, absoluto: candidato, origemReal };
  }

  async function coletarArquivosOrigem(nome: string): Promise<{ arquivos: EntradaOrigem[]; excedeuLimite: boolean }> {
    const dirOrigem = dirOrigemDe(nome);
    let origemReal: string;
    try {
      origemReal = await realpath(dirOrigem);
    } catch {
      return { arquivos: [], excedeuLimite: false };
    }

    const arquivos: EntradaOrigem[] = [];
    const visitadosDirs = new Set<string>([origemReal]);
    let excedeuLimite = false;

    async function caminhar(dirAtual: string, prefixoRel: string): Promise<void> {
      if (excedeuLimite) return;
      let entradas;
      try {
        entradas = await readdir(dirAtual, { withFileTypes: true });
      } catch {
        return;
      }
      entradas.sort((a, b) => a.name.localeCompare(b.name));

      for (const entrada of entradas) {
        if (excedeuLimite) return;
        const rel = prefixoRel ? `${prefixoRel}/${entrada.name}` : entrada.name;
        if (arquivoTemporarioDeFonte(rel)) continue;
        if (!caminhoOrigemSeguro(rel)) continue;

        const caminhoAbs = resolve(dirAtual, entrada.name);
        let caminhoReal: string;
        try {
          caminhoReal = await realpath(caminhoAbs);
        } catch {
          continue;
        }
        if (!dentroDaRaiz(origemReal, caminhoReal)) continue;

        let info;
        try {
          info = await stat(caminhoReal);
        } catch {
          continue;
        }

        if (info.isDirectory()) {
          if (visitadosDirs.has(caminhoReal)) continue;
          visitadosDirs.add(caminhoReal);
          await caminhar(caminhoReal, rel);
        } else if (info.isFile()) {
          if (arquivos.length >= LIMITE_ARQUIVOS_ORIGEM) {
            excedeuLimite = true;
            return;
          }
          arquivos.push({
            relativo: rel,
            absoluto: caminhoReal,
            tamanho: info.size,
            mtimeMs: info.mtimeMs,
          });
        }
      }
    }

    await caminhar(origemReal, '');
    return { arquivos, excedeuLimite };
  }

  async function resolverAssetIncremental(
    nome: string,
    entrada: EntradaOrigem,
  ): Promise<{ asset: string; hash: string } | null> {
    const ext = basename(entrada.relativo).split('.').pop()?.toLowerCase() ?? '';
    const cache = cacheAssets.get(entrada.absoluto);
    let hash = cache && cache.mtimeMs === entrada.mtimeMs && cache.size === entrada.tamanho ? cache.hash : null;
    let bytes: Buffer | null = null;

    if (!hash) {
      bytes = await readFile(entrada.absoluto);
      hash = sha256Bytes(bytes).slice(0, 24);
      cacheAssets.set(entrada.absoluto, { mtimeMs: entrada.mtimeMs, size: entrada.tamanho, hash });
    }

    const asset = `${hash}.${ext}`;
    if (!arquivoValido(asset)) return null;

    const destino = resolve(nucleo.caminhoDasImagens(nome), asset);
    let existeDestino: boolean;
    try {
      const info = await stat(destino);
      existeDestino = info.isFile();
    } catch {
      existeDestino = false;
    }

    if (!existeDestino) {
      if (!bytes) bytes = await readFile(entrada.absoluto);
      await escreverAtomico(destino, bytes);
    }

    return { asset, hash };
  }

  async function compilarSemLock(
    nome: string,
    vinculo: VinculoFonteArquivo,
    forcar = false,
  ): Promise<EstadoMonitorFonte> {
    const falhar = (diagnosticos: DiagnosticoFonte[]): EstadoMonitorFonte => {
      estadosRuntime.set(nome, 'erro');
      diagnosticosPorProjeto.set(nome, diagnosticos);
      const estadoErro = montarEstado(nome, vinculo);
      emitirStatus(nome, estadoErro);
      emitirDiagnosticos(nome, diagnosticos);
      return estadoErro;
    };

    const { arquivos, excedeuLimite } = await coletarArquivosOrigem(nome);
    if (excedeuLimite) {
      return falhar([
        {
          nivel: 'erro',
          mensagem: `A pasta origem/ excede o limite de ${LIMITE_ARQUIVOS_ORIGEM} arquivos.`,
          arquivo: vinculo.principal,
        },
      ]);
    }

    const mapaArquivos = new Map(arquivos.map((a) => [a.relativo, a]));
    const entradaPrincipal = mapaArquivos.get(vinculo.principal);
    if (!entradaPrincipal) {
      return falhar([
        {
          nivel: 'erro',
          mensagem: `Arquivo principal "${vinculo.principal}" não encontrado em origem/.`,
          arquivo: vinculo.principal,
        },
      ]);
    }

    const textos: Record<string, string> = {};
    const errosLeitura: DiagnosticoFonte[] = [];
    for (const entrada of arquivos) {
      if (!EXTENSAO_TEXTO_COMPILAVEL.test(entrada.relativo)) continue;
      if (entrada.tamanho > LIMITE_BYTES_ARQUIVO) {
        errosLeitura.push({
          nivel: 'erro',
          mensagem: `O arquivo "${entrada.relativo}" excede o limite de 5 MB.`,
          arquivo: entrada.relativo,
        });
        continue;
      }
      const conteudo = await readFile(entrada.absoluto, 'utf8');
      if (Buffer.byteLength(conteudo, 'utf8') > LIMITE_BYTES_ARQUIVO) {
        errosLeitura.push({
          nivel: 'erro',
          mensagem: `O arquivo "${entrada.relativo}" excede o limite de 5 MB UTF-8.`,
          arquivo: entrada.relativo,
        });
        continue;
      }
      textos[entrada.relativo] = conteudo;
    }

    if (errosLeitura.length > 0) {
      return falhar(errosLeitura);
    }

    const principalConteudo = textos[vinculo.principal];
    if (principalConteudo === undefined) {
      return falhar([
        {
          nivel: 'erro',
          mensagem: `Não foi possível ler o arquivo principal "${vinculo.principal}".`,
          arquivo: vinculo.principal,
        },
      ]);
    }

    // Assinatura determinística da fonte + metadados dos demais arquivos para evitar recompilações redundantes.
    const assinaturaFonte = createHash('sha256');
    for (const entrada of arquivos) {
      if (textos[entrada.relativo] !== undefined) {
        assinaturaFonte.update(`T:${entrada.relativo}\0${sha256Texto(textos[entrada.relativo]!)}\n`);
      } else {
        assinaturaFonte.update(`B:${entrada.relativo}\0${entrada.tamanho}:${entrada.mtimeMs}\n`);
      }
    }
    const revisaoFonte = assinaturaFonte.digest('hex');

    const deckAtualDisco = await nucleo.ler(nome);
    if (
      !forcar &&
      deckAtualDisco !== null &&
      vinculo.ultimaRevisaoFonte === revisaoFonte &&
      estadosRuntime.get(nome) !== 'erro'
    ) {
      return montarEstado(nome, vinculo);
    }

    const ehMarkdown = formatoDoPrincipal(vinculo.principal) === 'markdown';
    const resultado = ehMarkdown
      ? converterMarkdown(principalConteudo, { filename: vinculo.principal, files: textos })
      : converterBeamer(principalConteudo, { filename: vinculo.principal, files: textos });

    const diagnosticos: DiagnosticoFonte[] = resultado.diagnosticos.map((d) => ({
      nivel: d.nivel,
      mensagem: d.mensagem,
      ...(d.arquivo !== undefined ? { arquivo: d.arquivo } : {}),
      ...('linha' in d && typeof d.linha === 'number' ? { linha: d.linha } : {}),
    }));

    const errosFatais = diagnosticos.filter((d) => d.nivel === 'erro');
    if (!resultado.deck.slides.length || errosFatais.length > 0) {
      if (!errosFatais.length) {
        diagnosticos.push({
          nivel: 'erro',
          mensagem: 'A compilação não produziu slides válidos.',
          arquivo: vinculo.principal,
        });
      }
      return falhar(diagnosticos);
    }

    // Resolução incremental de imagens locais referenciadas em blocos `figura`.
    const graphicPaths = Object.values(textos).flatMap((source) =>
      [...source.matchAll(/\\graphicspath\s*\{((?:\s*\{[^{}]*\})+)\s*\}/g)].flatMap((match) =>
        [...match[1]!.matchAll(/\{([^{}]*)\}/g)].map((pathMatch) => pathMatch[1]!),
      ),
    );
    const dependencias = new Set<string>(Object.keys(textos));
    const dirPrincipal = posix.dirname(vinculo.principal);

    for (const slide of resultado.deck.slides) {
      for (const block of slide.blocks) {
        if (block.type !== 'figura' || block.data.tikz !== undefined) continue;
        const ref = block.data.imagem;
        if (!ref || /^https?:\/\//i.test(ref) || ref.startsWith('/api/projetos/')) continue;
        const clean = ref.replace(/\\/g, '/').replace(/^\.\//, '');
        const candidatePaths = [
          clean,
          dirPrincipal === '.' ? clean : posix.normalize(`${dirPrincipal}/${clean}`),
          ...graphicPaths.map((path) =>
            posix.normalize(`${dirPrincipal === '.' ? '' : `${dirPrincipal}/`}${path}/${clean}`),
          ),
        ];
        const candidates = arquivos
          .filter((a) => !EXTENSAO_TEXTO_COMPILAVEL.test(a.relativo))
          .filter(
            (a) =>
              candidatePaths.includes(a.relativo) ||
              (!/\.[a-z0-9]+$/i.test(clean) && candidatePaths.includes(a.relativo.replace(/\.[^.]+$/, ''))),
          );

        if (candidates.length !== 1) {
          diagnosticos.push({
            nivel: 'aviso',
            mensagem: `Imagem ausente ou ambígua: ${ref}`,
            arquivo: vinculo.principal,
          });
          block.data.imagem = '';
          continue;
        }

        const escolhido = candidates[0]!;
        const resolvido = await resolverAssetIncremental(nome, escolhido);
        if (!resolvido) {
          diagnosticos.push({
            nivel: 'aviso',
            mensagem: `Formato de imagem não suportado: ${ref}.`,
            arquivo: vinculo.principal,
          });
          block.data.imagem = '';
          continue;
        }

        dependencias.add(escolhido.relativo);
        block.data.imagem = urlDaImagem(nome, resolvido.asset);
      }
    }

    let deckAnterior: Deck | null = null;
    if (deckAtualDisco) {
      const lidoAnterior = abrir(deckAtualDisco.texto);
      if (lidoAnterior.ok) deckAnterior = lidoAnterior.deck;
    }
    if (deckAnterior?.slideSize && !resultado.deck.slideSize) {
      resultado.deck.slideSize = deckAnterior.slideSize;
    }
    if (deckAnterior?.aparencia && !resultado.deck.aparencia) {
      resultado.deck.aparencia = deckAnterior.aparencia;
    }

    let textoNDJSON: string;
    try {
      textoNDJSON = paraNDJSON(resultado.deck);
    } catch (erro) {
      diagnosticos.push({
        nivel: 'erro',
        mensagem: `Falha ao serializar deck: ${(erro as Error).message}`,
        arquivo: vinculo.principal,
      });
      return falhar(diagnosticos);
    }

    const validado = abrir(textoNDJSON);
    if (!validado.ok) {
      diagnosticos.push({
        nivel: 'erro',
        mensagem: `Deck compilado inválido: ${validado.erro}`,
        arquivo: vinculo.principal,
      });
      return falhar(diagnosticos);
    }

    const slideModificado = detectarSlideModificado(deckAnterior, validado.deck);

    await escreverAtomico(nucleo.caminhoDoDeck(nome), textoNDJSON);

    const atualizado: VinculoFonteArquivo = {
      ...vinculo,
      ultimaRevisaoFonte: revisaoFonte,
      ultimaAtualizacaoEm: new Date().toISOString(),
      dependencias: [...dependencias].sort(),
    };
    await gravarVinculo(nome, atualizado);

    estadosRuntime.set(nome, atualizado.pausado ? 'pausado' : 'ao-vivo');
    diagnosticosPorProjeto.set(nome, diagnosticos);

    await aoAtualizarDeck(nome);

    const estadoFinal = montarEstado(nome, atualizado);
    emitirStatus(nome, estadoFinal);
    emitirDiagnosticos(nome, diagnosticos);
    if (atualizado.seguirSlideEditado && slideModificado !== null) {
      aoEmitirEvento(nome, {
        type: 'source:focus',
        nome,
        slideIndex: slideModificado,
      });
    }

    return estadoFinal;
  }

  function agendarRecompilacao(nome: string) {
    if (closed) return;
    clearTimeout(timers.get(nome));
    timers.set(
      nome,
      setTimeout(() => {
        timers.delete(nome);
        if (closed) return;
        void exclusive(nome, async () => {
          if (closed) return;
          const vinculo = await lerVinculo(nome);
          if (!vinculo || vinculo.modo !== 'ao-vivo' || vinculo.pausado) {
            pararMonitor(nome);
            return;
          }
          await compilarSemLock(nome, vinculo, false);
        }).catch(() => {});
      }, debounceMs),
    );
  }

  function iniciarWatcher(nome: string) {
    if (closed || watchers.has(nome)) return;
    const dirOrigem = dirOrigemDe(nome);
    try {
      const watcher = watch(dirOrigem, { recursive: true }, (_evento, filename) => {
        if (closed) return;
        if (typeof filename === 'string' && filename.length > 0) {
          const rel = filename.replace(/\\/g, '/');
          if (arquivoTemporarioDeFonte(rel)) return;
          if (rel === 'deck.ndjson' || rel.endsWith('/deck.ndjson')) return;
        }
        agendarRecompilacao(nome);
      });
      watcher.on('error', () => {
        pararMonitor(nome);
      });
      watchers.set(nome, watcher);
    } catch {
      // Se `origem/` não existe ou não pode ser observado, não derruba o servidor.
    }
  }

  function pararMonitor(nome: string): void {
    const timer = timers.get(nome);
    if (timer) {
      clearTimeout(timer);
      timers.delete(nome);
    }
    const watcher = watchers.get(nome);
    if (watcher) {
      watchers.delete(nome);
      try {
        watcher.close();
      } catch {
        // Ignora erro ao fechar watcher já encerrado.
      }
    }
  }

  async function detectarPrincipal(nome: string, principalInformado?: string): Promise<string> {
    const { arquivos } = await coletarArquivosOrigem(nome);
    const conjunto = new Set(arquivos.map((a) => a.relativo));

    if (principalInformado) {
      const seguro = caminhoOrigemSeguro(principalInformado);
      if (!seguro || !conjunto.has(seguro)) {
        throw new Error(`Arquivo principal não encontrado em origem/: "${principalInformado}".`);
      }
      return seguro;
    }

    const vinculoExistente = await lerVinculo(nome);
    if (vinculoExistente?.principal && conjunto.has(vinculoExistente.principal)) {
      return vinculoExistente.principal;
    }

    const importacao = await lerJsonSeExistir<{ principal?: unknown }>(
      resolve(nucleo.caminhoDoProjeto(nome), 'importacao.json'),
    );
    if (typeof importacao?.principal === 'string') {
      const seguro = caminhoOrigemSeguro(importacao.principal);
      if (seguro && conjunto.has(seguro)) return seguro;
    }

    const texFiles = arquivos.filter((a) => /\.tex$/i.test(a.relativo));
    const beamerMains: string[] = [];
    for (const tex of texFiles) {
      if (tex.tamanho > LIMITE_BYTES_ARQUIVO) continue;
      const conteudo = await readFile(tex.absoluto, 'utf8');
      if (/\\documentclass(?:\[[^\]]*\])?\s*\{beamer\}/.test(conteudo)) {
        beamerMains.push(tex.relativo);
      }
    }
    if (beamerMains.length === 1) return beamerMains[0]!;
    if (texFiles.length === 1) return texFiles[0]!.relativo;

    const mdFiles = arquivos.filter((a) => /\.(?:md|markdown)$/i.test(a.relativo));
    if (texFiles.length === 0 && mdFiles.length === 1) return mdFiles[0]!.relativo;
    if (beamerMains.length > 0) return beamerMains[0]!;
    if (texFiles.length > 0) return texFiles[0]!.relativo;
    if (mdFiles.length > 0) return mdFiles[0]!.relativo;

    throw new Error('Nenhum arquivo fonte (.tex ou .md) encontrado em origem/.');
  }

  return {
    async obterEstado(nome: string): Promise<EstadoMonitorFonte> {
      if (!nomeValido(nome)) return estadoInativo();
      const vinculo = await lerVinculo(nome);
      return montarEstado(nome, vinculo);
    },

    async estaEmModoAoVivo(nome: string): Promise<boolean> {
      const vinculo = await lerVinculo(nome);
      return vinculo?.modo === 'ao-vivo';
    },

    async ativar(
      nome: string,
      opcoesAtivar?: { principal?: string; seguirSlideEditado?: boolean },
    ): Promise<EstadoMonitorFonte> {
      if (!nomeValido(nome)) throw new Error(`Nome de projeto inválido: "${nome}".`);
      return exclusive(nome, async () => {
        const dirOrigem = dirOrigemDe(nome);
        let infoOrigem;
        try {
          infoOrigem = await stat(dirOrigem);
        } catch {
          throw new Error('Pasta origem/ não encontrada no projeto.');
        }
        if (!infoOrigem.isDirectory()) {
          throw new Error('Pasta origem/ não encontrada no projeto.');
        }

        const principal = await detectarPrincipal(nome, opcoesAtivar?.principal);
        const formato = formatoDoPrincipal(principal);
        if (formato !== 'latex') {
          throw new Error(
            'Modo Fonte ao Vivo é exclusivo para LaTeX (.tex). Projetos Markdown são editados diretamente no editor unificado.',
          );
        }
        const anterior = await lerVinculo(nome);
        const vinculo: VinculoFonteArquivo = {
          versao: 1,
          modo: 'ao-vivo',
          pausado: false,
          formato,
          principal,
          seguirSlideEditado: opcoesAtivar?.seguirSlideEditado ?? anterior?.seguirSlideEditado ?? true,
          ultimaRevisaoFonte: anterior?.ultimaRevisaoFonte ?? '',
          ultimaAtualizacaoEm: anterior?.ultimaAtualizacaoEm ?? '',
          dependencias: anterior?.dependencias ?? [],
        };
        await gravarVinculo(nome, vinculo);

        const estado = await compilarSemLock(nome, vinculo, true);
        iniciarWatcher(nome);
        return estado;
      });
    },

    async atualizar(
      nome: string,
      patch: { pausado?: boolean; seguirSlideEditado?: boolean; recompilar?: boolean },
    ): Promise<EstadoMonitorFonte> {
      if (!nomeValido(nome)) throw new Error(`Nome de projeto inválido: "${nome}".`);
      return exclusive(nome, async () => {
        const vinculo = await lerVinculo(nome);
        if (!vinculo) throw new Error('Projeto não possui vínculo de fonte configurado.');
        if (vinculo.modo !== 'ao-vivo') return montarEstado(nome, vinculo);

        const estavaPausado = vinculo.pausado;
        const proximo: VinculoFonteArquivo = {
          ...vinculo,
          pausado: patch.pausado ?? vinculo.pausado,
          seguirSlideEditado: patch.seguirSlideEditado ?? vinculo.seguirSlideEditado,
        };
        await gravarVinculo(nome, proximo);

        if (proximo.pausado) {
          pararMonitor(nome);
          estadosRuntime.set(nome, 'pausado');
          const estado = montarEstado(nome, proximo);
          emitirStatus(nome, estado);
          return estado;
        }

        iniciarWatcher(nome);
        if (patch.recompilar || estavaPausado) {
          return compilarSemLock(nome, proximo, Boolean(patch.recompilar));
        }

        const estado = montarEstado(nome, proximo);
        emitirStatus(nome, estado);
        return estado;
      });
    },

    async converter(nome: string): Promise<EstadoMonitorFonte> {
      if (!nomeValido(nome)) throw new Error(`Nome de projeto inválido: "${nome}".`);
      return exclusive(nome, async () => {
        pararMonitor(nome);
        const anterior = await lerVinculo(nome);
        const convertido: VinculoFonteArquivo = {
          versao: 1,
          modo: 'convertido',
          pausado: false,
          formato: anterior?.formato ?? 'markdown',
          principal: anterior?.principal ?? '',
          seguirSlideEditado: anterior?.seguirSlideEditado ?? true,
          ultimaRevisaoFonte: anterior?.ultimaRevisaoFonte ?? '',
          ultimaAtualizacaoEm: new Date().toISOString(),
          dependencias: anterior?.dependencias ?? [],
        };
        await gravarVinculo(nome, convertido);
        estadosRuntime.set(nome, 'convertido');
        diagnosticosPorProjeto.set(nome, []);
        const estado = montarEstado(nome, convertido);
        emitirStatus(nome, estado);
        return estado;
      });
    },

    async listarOrigem(nome: string): Promise<ArquivoOrigemResumo[]> {
      if (!nomeValido(nome)) return [];
      const vinculo = await lerVinculo(nome);
      const { arquivos } = await coletarArquivosOrigem(nome);
      return arquivos.map((a) => ({
        caminho: a.relativo,
        editavel: arquivoEditavelDeFonte(a.relativo),
        tamanho: a.tamanho,
        principal: vinculo?.principal === a.relativo,
      }));
    },

    async lerArquivoOrigem(
      nome: string,
      caminhoRel: string,
    ): Promise<{ caminho: string; conteudo: string; revisao: string } | null> {
      if (!nomeValido(nome)) return null;
      const seguro = caminhoOrigemSeguro(caminhoRel);
      if (!seguro || arquivoTemporarioDeFonte(seguro)) return null;

      const resolvido = await resolverCaminhoSeguroEmOrigem(nome, seguro, false);
      if (!resolvido.ok) return null;

      let info;
      try {
        info = await stat(resolvido.absoluto);
      } catch {
        return null;
      }
      if (!info.isFile() || info.size > LIMITE_BYTES_ARQUIVO) return null;

      const conteudo = await readFile(resolvido.absoluto, 'utf8');
      if (Buffer.byteLength(conteudo, 'utf8') > LIMITE_BYTES_ARQUIVO) return null;

      return {
        caminho: resolvido.relativo,
        conteudo,
        revisao: sha256Texto(conteudo),
      };
    },

    async lerArquivoOrigemBinario(
      nome: string,
      caminhoRel: string,
    ): Promise<{ dados: Buffer; contentType: string } | null> {
      if (!nomeValido(nome)) return null;
      const seguro = caminhoOrigemSeguro(caminhoRel);
      if (!seguro || arquivoTemporarioDeFonte(seguro)) return null;

      const ext = extname(seguro).toLowerCase();
      const contentType = MIME_ORIGEM_BINARIO[ext];
      if (!contentType) return null;

      const resolvido = await resolverCaminhoSeguroEmOrigem(nome, seguro, false);
      if (!resolvido.ok) return null;

      let info;
      try {
        info = await stat(resolvido.absoluto);
      } catch {
        return null;
      }
      if (!info.isFile() || info.size > LIMITE_BYTES_BINARIO) return null;

      const dados = await readFile(resolvido.absoluto);
      return { dados, contentType };
    },

    async salvarArquivoOrigem(
      nome: string,
      caminhoRel: string,
      conteudo: string,
      revisaoBase?: string | null,
    ): Promise<{ status: 200; revisao: string } | { status: 400 | 404 | 409 | 413; erro: string; revisao?: string }> {
      if (!nomeValido(nome)) {
        return { status: 400, erro: `Nome de projeto inválido: "${nome}".` };
      }
      const seguro = caminhoOrigemSeguro(caminhoRel);
      if (!seguro) {
        return { status: 400, erro: 'Caminho de arquivo inválido.' };
      }
      if (arquivoTemporarioDeFonte(seguro)) {
        return { status: 400, erro: 'Arquivos temporários ou auxiliares não podem ser editados.' };
      }
      if (!arquivoEditavelDeFonte(seguro)) {
        return { status: 400, erro: 'Formato de arquivo não editável.' };
      }
      if (Buffer.byteLength(conteudo, 'utf8') > LIMITE_BYTES_ARQUIVO) {
        return { status: 413, erro: 'O arquivo excede o limite de 5 MB UTF-8.' };
      }

      return exclusive(nome, async () => {
        const resolvido = await resolverCaminhoSeguroEmOrigem(nome, seguro, true);
        if (!resolvido.ok) {
          return resolvido.motivo === 'nao-encontrado'
            ? { status: 404, erro: 'Pasta origem/ não encontrada no projeto.' }
            : { status: 400, erro: 'Caminho fora da pasta origem/ não é permitido.' };
        }

        let conteudoAtual: string | null = null;
        try {
          conteudoAtual = await readFile(resolvido.absoluto, 'utf8');
        } catch (erro) {
          if ((erro as NodeJS.ErrnoException).code !== 'ENOENT') {
            return { status: 400, erro: `Não foi possível ler o arquivo: ${(erro as Error).message}` };
          }
        }

        if (revisaoBase !== undefined) {
          if (conteudoAtual !== null) {
            const revisaoAtual = sha256Texto(conteudoAtual);
            if (revisaoBase === null || revisaoBase !== revisaoAtual) {
              return {
                status: 409,
                erro: 'O arquivo fonte mudou no disco desde a última leitura.',
                revisao: revisaoAtual,
              };
            }
          } else if (revisaoBase !== null) {
            return { status: 409, erro: 'O arquivo fonte não existe mais no disco.' };
          }
        }

        await escreverAtomico(resolvido.absoluto, conteudo);
        const novaRevisao = sha256Texto(conteudo);

        const timer = timers.get(nome);
        if (timer) {
          clearTimeout(timer);
          timers.delete(nome);
        }

        const vinculo = await lerVinculo(nome);
        if (vinculo && vinculo.modo === 'ao-vivo' && !vinculo.pausado) {
          await compilarSemLock(nome, vinculo, true);
        }

        return { status: 200, revisao: novaRevisao };
      });
    },

    async garantirMonitor(nome: string): Promise<void> {
      if (closed || !nomeValido(nome)) return;
      const vinculo = await lerVinculo(nome);
      if (vinculo?.modo === 'ao-vivo' && !vinculo.pausado) {
        iniciarWatcher(nome);
      }
    },

    pararMonitor,

    fechar(): void {
      closed = true;
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
      for (const watcher of watchers.values()) {
        try {
          watcher.close();
        } catch {
          // Ignora erro ao fechar watcher já encerrado.
        }
      }
      watchers.clear();
    },
  };
}

export type MonitorFonte = ReturnType<typeof criarMonitorFonte>;
