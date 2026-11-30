// Código de acesso da sessão ao vivo: 8 caracteres, como a homepage pede e o backend gera.
// O alfabeto tem 32 símbolos (sem I, O, 0, 1), então cada byte aleatório mapeia sem viés (256 = 8 × 32).
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const TAMANHO_CODIGO_ACESSO = 8;

export function gerarCodigoAcessoSessao(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(TAMANHO_CODIGO_ACESSO));
  let codigo = '';
  for (const byte of bytes) codigo += ALFABETO[byte % ALFABETO.length];
  return codigo;
}
