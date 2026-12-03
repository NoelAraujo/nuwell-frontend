/**
 * Linguagens que o "Executar" reconhece, e por onde cada uma roda.
 *
 * O botão só aparece quando `normalizeRunLanguage` devolve algo — melhor não
 * ter botão do que ter um que sempre falha.
 */

export type RunLanguage =
  | 'c'
  | 'cpp'
  | 'python'
  | 'java'
  | 'csharp'
  | 'javascript'
  | 'go'
  | 'rust'
  | 'ruby'
  | 'php'
  | 'r'
  | 'fortran'
  | 'matlab'
  | 'julia'
  | 'shell';

/**
 * Onde a linguagem executa:
 *   picoc      — interpretador C em WASM, local (~30 ms)
 *   pyodide    — Python em WASM, local (primeira carga baixa ~13 MB)
 *   javascript — Worker do navegador, local (~1 ms), com a cascata como rede
 *   unkernel   — Linux em WebAssembly no navegador (BusyBox imediato para shell;
 *                imagem ARM64 .erofs para compiladores locais)
 *   remote     — cascata Judge0 → Wandbox (opt-in)
 */
export type RuntimeStrategy = 'picoc' | 'pyodide' | 'javascript' | 'unkernel' | 'remote';

const RUN_LANGUAGES = new Set<string>([
  'c',
  'cpp',
  'python',
  'java',
  'csharp',
  'javascript',
  'go',
  'rust',
  'ruby',
  'php',
  'r',
  'fortran',
  'matlab',
  'julia',
  'shell',
]);

/**
 * Apelidos que `normalizeHighlightLanguage` não cobre.
 *
 * Ele resolve os comuns (js→javascript, rs→rust, rb→ruby, cc/cxx→cpp), mas não
 * conhece C#, MATLAB nem Fortran — que não têm runtime de highlight próprio no
 * app. Como a origem é a classe `language-*` do slide do professor, aceitamos
 * as grafias que ele realmente escreve.
 */
const ALIASES: Record<string, RunLanguage> = {
  'c#': 'csharp',
  cs: 'csharp',
  csharp: 'csharp',
  dotnet: 'csharp',
  'c++': 'cpp',
  cplusplus: 'cpp',
  py: 'python',
  python3: 'python',
  r: 'r',
  rlang: 'r',
  rscript: 'r',
  f: 'fortran',
  f90: 'fortran',
  f95: 'fortran',
  for: 'fortran',
  fortran90: 'fortran',
  gfortran: 'fortran',
  m: 'matlab',
  octave: 'matlab',
  jl: 'julia',
  julialang: 'julia',
  node: 'javascript',
  js: 'javascript',
  sh: 'shell',
  bash: 'shell',
  zsh: 'shell',
  shellscript: 'shell',
  // TypeScript não é JavaScript executável: destaque não habilita execução.
};

/**
 * Converte a linguagem do slide (já normalizada pelo highlight) na chave usada
 * pelo detector e pelos runtimes. Devolve null quando não sabemos executar.
 */
export function normalizeRunLanguage(language: string | null | undefined): RunLanguage | null {
  const normalized = String(language ?? '')
    .trim()
    .toLowerCase()
    .replace(/^language-/, '')
    .replace(/^lang-/, '');

  if (!normalized) return null;
  if (ALIASES[normalized]) return ALIASES[normalized];
  if (RUN_LANGUAGES.has(normalized)) return normalized as RunLanguage;

  return null;
}

/**
 * Linguagens que rodam nativamente e sem fricção no navegador:
 * - JavaScript (Web Worker, ~1 ms)
 * - Python (Pyodide WASM)
 * - C (PicoC WASM, ~30 ms)
 */
export function isNativeBrowserLanguage(language: string | null | undefined): boolean {
  const normalized = normalizeRunLanguage(language);
  return normalized === 'javascript' || normalized === 'python' || normalized === 'c';
}

/**
 * Por onde a linguagem executa. C, Python e JavaScript rodam local; o resto vai
 * para a rede.
 *
 * JavaScript saiu da cascata remota porque não precisa dela: o próprio navegador
 * executa em milissegundos e continua funcionando sem internet. A cascata
 * permanece como rede de proteção (ver `javascriptRuntime`).
 */
export function getRuntimeStrategy(lang: RunLanguage): RuntimeStrategy {
  if (lang === 'c') return 'picoc';
  if (lang === 'python') return 'pyodide';
  if (lang === 'javascript') return 'javascript';
  if (lang === 'shell') return 'unkernel';
  return 'remote';
}
