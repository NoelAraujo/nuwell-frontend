import { urlImagemComparacao } from './referencias.ts';
export { urlImagemComparacao, imagensDaComparacao } from './referencias.ts';
import type { Deck } from '../../deck/ndjson.ts';
import { dimensoesRaster } from './dimensoes.ts';
import { salvarImagemProjeto } from '../../projetos/api.ts';
import { extensaoPelosBytes, LIMITE_IMAGEM_PROJETO, nomeValido, TIPOS_DE_IMAGEM } from '../../deck/projetos.ts';
import { criarDadosComparacao, validarDadosComparacao, type DadosComparacao, type LadoComparacao } from './modelo.ts';

export const LIMITES_IMAGEM_COMPARACAO = { bytes: LIMITE_IMAGEM_PROJETO, lado: 8192, pixels: 32_000_000 } as const;
export interface ImagemComparacaoPreparada {
  readonly blob: Blob;
  readonly extensao: string;
  readonly tipo: string;
  readonly largura: number;
  readonly altura: number;
}
function conferirDimensoes(largura: number, altura: number) {
  if (
    !Number.isFinite(largura) ||
    !Number.isFinite(altura) ||
    largura < 1 ||
    altura < 1 ||
    largura > LIMITES_IMAGEM_COMPARACAO.lado ||
    altura > LIMITES_IMAGEM_COMPARACAO.lado ||
    largura * altura > LIMITES_IMAGEM_COMPARACAO.pixels
  ) {
    throw new Error(
      'A imagem deve ter até 8192 pixels por lado e 32 milhões de pixels no total. Reduza as dimensões e tente de novo.',
    );
  }
}

export type DecisaoAnotacoesComparacao = 'preservar' | 'remover';
export interface TrocaImagemComparacao {
  lado: LadoComparacao;
  imagem: ImagemComparacaoPreparada;
  /** Obrigatório se a camada tiver anotações no momento de Aplicar. */
  anotacoes?: DecisaoAnotacoesComparacao;
}
const preparadas = new WeakSet<ImagemComparacaoPreparada>();
const copiar = <T>(valor: T): T => JSON.parse(JSON.stringify(valor)) as T;

/** Não grava nem cria object URLs. Cancelar consiste em descartar este objeto e seu Blob. */
export async function prepararImagemComparacao(blob: Blob): Promise<ImagemComparacaoPreparada> {
  if (!blob.size) throw new Error('A imagem está vazia. Escolha outro arquivo.');
  if (blob.size > LIMITES_IMAGEM_COMPARACAO.bytes) throw new Error('A imagem excede 20 MiB. Escolha uma imagem menor.');
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = new Uint8Array(await blob.arrayBuffer());
  } catch {
    throw new Error('Não foi possível ler a imagem. Selecione o arquivo novamente.');
  }
  const extensao = extensaoPelosBytes(bytes);
  if (!extensao || extensao === 'svg') throw new Error('Escolha uma imagem raster PNG, JPEG, WebP, GIF ou AVIF.');
  const tipo = TIPOS_DE_IMAGEM[extensao]!;
  // Um File pode mudar no disco. Decodificar e enviar a mesma cópia imutável dos bytes.
  const copia = new Blob([bytes], { type: tipo });
  const metadados = dimensoesRaster(bytes, extensao);
  if (!metadados.length) throw new Error('Não foi possível decodificar o cabeçalho da imagem. Escolha outro arquivo.');
  for (const dimensao of metadados) conferirDimensoes(dimensao.largura, dimensao.altura);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(copia);
  } catch {
    throw new Error('Não foi possível decodificar a imagem. Escolha outro arquivo.');
  }
  const largura = bitmap.width;
  const altura = bitmap.height;
  bitmap.close();
  conferirDimensoes(largura, altura);
  const imagem = Object.freeze({ blob: copia, extensao, tipo, largura, altura });
  preparadas.add(imagem);
  return imagem;
}

export function avisoSubstituicaoComparacao(
  dados: DadosComparacao,
  lado: LadoComparacao,
): { quantidade: number; mensagem: string } {
  const quantidade = dados.anotacoes.filter((nota) => nota.camada === lado).length;
  return {
    quantidade,
    mensagem: quantidade
      ? 'Esta camada tem anotações. Ao trocar a imagem, revise seus pontos. Deseja preservar ou remover as anotações desta camada?'
      : '',
  };
}

