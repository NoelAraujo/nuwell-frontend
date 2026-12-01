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

/** `ABCD2345` → `ABCD-2345` para leitura em voz alta e projeção. Outros formatos passam sem mudança. */
export function formatarCodigoAcesso(codigo: string): string {
  return /^[A-Z0-9]{8}$/.test(codigo) ? `${codigo.slice(0, 4)}-${codigo.slice(4)}` : codigo;
}

/** O que o aluno digita (`abcd-2345`, `ABCD 2345`) vira o código da sessão (`ABCD2345`). */
export function normalizarCodigoAcesso(texto: string): string {
  const limpo = texto.trim().toUpperCase();
  return /^[A-Z0-9]{4}[\s-][A-Z0-9]{4}$/.test(limpo) ? limpo.replace(/[\s-]/, '') : limpo;
}
