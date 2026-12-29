import { readFile, readdir, writeFile } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Escala do conteúdo dos blocos (slider "Tamanho do conteúdo", docs/TAMANHO-DO-CONTEUDO.md):
// todo font-size em unidade de container (cqw, cqh…) dentro de um bloco do slide precisa
// multiplicar var(--deck-content-scale, 1). Cabeçalho e rodapé do slide não escalam.
export const SCALE = 'var(--deck-content-scale, 1)';
const BLOCK_SELECTOR = /\.d-[\w-]+|\.deck-content|\.deck-board/;
const CHROME_SELECTOR = /\.deck-header|\.deck-footer/;
const CQ_LENGTH = /\d*\.?\d+cq[wh]|\d*\.?\d+cq(?:i|b|min|max)/;

/** Regras mais internas `seletor{declarações}` (dentro de @media/@container também). */
function* innermostRules(css) {
  const pattern = /([^{}]+)\{([^{}]*)\}/g;
  for (const match of css.matchAll(pattern))
    yield { selector: match[1], body: match[2], index: match.index, length: match[0].length };
}

const isBlockRule = (selector) => {
  const parts = selector
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  return parts.length > 0 && parts.every((part) => BLOCK_SELECTOR.test(part) && !CHROME_SELECTOR.test(part));
};

/** `font-size:X` e o tamanho do atalho `font: X família`. */
const DECLARATION = /(^|;)(\s*)(font(?:-size)?\s*:\s*)([^;!]+?)(\s*(?:!important)?\s*)(?=;|$)/g;

function rewriteBody(body, onFind) {
  return body.replace(DECLARATION, (whole, sep, space, prop, value, tail) => {
    if (value.includes('--deck-content-scale')) return whole;
    // No atalho `font: <tamanho> <família>`, só o primeiro termo é o tamanho.
    const shorthand = !prop.startsWith('font-size');
    const size = shorthand ? value.trim().split(/\s+/)[0] : value.trim();
    if (!CQ_LENGTH.test(size)) return whole;
    onFind(`${prop}${size}`);
    const rest = shorthand ? value.trim().slice(size.length) : '';
    return `${sep}${space}${prop}calc(${size} * ${SCALE})${rest}${tail}`;
  });
}

export function findUnscaledFontSizes(css) {
  const findings = [];
  for (const rule of innermostRules(css)) {
    if (!isBlockRule(rule.selector)) continue;
    rewriteBody(rule.body, (declaration) =>
      findings.push({
        line: css.slice(0, rule.index).split('\n').length,
        selector: rule.selector.trim().slice(0, 80),
        declaration,
      }),
    );
  }
  return findings;
}

export function scaleFontSizes(css) {
  let out = '',
    last = 0;
  for (const rule of innermostRules(css)) {
    if (!isBlockRule(rule.selector)) continue;
    const body = rewriteBody(rule.body, () => {});
    if (body === rule.body) continue;
    out += css.slice(last, rule.index) + `${rule.selector}{${body}}`;
    last = rule.index + rule.length;
  }
  return out + css.slice(last);
}

const FILES = ['src/styles/base.css', 'src/styles/composition.css'];

async function main() {
  const fix = process.argv.includes('--fix');
  let failures = 0;
  const partes = (await readdir('src/styles/composition'))
    .filter((nome) => nome.endsWith('.css'))
    .map((nome) => resolve('src/styles/composition', nome));
  for (const file of [...FILES.map((path) => resolve(path)), ...partes]) {
    const css = await readFile(file, 'utf8');
    if (fix) {
      const fixed = scaleFontSizes(css);
      if (fixed !== css) await writeFile(file, fixed);
      continue;
    }
    for (const finding of findUnscaledFontSizes(css)) {
      console.error(`${relative(process.cwd(), file)}:${finding.line}: ${finding.selector} { ${finding.declaration} }`);
      failures++;
    }
  }
  if (fix) console.log('Escala do conteúdo: font-size dos blocos reescritos.');
  else if (failures) {
    console.error(
      `Multiplique por ${SCALE} (ou rode: node scripts/check-content-scale.mjs --fix). Ver docs/TAMANHO-DO-CONTEUDO.md.`,
    );
    process.exitCode = 1;
  } else console.log('Escala do conteúdo: todo font-size de bloco acompanha o slider.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();
