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
export const LIMITE_IMPORTACAO_MB = 240;
export const LIMITE_IMPORTACAO = LIMITE_IMPORTACAO_MB * 1024 * 1024;

export async function arquivoParaBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onerror = () => reject(new Error(`Não foi possível ler o arquivo "${file.name}".`));
    leitor.onload = () => {
      const url = String(leitor.result);
      resolve(url.slice(url.indexOf(',') + 1));
    };
    leitor.readAsDataURL(file);
  });
}

export function formatarTamanhoArquivo(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
