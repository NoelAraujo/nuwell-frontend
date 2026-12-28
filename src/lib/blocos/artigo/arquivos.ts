import {
  arquivoValido,
  extensaoPelosBytes,
  nomeValido,
  TIPOS_DE_IMAGEM,
  urlDaImagem,
  validarMetadadosImagemProjeto,
} from '../../deck/projetos.ts';
import { salvarImagemProjeto } from '../../projetos/api.ts';
import { LIMITES_ARTIGO, validarDadosArtigo, type DadosArtigo } from './modelo.ts';

/** Lista referências de imagem únicas usadas pelas páginas do artigo. */
export function imagensDoArtigo(dados: Pick<DadosArtigo, 'paginas'>): string[] {
  return [...new Set(dados.paginas.map((p) => p.imagem).filter(Boolean))];
}

/** Reescreve referências de imagem das páginas sem mutar o objeto original. */
export function reescreverReferenciasArtigo(
  dados: DadosArtigo,
  referencias: ReadonlyMap<string, string>,
): DadosArtigo {
  const novo = JSON.parse(JSON.stringify(dados)) as DadosArtigo;
  for (const pagina of novo.paginas) {
    if (pagina.imagem) pagina.imagem = referencias.get(pagina.imagem) ?? pagina.imagem;
  }
  const erro = validarDadosArtigo(novo);
  if (erro) throw new Error(`Referência reescrita inválida: ${erro}`);
  return novo;
}

/** Resolve referências válidas do projeto para URL servível. */
export function urlImagemArtigo(referencia: string, projeto: string): string {
  if (!referencia) return '';
  if (referencia.startsWith('/api/projetos/')) {
    const rota = /^\/api\/projetos\/([^/]+)\/imagens\/([^/]+)$/.exec(referencia);
    if (!rota || !nomeValido(rota[1]!) || !arquivoValido(rota[2]!)) throw new Error('Referência de imagem inválida.');
    return referencia;
  }
  if (
    !nomeValido(projeto) ||
    !referencia.startsWith('imagens/') ||
    !arquivoValido(referencia.slice('imagens/'.length))
  ) {
    throw new Error('Referência de imagem inválida.');
  }
  return urlDaImagem(projeto, referencia.slice('imagens/'.length));
}

export interface OpcoesPersistenciaArtigo {
  signal?: AbortSignal;
  espelhar?: (projeto: string, arquivo: string, blob: Blob) => Promise<void>;
}

async function medirDimensoesImagem(blob: Blob): Promise<{ largura: number; altura: number }> {
  if (typeof createImageBitmap === 'function' && blob.type !== 'image/svg+xml') {
    const bitmap = await createImageBitmap(blob);
    const largura = bitmap.width;
    const altura = bitmap.height;
    bitmap.close();
    if (
      Number.isInteger(largura) &&
      largura >= LIMITES_ARTIGO.dimensaoMin &&
      largura <= LIMITES_ARTIGO.dimensaoMax &&
      Number.isInteger(altura) &&
      altura >= LIMITES_ARTIGO.dimensaoMin &&
      altura <= LIMITES_ARTIGO.dimensaoMax
    ) {
      return { largura, altura };
    }
    throw new Error('A imagem da página não tem dimensões válidas.');
  }
  return await new Promise<{ largura: number; altura: number }>((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const largura = img.naturalWidth;
      const altura = img.naturalHeight;
      URL.revokeObjectURL(url);
      if (
        largura >= LIMITES_ARTIGO.dimensaoMin &&
        largura <= LIMITES_ARTIGO.dimensaoMax &&
        altura >= LIMITES_ARTIGO.dimensaoMin &&
        altura <= LIMITES_ARTIGO.dimensaoMax
      ) {
        resolve({ largura, altura });
      } else {
        reject(new Error('A imagem da página não tem dimensões válidas.'));
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('O arquivo não é uma imagem válida.'));
    };
    img.src = url;
  });
}

/** Valida bytes reais, salva na API do projeto e espelha localmente; devolve referência `imagens/...` e dimensões. */
export async function persistirPaginaArtigo(
  projeto: string,
  blob: Blob,
  opcoes: OpcoesPersistenciaArtigo = {},
): Promise<{ imagem: string; largura: number; altura: number }> {
  if (!nomeValido(projeto)) {
    throw new Error('Salve ou nomeie o projeto antes de importar páginas.');
  }
  if (!(blob instanceof Blob)) {
    throw new Error('Arquivo de página inválido.');
  }
  const erroTamanho = validarMetadadosImagemProjeto(blob.size);
  if (erroTamanho) throw new Error(erroTamanho);

  const bytes = new Uint8Array(await blob.arrayBuffer());
  const extensao = extensaoPelosBytes(bytes);
  if (!extensao || extensao === 'svg' || !arquivoValido(`artigo.${extensao}`)) {
    throw new Error('Formato de imagem não suportado para página de artigo. Use PNG, JPEG, WebP, GIF ou AVIF.');
  }
  const tipo = TIPOS_DE_IMAGEM[extensao] ?? 'application/octet-stream';
  const limpo = new Blob([bytes], { type: tipo });
  const { largura, altura } = await medirDimensoesImagem(limpo);

  const timeout = AbortSignal.timeout(15000);
  const signal = opcoes.signal ? AbortSignal.any([opcoes.signal, timeout]) : timeout;
  signal.throwIfAborted();

  const id =
    crypto.randomUUID?.() ??
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
  const arquivo = `artigo-${id}.${extensao}`;
  await salvarImagemProjeto(projeto, arquivo, limpo, signal);
  signal.throwIfAborted();

  if (opcoes.espelhar) {
    await opcoes.espelhar(projeto, arquivo, limpo);
  } else {
    const { pastaLocal } = await import('../../projetos/pastaLocal.svelte.ts');
    await pastaLocal.espelharImagem(projeto, arquivo, limpo);
  }
  signal.throwIfAborted();

  return { imagem: `imagens/${arquivo}`, largura, altura };
}
