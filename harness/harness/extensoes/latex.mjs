// Lê uma lista JSON de fórmulas e devolve, na mesma ordem, o erro do KaTeX ou null.
import { readFile } from 'node:fs/promises';
import katex from 'katex';

const formulas = JSON.parse(await readFile('/dev/stdin', 'utf8'));
const erro = (f) => {
  const latex = f.replace(/\\alvo(?![a-zA-Z])/g, '').replace(/\{destaque[1-4]\}/g, '{#123456}');
  try {
    katex.renderToString(latex, { displayMode: true, strict: false, throwOnError: true, maxExpand: 500 });
    return null;
  } catch (e) {
    return String(e.message).slice(0, 200);
  }
};
process.stdout.write(JSON.stringify(formulas.map(erro)));
