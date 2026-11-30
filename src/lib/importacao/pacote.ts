/** Entrada compartilhada pelo importador HTTP e pelo seletor do navegador. */
export interface ArquivoImportado {
  nome: string;
  base64: string;
}
export interface PedidoImportacao {
  arquivos: ArquivoImportado[];
  principal?: string;
}
export interface DiagnosticoImportacao {
  nivel: 'aviso' | 'erro';
  mensagem: string;
  arquivo?: string;
}
export interface PreviaImportacao {
  token: string;
  nome: string;
  titulo: string;
  slides: number;
  diagnosticos: DiagnosticoImportacao[];
  texto?: string;
}
export const LIMITE_IMPORTACAO = 24 * 1024 * 1024;

export async function arquivoParaBase64(file: File): Promise<string> {
  let buffer: ArrayBuffer;
  try {
    buffer = await file.arrayBuffer();
  } catch {
    // O arquivo pode ter sido movido/excluído entre a seleção e a leitura.
    throw new Error(`Não foi possível ler o arquivo "${file.name}".`);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

export function formatarTamanhoArquivo(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
