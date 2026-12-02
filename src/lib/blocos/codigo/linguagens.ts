/** Linguagens oferecidas no estúdio e no seletor rápido da barra do bloco de código. */
export const LINGUAGENS_LOCAIS: ReadonlyArray<readonly [string, string]> = [
  ['javascript', 'JavaScript'],
  ['c', 'C'],
  ['python', 'Python'],
];

export const LINGUAGENS_REMOTAS: ReadonlyArray<readonly [string, string]> = [
  ['cpp', 'C++'],
  ['java', 'Java'],
  ['csharp', 'C#'],
  ['go', 'Go'],
  ['rust', 'Rust'],
  ['ruby', 'Ruby'],
  ['php', 'PHP'],
  ['r', 'R'],
  ['fortran', 'Fortran'],
  ['matlab', 'MATLAB'],
];

export const LINGUAGENS_DE_DESTAQUE: ReadonlyArray<readonly [string, string]> = [
  ['typescript', 'TypeScript'],
  ['sql', 'SQL'],
  ['bash', 'Bash / Shell'],
  ['json', 'JSON'],
  ['html', 'HTML'],
  ['css', 'CSS'],
  ['yaml', 'YAML'],
  ['markdown', 'Markdown'],
  ['latex', 'LaTeX'],
  ['plaintext', 'Texto simples (plaintext)'],
];

/** Todos os valores conhecidos, usados para decidir quando a linguagem é personalizada. */
export const LINGUAGENS_CONHECIDAS = new Set([
  ...LINGUAGENS_LOCAIS.map(([valor]) => valor),
  ...LINGUAGENS_REMOTAS.map(([valor]) => valor),
  ...LINGUAGENS_DE_DESTAQUE.map(([valor]) => valor),
]);
