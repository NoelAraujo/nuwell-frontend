import { LIMITE_IMAGEM_PROJETO, arquivoValido } from '../../deck/projetos.ts';

const EXTENSOES = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'avif'];
export const TIPOS_ACEITOS = 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/avif';

/** Nome do arquivo em `imagens/` do projeto: o nome original limpo, com um sufixo para não repetir. */
export function nomeDaImagem(original: string, agora = Date.now()): string {
  const ponto = original.lastIndexOf('.');
  const extensao = (ponto < 0 ? '' : original.slice(ponto + 1)).toLowerCase();
  const base = (ponto < 0 ? original : original.slice(0, ponto))
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${base || 'camada'}-${agora.toString(36)}.${extensao}`;
}

/** Mensagem de erro, ou null se o arquivo serve como imagem de camada. */
export function problemaDaImagem(arquivo: Pick<File, 'name' | 'size'>, pt: (br: string, en: string) => string) {
  const extensao = arquivo.name.split('.').pop()?.toLowerCase() ?? '';
  if (!EXTENSOES.includes(extensao))
    return pt('Use uma imagem PNG, JPG, WebP, GIF, SVG ou AVIF.', 'Use a PNG, JPG, WebP, GIF, SVG or AVIF image.');
  if (arquivo.size > LIMITE_IMAGEM_PROJETO)
    return pt('A imagem passa de 20 MB. Escolha uma menor.', 'The image is over 20 MB. Pick a smaller one.');
  return arquivoValido(nomeDaImagem(arquivo.name)) ? null : pt('Nome de arquivo inválido.', 'Invalid file name.');
}

/** Envia ao projeto e devolve só o nome do arquivo, que é o que a peça guarda em `imagem`. */
export async function enviarImagemDaCamada(projeto: string, arquivo: File): Promise<string> {
  const { salvarImagemProjeto } = await import('../../projetos/api.ts');
  const nome = nomeDaImagem(arquivo.name);
  await salvarImagemProjeto(projeto, nome, arquivo);
  return nome;
}
