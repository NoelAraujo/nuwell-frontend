import { createHash, randomUUID } from 'node:crypto';
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, resolve, posix } from 'node:path';
import { unzipSync } from 'fflate';
import { converterBeamer } from '../src/lib/importacao/beamer.ts';
import { converterMarkdown } from '../src/lib/importacao/markdown.ts';
import { converterJupyter } from '../src/lib/importacao/jupyter.ts';
import { converterRevealHtml } from '../src/lib/importacao/revealHtml.ts';
import { converterPptx } from '../src/lib/importacao/pptx.ts';
import { converterOdp } from '../src/lib/importacao/odp.ts';
import {
  converterCodigoAvulso,
  converterImagensAvulsas,
  converterOrg,
  linguagemDoArquivoCodigo,
} from '../src/lib/importacao/auxiliares.ts';
import type { ResultadoImportacao } from '../src/lib/importacao/comum.ts';
import type { Slide } from '../src/lib/types.ts';
import { gravarArquivosDoAgente } from './arquivos-agente.ts';
import { abrir, paraNDJSON } from '../src/lib/deck/ndjson.ts';
import { slugDoTitulo, arquivoValido, nomeValido, urlDaImagem } from '../src/lib/deck/projetos.ts';
import {
  LIMITE_IMPORTACAO,
  LIMITE_IMPORTACAO_MB,
  type DiagnosticoImportacao,
  type PedidoImportacao,
  type PreviaImportacao,
} from '../src/lib/importacao/pacote.ts';

const LIMITE_ARQUIVOS = 500;
const MAX_DRAFTS = 8;
const TTL_DRAFT_MS = 15 * 60_000;
const REGEX_TEXTO_DOCUMENTO = /\.(tex|bib|md|markdown|ipynb|html|htm|org|csv|tsv)$/i;
const REGEX_DECK_CANDIDATO = /\.(tex|md|markdown|pptx|odp|ipynb|reveal\.html|html|htm|org)$/i;

function caminhoSeguro(nome: string): string {
  const normalized = nome.replace(/\\/g, '/').replace(/^\.\//, '');
  if (
    !normalized ||
    normalized.startsWith('/') ||
    normalized.split('/').some((s) => !s || s === '..' || s === '.') ||
    /^[A-Za-z]:/.test(normalized)
  ) {
    throw new Error(`Caminho inválido no pacote: ${nome}`);
  }
  return normalized;
}

function ehArquivoTexto(name: string): boolean {
  return REGEX_TEXTO_DOCUMENTO.test(name) || linguagemDoArquivoCodigo(name) !== null;
}

export function abrirArquivos(pedido: PedidoImportacao): Map<string, Uint8Array> {
  if (
    !pedido ||
    typeof pedido !== 'object' ||
    !Array.isArray(pedido.arquivos) ||
    !pedido.arquivos.length ||
    pedido.arquivos.length > LIMITE_ARQUIVOS
  ) {
    throw new Error(`Selecione até ${LIMITE_ARQUIVOS} arquivos da apresentação.`);
  }
  const files = new Map<string, Uint8Array>();
  let total = 0;

  function put(nome: string, bytes: Uint8Array) {
    const clean = caminhoSeguro(nome);
    if (clean.startsWith('__assets__/')) throw new Error('Pasta __assets__ é reservada ao importador.');
    if (files.has(clean)) throw new Error(`Arquivo repetido: ${clean}`);
    total += bytes.byteLength;
    if (total > LIMITE_IMPORTACAO || files.size >= LIMITE_ARQUIVOS) {
      throw new Error(`O pacote descompactado excede ${LIMITE_IMPORTACAO_MB} MB ou ${LIMITE_ARQUIVOS} arquivos.`);
    }
    files.set(clean, bytes);
  }

  for (const file of pedido.arquivos) {
    if (!file || typeof file.nome !== 'string' || typeof file.base64 !== 'string') {
      throw new Error('Arquivo de importação inválido.');
    }
    const bytes = Buffer.from(file.base64, 'base64');
    if (bytes.byteLength > LIMITE_IMPORTACAO) throw new Error(`Arquivo excede ${LIMITE_IMPORTACAO_MB} MB.`);
    if (/\.zip$/i.test(file.nome)) {
      let declared = 0;
      let count = 0;
      const entries = unzipSync(bytes, {
        filter(entry) {
          if (entry.name.endsWith('/')) return false;
          caminhoSeguro(entry.name);
          declared += entry.originalSize;
          count++;
          if (declared > LIMITE_IMPORTACAO || count > LIMITE_ARQUIVOS) {
            throw new Error('ZIP excede o limite descompactado.');
          }
          return true;
        },
      });
      for (const [name, content] of Object.entries(entries)) put(name, content);
    } else {
      put(file.nome, bytes);
    }
  }
  return files;
}

export interface OpcoesGravarImportacao {
  /** Quando informado, cria o novo projeto nesta pasta em vez do nome gerado. */
  nomeDestino?: string;
  /** Quando informado, substitui os slides e atualiza os assets dentro deste projeto existente. */
  substituir?: string;
  /** Preserva `origem/` para Modo LaTeX ao vivo (somente-leitura). Ignorado para Markdown. */
  preservarOrigem?: boolean;
}

interface DraftImportacao {
  expires: number;
  nome: string;
  texto: string;
  files: Map<string, Uint8Array>;
  diagnosticos: PreviaImportacao['diagnosticos'];
  principal: string;
  ehMarkdown: boolean;
}

function selecionarArquivoPrincipal(
  allNames: string[],
  texts: Record<string, string>,
  files: Map<string, Uint8Array>,
  pedidoPrincipal?: string,
): { principal: string; codeFiles: string[]; imageFiles: string[] } {
  const texFiles = allNames.filter((name) => /\.tex$/i.test(name));
  const mains = texFiles.filter(
    (name) => texts[name] !== undefined && /\\documentclass(?:\[[^\]]*\])?\s*\{beamer\}/.test(texts[name]!),
  );
  const deckCandidates = allNames.filter((name) => REGEX_DECK_CANDIDATO.test(name));
  const codeFiles = allNames.filter((name) => linguagemDoArquivoCodigo(name) !== null);
  const imageFiles = allNames.filter((name) => arquivoValido(basename(name)));

  let principal = '';
  if (pedidoPrincipal) {
    principal = caminhoSeguro(pedidoPrincipal);
  } else if (mains.length === 1) {
    principal = mains[0]!;
  } else if (texFiles.length === 1) {
    principal = texFiles[0]!;
  } else if (deckCandidates.length === 1) {
    principal = deckCandidates[0]!;
  } else if (deckCandidates.length === 0 && codeFiles.length > 0) {
    principal = codeFiles[0]!;
  } else if (deckCandidates.length === 0 && codeFiles.length === 0 && imageFiles.length > 0) {
    principal = imageFiles[0]!;
  }

  if (!principal || !files.has(principal)) {
    const disponiveis = deckCandidates.join(', ') || 'nenhum';
    throw new Error(`Escolha o arquivo principal. Arquivos disponíveis: ${disponiveis}.`);
  }

  return { principal, codeFiles, imageFiles };
}

