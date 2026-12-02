/**
 * Mapa canônico das extensões de código-fonte aceitas pelo editor.
 *
 * Um único mapa evita divergência entre o bloco de código (`arquivoCodigo`), o
 * importador do navegador, o dashboard e a inserção em lote. O valor é o mesmo
 * vocabulário de `linguagem` usado pelo bloco (`.txt` fica com `''`, o padrão
 * "texto simples" do bloco).
 */

/** Extensão (sem ponto, minúscula) → linguagem do bloco de código. */
export const EXTENSOES_CODIGO: Readonly<Record<string, string>> = {
  py: 'python',
  pyw: 'python',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  tsx: 'typescript',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  java: 'java',
  cs: 'csharp',
  go: 'go',
  rs: 'rust',
  rb: 'ruby',
  php: 'php',
  r: 'r',
  jl: 'julia',
  lua: 'lua',
  kt: 'kotlin',
  swift: 'swift',
  f90: 'fortran',
  f95: 'fortran',
  f: 'fortran',
  m: 'matlab',
  sql: 'sql',
  sh: 'bash',
  bash: 'bash',
  json: 'json',
  html: 'html',
  htm: 'html',
  css: 'css',
  xml: 'xml',
  yml: 'yaml',
  yaml: 'yaml',
  txt: '',
};

/** Extensões do mapa com o ponto, na ordem em que o mapa as declara. */
export const EXTENSOES_CODIGO_COM_PONTO: readonly string[] = Object.keys(EXTENSOES_CODIGO).map((ext) => `.${ext}`);

/** Lista pronta para o atributo `accept` de um `<input type="file">`. */
export const ACCEPT_CODIGO = EXTENSOES_CODIGO_COM_PONTO.join(',');

/** Rótulos das linguagens detectáveis, na ordem em que aparecem no seletor. */
const ROTULOS_DAS_LINGUAGENS: ReadonlyArray<readonly [valor: string, rotulo: string]> = [
  ['python', 'Python'],
  ['javascript', 'JavaScript'],
  ['typescript', 'TypeScript'],
  ['c', 'C'],
  ['cpp', 'C++'],
  ['java', 'Java'],
  ['csharp', 'C#'],
  ['go', 'Go'],
  ['rust', 'Rust'],
  ['julia', 'Julia'],
  ['r', 'R'],
  ['matlab', 'MATLAB'],
  ['fortran', 'Fortran'],
  ['ruby', 'Ruby'],
  ['php', 'PHP'],
  ['lua', 'Lua'],
  ['kotlin', 'Kotlin'],
  ['swift', 'Swift'],
  ['sql', 'SQL'],
  ['bash', 'Bash / Shell'],
  ['html', 'HTML'],
  ['css', 'CSS'],
  ['json', 'JSON'],
  ['yaml', 'YAML'],
  ['xml', 'XML'],
  ['plaintext', 'Texto simples'],
];

/** Linguagens para o seletor do lote: todas as do mapa + texto simples. */
export const LINGUAGENS_CODIGO: ReadonlyArray<{ valor: string; rotulo: string }> = ROTULOS_DAS_LINGUAGENS.map(
  ([valor, rotulo]) => ({ valor, rotulo }),
);

/** Extensão em minúsculas do nome (ou `null` sem extensão). */
export function extensaoDoArquivo(nomeArquivo: string): string | null {
  const base = nomeArquivo.split(/[\\/]/).pop() ?? '';
  const ponto = base.lastIndexOf('.');
  if (ponto <= 0 || ponto === base.length - 1) return null;
  return base.slice(ponto + 1).toLowerCase();
}

/** Linguagem pela extensão do nome; `null` quando a extensão não é de código conhecido. */
export function linguagemPorExtensao(nomeArquivo: string): string | null {
  const ext = extensaoDoArquivo(nomeArquivo);
  if (!ext) return null;
  return Object.hasOwn(EXTENSOES_CODIGO, ext) ? EXTENSOES_CODIGO[ext]! : null;
}

/** O arquivo tem extensão de código-fonte reconhecida? `.txt` conta como código. */
export function ehArquivoCodigo(nomeArquivo: string): boolean {
  return linguagemPorExtensao(nomeArquivo) !== null;
}

/** Rótulo legível da linguagem (valor desconhecido cai no próprio valor em maiúsculas). */
export function rotuloDaLinguagem(valor: string): string {
  const encontrado = LINGUAGENS_CODIGO.find((linguagem) => linguagem.valor === valor);
  if (encontrado) return encontrado.rotulo;
  return valor ? valor.toUpperCase() : 'Texto simples';
}