export class FalhaArquivosComparacao extends Error {
  /** Arquivos novos podem ter sido gravados antes da falha. Não apagá-los automaticamente. */
  readonly arquivosGravados: readonly string[];
  readonly arquivosTentados: readonly string[];
  constructor(
    message: string,
    arquivosGravados: readonly string[],
    arquivosTentados: readonly string[] = arquivosGravados,
  ) {
    super(message);
    this.name = 'FalhaArquivosComparacao';
    this.arquivosGravados = [...arquivosGravados];
    this.arquivosTentados = [...arquivosTentados];
  }
}
/** O espelho pode continuar terminando um arquivo novo, mas não prende o cancelamento. */
async function aguardarComSinal<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();
  let cancelar: () => void = () => {};
  const cancelado = new Promise<never>((_resolve, reject) => {
    cancelar = () => reject(signal.reason);
    signal.addEventListener('abort', cancelar, { once: true });
  });
  try {
    return await Promise.race([promise, cancelado]);
  } finally {
    signal.removeEventListener('abort', cancelar);
  }
}

export interface OpcoesPersistenciaComparacao {
  signal?: AbortSignal;
  espelhar?: (projeto: string, arquivo: string, blob: Blob) => Promise<void>;
}

/**
 * Chamar somente em Aplicar. O resultado é um novo modelo; a entrada nunca muda.
 * Os nomes únicos preservam os arquivos antigos. Uma falha não confirma nenhuma troca.
 */
export async function persistirTrocasComparacao(
  projeto: string,
  dados: DadosComparacao,
  trocas: readonly TrocaImagemComparacao[],
  opcoes: OpcoesPersistenciaComparacao = {},
): Promise<{ dados: DadosComparacao; arquivos: string[]; avisos: string[] }> {
  if (!nomeValido(projeto)) throw new Error('Projeto inválido.');
  const erro = validarDadosComparacao(dados);
  if (erro) throw new Error(erro);
  const pendentes = trocas.map((troca) => ({ ...troca }));
  const vistos = new Set<LadoComparacao>();
  // Conferir TODAS as trocas antes do primeiro upload.
  for (const troca of pendentes) {
    if (!['inicial', 'revelada'].includes(troca.lado) || vistos.has(troca.lado))
      throw new Error('Informe no máximo uma troca por camada.');
    vistos.add(troca.lado);
    if (!preparadas.has(troca.imagem)) throw new Error('Prepare e valide a imagem antes de Aplicar.');
    if (troca.anotacoes !== undefined && !['preservar', 'remover'].includes(troca.anotacoes))
      throw new Error('Decisão de anotações inválida.');
    const avisoDaCamada = avisoSubstituicaoComparacao(dados, troca.lado);
    if (avisoDaCamada.quantidade && !troca.anotacoes) throw new Error(avisoDaCamada.mensagem);
  }
  const novo = copiar(dados);
  const arquivos: string[] = [];
  const tentados: string[] = [];
  const avisos: string[] = [];
  const espelhar =
    opcoes.espelhar ??
    (async (nome: string, arquivo: string, blob: Blob) => {
      const { pastaLocal } = await import('../../projetos/pastaLocal.svelte.ts');
      await pastaLocal.espelharImagem(nome, arquivo, blob);
    });
  try {
    opcoes.signal?.throwIfAborted();
    for (const troca of pendentes) {
      const id =
        crypto.randomUUID?.() ??
        Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
      const arquivo = `comparacao-${troca.lado}-${id}.${troca.imagem.extensao}`;
      const signal = opcoes.signal
        ? AbortSignal.any([opcoes.signal, AbortSignal.timeout(15000)])
        : AbortSignal.timeout(15000);
      tentados.push(arquivo);
      await salvarImagemProjeto(projeto, arquivo, troca.imagem.blob, signal);
      arquivos.push(arquivo);
      opcoes.signal?.throwIfAborted();
      signal.throwIfAborted();
      const signalEspelho = opcoes.signal
        ? AbortSignal.any([opcoes.signal, AbortSignal.timeout(15000)])
        : AbortSignal.timeout(15000);
      await aguardarComSinal(espelhar(projeto, arquivo, troca.imagem.blob), signalEspelho);
      opcoes.signal?.throwIfAborted();
      // Referência relativa: continua portátil ao copiar ou renomear a apresentação.
      novo[troca.lado].imagem = `imagens/${arquivo}`;
      if (troca.anotacoes === 'remover') novo.anotacoes = novo.anotacoes.filter((nota) => nota.camada !== troca.lado);
      else if (avisoSubstituicaoComparacao(novo, troca.lado).quantidade)
        avisos.push(`Revise os pontos das anotações da camada ${novo[troca.lado].nome}.`);
    }
    const erroFinal = validarDadosComparacao(novo);
    if (erroFinal) throw new Error(erroFinal);
    return { dados: novo, arquivos, avisos };
  } catch (erro) {
    throw new FalhaArquivosComparacao(
      `Não foi possível confirmar as imagens. As referências anteriores foram mantidas. ${erro instanceof Error ? erro.message : String(erro)}`,
      arquivos,
      tentados,
    );
  }
}