function converterPorFormato(params: {
  principal: string;
  files: Map<string, Uint8Array>;
  texts: Record<string, string>;
  codeFiles: string[];
  imageFiles: string[];
  principalExplicito: boolean;
}): ResultadoImportacao {
  const { principal, files, texts, codeFiles, imageFiles, principalExplicito } = params;

  if (/\.tex$/i.test(principal)) {
    return converterBeamer(texts[principal]!, { filename: principal, files: texts });
  }
  if (/\.(md|markdown)$/i.test(principal)) {
    return converterMarkdown(texts[principal]!, { filename: principal, files: texts });
  }
  if (/\.pptx$/i.test(principal)) {
    return converterPptx(files.get(principal)!, { filename: principal });
  }
  if (/\.odp$/i.test(principal)) {
    return converterOdp(files.get(principal)!, { filename: principal });
  }
  if (/\.ipynb$/i.test(principal)) {
    return converterJupyter(texts[principal]!, { filename: principal });
  }
  if (/\.(reveal\.html|html|htm)$/i.test(principal)) {
    return converterRevealHtml(texts[principal]!, { filename: principal });
  }
  if (/\.org$/i.test(principal)) {
    return converterOrg(texts[principal]!, { filename: principal });
  }
  if (linguagemDoArquivoCodigo(principal) !== null) {
    const selecionados = principalExplicito ? [principal] : codeFiles;
    return converterCodigoAvulso(selecionados.map((n) => ({ nome: n, conteudo: texts[n] ?? '' })));
  }
  if (arquivoValido(basename(principal))) {
    const selecionadas = principalExplicito ? [principal] : imageFiles;
    return converterImagensAvulsas(selecionadas.map((n) => ({ nome: n })));
  }
  throw new Error(`Formato não suportado para importação: ${principal}.`);
}

function extrairCaminhosGraficos(texts: Record<string, string>): string[] {
  return Object.values(texts).flatMap((source) =>
    [...source.matchAll(/\\graphicspath\s*\{((?:\s*\{[^{}]*\})+)\s*\}/g)].flatMap((match) =>
      [...match[1]!.matchAll(/\{([^{}]*)\}/g)].map((path) => path[1]!),
    ),
  );
}

