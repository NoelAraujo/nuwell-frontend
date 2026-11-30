import {
  arquivoValido,
  extensaoPelosBytes,
  nomeValido,
  TIPOS_DE_IMAGEM,
  urlDaImagem,
  validarMetadadosImagemProjeto,
} from '../../deck/projetos.ts';
import { salvarImagemProjeto } from '../../projetos/api.ts';
import { pastaLocal } from '../../projetos/pastaLocal.svelte.ts';

/** Resolve referência relativa (`imagens/...`) ou URL legada (`/api/projetos/...`) para exibição. */
export function urlImagemTimeline(referencia: string, projeto: string): string {
  if (!referencia) return '';
  if (referencia.startsWith('/api/projetos/')) {
    const rota = /^\/api\/projetos\/([^/]+)\/imagens\/([^/]+)$/.exec(referencia);
    if (!rota || !nomeValido(decodeURIComponent(rota[1]!)) || !arquivoValido(decodeURIComponent(rota[2]!))) return '';
    return referencia;
  }
  if (
    !nomeValido(projeto) ||
    !referencia.startsWith('imagens/') ||
    !arquivoValido(referencia.slice('imagens/'.length))
  ) {
    return '';
  }
  return urlDaImagem(projeto, referencia.slice('imagens/'.length));
}

async function verificarDimensoesImagem(blob: Blob): Promise<void> {
  if (typeof createImageBitmap === 'function' && blob.type !== 'image/svg+xml') {
    const bitmap = await createImageBitmap(blob);
    const ok =
      Number.isInteger(bitmap.width) && bitmap.width >= 1 && Number.isInteger(bitmap.height) && bitmap.height >= 1;
    bitmap.close();
    if (!ok) throw Error('A imagem não tem dimensões válidas.');
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const ok = img.naturalWidth >= 1 && img.naturalHeight >= 1;
      URL.revokeObjectURL(url);
      if (ok) resolve();
      else reject(Error('A imagem não pôde ser decodificada.'));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(Error('O arquivo não é uma imagem válida.'));
    };
    img.src = url;
  });
}

/** Valida bytes reais, salva na API do projeto e espelha localmente; devolve referência `imagens/...`. */
export async function persistirImagemTimeline(projeto: string, blob: Blob): Promise<string> {
  if (!nomeValido(projeto)) throw Error('Salve ou nomeie o projeto antes de enviar imagens.');
  if (!(blob instanceof Blob)) throw Error('Selecione um arquivo de imagem válido.');
  const erroTamanho = validarMetadadosImagemProjeto(blob.size);
  if (erroTamanho) throw Error(erroTamanho);

  const bytes = new Uint8Array(await blob.arrayBuffer());
  const extensao = extensaoPelosBytes(bytes);
  if (!extensao || !arquivoValido(`timeline.${extensao}`)) {
    throw Error('Formato de imagem não suportado. Use PNG, JPEG, WebP, GIF, AVIF ou SVG.');
  }
  const tipo = TIPOS_DE_IMAGEM[extensao as keyof typeof TIPOS_DE_IMAGEM] ?? 'application/octet-stream';
  const limpo = new Blob([bytes], { type: tipo });
  await verificarDimensoesImagem(limpo);

  const arquivo = `timeline-${crypto.randomUUID()}.${extensao}`;
  await salvarImagemProjeto(projeto, arquivo, limpo);
  await pastaLocal.espelharImagem(projeto, arquivo, limpo);
  return `imagens/${arquivo}`;
}