/** Cópia preserva assets existentes; não impõe o limite novo de pixels a decks anteriores. */
async function prepararAssetExistente(blob: Blob): Promise<ImagemComparacaoPreparada> {
  if (!blob.size || blob.size > LIMITES_IMAGEM_COMPARACAO.bytes)
    throw new Error('O arquivo existente precisa ter entre 1 byte e 20 MiB para ser transferido pela API.');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const extensao = extensaoPelosBytes(bytes);
  if (!extensao || extensao === 'svg') throw new Error('O arquivo existente não é um raster suportado.');
  const tipo = TIPOS_DE_IMAGEM[extensao]!;
  const dimensao = dimensoesRaster(bytes, extensao)[0];
  const imagem = Object.freeze({
    blob: new Blob([bytes], { type: tipo }),
    extensao,
    tipo,
    largura: dimensao?.largura ?? 0,
    altura: dimensao?.altura ?? 0,
  });
  preparadas.add(imagem);
  return imagem;
}

/** Compatibilidade com o helper legado de salvar uma cópia dos slides atuais. */
export async function copiarImagensComparacaoNoDeck(
  deck: Deck,
  origem: string,
  destino: string,
  opcoes: OpcoesPersistenciaComparacao = {},
): Promise<Deck> {
  const novo = copiar(deck);
  const copiados = new Map<string, string>();
  const gravados: string[] = [];
  const tentados: string[] = [];
  try {
    for (const slide of novo.slides)
      for (const bloco of slide.blocks) {
        if (bloco.type !== 'comparacao') continue;
        const erro = validarDadosComparacao(bloco.data);
        if (erro) throw new Error(erro);
        for (const lado of ['inicial', 'revelada'] as const) {
          const referencia = bloco.data[lado].imagem;
          if (!referencia) continue;
          const url = urlImagemComparacao(referencia, origem);
          let imagem = copiados.get(url);
          if (!imagem) {
            const signal = opcoes.signal
              ? AbortSignal.any([opcoes.signal, AbortSignal.timeout(15000)])
              : AbortSignal.timeout(15000);
            const resposta = await fetch(url, { signal });
            if (!resposta.ok) throw new Error('Não foi possível ler uma imagem da comparação para copiar.');
            const preparada = await prepararAssetExistente(await resposta.blob());
            const resultado = await persistirTrocasComparacao(
              destino,
              criarDadosComparacao(),
              [{ lado, imagem: preparada }],
              opcoes,
            );
            imagem = resultado.dados[lado].imagem;
            gravados.push(...resultado.arquivos);
            tentados.push(...resultado.arquivos);
            copiados.set(url, imagem);
          }
          bloco.data[lado].imagem = imagem;
        }
      }
    return novo;
  } catch (erro) {
    if (erro instanceof FalhaArquivosComparacao) {
      gravados.push(...erro.arquivosGravados);
      tentados.push(...erro.arquivosTentados);
    }
    throw new FalhaArquivosComparacao(
      `Não foi possível copiar as imagens. A apresentação de origem foi mantida. ${erro instanceof Error ? erro.message : String(erro)}`,
      gravados,
      tentados,
    );
  }
}