function resolverImagensDosSlides(params: {
  slides: Slide[];
  files: Map<string, Uint8Array>;
  principal: string;
  nomeProjeto: string;
  graphicPaths: string[];
  diagnosticos: DiagnosticoImportacao[];
}): void {
  const { slides, files, principal, nomeProjeto, graphicPaths, diagnosticos } = params;
  const dirPrincipal = dirname(principal);

  const resolverRef = (ref: string): string | null => {
    if (!ref || /^(?:https?|data|blob):/i.test(ref)) return ref;

    const clean = ref.replace(/^\.\//, '');
    const candidatePaths = [
      clean,
      posix.normalize(`${dirPrincipal}/${clean}`),
      ...graphicPaths.map((path) => posix.normalize(`${dirPrincipal}/${path}/${clean}`)),
    ];
    const candidates = [...files.keys()].filter(
      (name) =>
        candidatePaths.includes(name) ||
        (!/\.[a-z0-9]+$/i.test(clean) && candidatePaths.includes(name.replace(/\.[^.]+$/, ''))),
    );

    if (candidates.length !== 1) {
      diagnosticos.push({ nivel: 'aviso', mensagem: `Imagem ausente ou ambígua: ${ref}`, arquivo: principal });
      return null;
    }

    const data = files.get(candidates[0]!)!;
    const ext = basename(candidates[0]!).split('.').pop()!.toLowerCase();
    const asset = `${createHash('sha256').update(data).digest('hex').slice(0, 24)}.${ext}`;
    if (!arquivoValido(asset)) {
      diagnosticos.push({
        nivel: 'aviso',
        mensagem: `Formato de imagem não suportado: ${ref}. Preserve a origem para converter.`,
        arquivo: principal,
      });
      return null;
    }

    files.set(`__assets__/${asset}`, data);
    return urlDaImagem(nomeProjeto, asset);
  };

  for (const slide of slides) {
    if (slide.fundo?.tipo === 'imagem' && slide.fundo.imagem) {
      const resolvida = resolverRef(slide.fundo.imagem);
      if (resolvida) slide.fundo.imagem = resolvida;
      else delete slide.fundo;
    }
    for (const block of slide.blocks) {
      if (block.type !== 'figura' || block.data.tikz !== undefined) continue;
      const resolvida = resolverRef(block.data.imagem);
      block.data.imagem = resolvida ?? '';
    }
  }
}

async function escreverArquivosDoPacote(
  diretorio: string,
  draft: DraftImportacao,
  nomeProjeto: string,
  preservarOrigem = false,
) {
  const gravarOrigem = !draft.ehMarkdown && preservarOrigem;
  for (const [name, bytes] of draft.files) {
    if (name.startsWith('__assets__/')) {
      const filePath = resolve(diretorio, 'imagens', basename(name));
      await mkdir(dirname(filePath), { recursive: true });
      await writeFile(filePath, bytes);
    } else if (gravarOrigem) {
      const filePath = resolve(diretorio, 'origem', caminhoSeguro(name));
      await mkdir(dirname(filePath), { recursive: true });
      await writeFile(filePath, bytes);
    }
  }
  await writeFile(
    resolve(diretorio, 'importacao.json'),
    JSON.stringify({ versao: 1, principal: draft.principal, diagnosticos: draft.diagnosticos }, null, 2),
  );
  await gravarArquivosDoAgente(diretorio, nomeProjeto);
}

export function criarImportador(
  raiz: string,
  obterPasta?: () => string,
  obterDiretorio?: (id: string) => string | null,
) {
  const drafts = new Map<string, DraftImportacao>();
  const pasta = () => (obterPasta ? obterPasta() : resolve(raiz, 'projetos'));

  function limparExpirados() {
    const now = Date.now();
    for (const [id, draft] of drafts) {
      if (draft.expires < now) drafts.delete(id);
    }
  }

  return {
    async preparar(pedido: PedidoImportacao): Promise<PreviaImportacao> {
      limparExpirados();
      if (drafts.size >= MAX_DRAFTS) {
        throw new Error('Há muitas importações em espera. Conclua ou cancele uma delas.');
      }

      const files = abrirArquivos(pedido);
      const texts = Object.fromEntries(
        [...files]
          .filter(([name]) => ehArquivoTexto(name))
          .map(([name, bytes]) => [name, Buffer.from(bytes).toString('utf8')]),
      );

      const { principal, codeFiles, imageFiles } = selecionarArquivoPrincipal(
        [...files.keys()],
        texts,
        files,
        pedido.principal,
      );

      const result = converterPorFormato({
        principal,
        files,
        texts,
        codeFiles,
        imageFiles,
        principalExplicito: Boolean(pedido.principal),
      });

      if (result.assetsExtraidos) {
        for (const [caminhoAsset, bytesAsset] of Object.entries(result.assetsExtraidos)) {
          if (!files.has(caminhoAsset)) files.set(caminhoAsset, bytesAsset);
        }
      }
      if (!result.deck.slides.length) throw new Error('A apresentação não contém slides importáveis.');
      const fatalErrors = result.diagnosticos.filter((d) => d.nivel === 'erro');
      if (fatalErrors.length) throw new Error(fatalErrors.map((d) => d.mensagem).join('\n'));

      const root = slugDoTitulo(result.deck.titulo).slice(0, 43);
      const nome = `${root}-${randomUUID().slice(0, 8)}`;

      resolverImagensDosSlides({
        slides: result.deck.slides,
        files,
        principal,
        nomeProjeto: nome,
        graphicPaths: extrairCaminhosGraficos(texts),
        diagnosticos: result.diagnosticos,
      });

      const texto = paraNDJSON(result.deck);
      const valid = abrir(texto);
      if (!valid.ok) throw new Error(`Conversão inválida: ${valid.erro}`);

      const token = randomUUID();
      drafts.set(token, {
        expires: Date.now() + TTL_DRAFT_MS,
        nome,
        texto,
        files,
        diagnosticos: result.diagnosticos,
        principal,
        ehMarkdown: !/\.tex$/i.test(principal),
      });
      return {
        token,
        nome,
        titulo: result.deck.titulo,
        slides: result.deck.slides.length,
        diagnosticos: result.diagnosticos,
        texto,
      };
    },

    cancelar(token: string) {
      drafts.delete(token);
    },

    async gravar(token: string, opcoes: OpcoesGravarImportacao = {}) {
      limparExpirados();
      const draft = drafts.get(token);
      if (!draft) throw new Error('A prévia expirou. Selecione os arquivos novamente.');
      const pastaRaiz = pasta();
      await mkdir(pastaRaiz, { recursive: true });

      const substituir = opcoes.substituir?.trim();
      const personalizado = opcoes.nomeDestino?.trim();
      const nomeFinal = substituir || personalizado || draft.nome;
      if (!nomeValido(nomeFinal)) {
        throw new Error(`Nome de pasta inválido: "${nomeFinal}". Use apenas letras minúsculas, números e hífens.`);
      }

      if (!substituir && personalizado && personalizado !== draft.nome) {
        try {
          await stat(resolve(pastaRaiz, nomeFinal));
          throw new Error(
            `Já existe um projeto salvo em "projetos/${nomeFinal}". Escolha outro nome ou use a opção de substituir os slides atuais.`,
          );
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
        }
      }

      drafts.delete(token);
      const prefixoOriginal = `/api/projetos/${encodeURIComponent(draft.nome)}/imagens/`;
      const prefixoFinal = `/api/projetos/${encodeURIComponent(nomeFinal)}/imagens/`;
      const textoFinal = nomeFinal === draft.nome ? draft.texto : draft.texto.replaceAll(prefixoOriginal, prefixoFinal);
      const revisao = createHash('sha256').update(textoFinal).digest('hex');

      if (substituir) {
        const target = obterDiretorio?.(substituir) || resolve(pastaRaiz, nomeFinal);
        await mkdir(target, { recursive: true });
        await escreverArquivosDoPacote(target, draft, nomeFinal, Boolean(opcoes.preservarOrigem));
        const destinoDeck = resolve(target, 'deck.ndjson');
        const tempDeck = `${destinoDeck}.tmp`;
        await writeFile(tempDeck, textoFinal, 'utf8');
        await rename(tempDeck, destinoDeck);
        return { nome: nomeFinal, texto: textoFinal, revisao };
      }

      const staging = resolve(pastaRaiz, `.importacao-${token}`);
      const target = resolve(pastaRaiz, nomeFinal);
      await mkdir(staging, { recursive: false });
      try {
        await escreverArquivosDoPacote(staging, draft, nomeFinal, Boolean(opcoes.preservarOrigem));
        await writeFile(resolve(staging, 'deck.ndjson'), textoFinal);
        await rename(staging, target);
        return { nome: nomeFinal, texto: textoFinal, revisao };
      } catch (error) {
        await rm(staging, { recursive: true, force: true });
        throw error;
      }
    },
  };
}
