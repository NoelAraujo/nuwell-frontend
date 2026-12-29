// Sondagem do corpus: converte cada .tex e conta blocos de fallback, resíduos de LaTeX e avisos por categoria.
// MEMÓRIA: não remover este import. Execute via ./scripts/teste-memoria-limitada.sh node scripts/beamer-sondagem-corpus.mjs <arquivos.tex...>
import '../exigir-limite-memoria.mjs';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
const listar = (d) =>
  readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? (n.startsWith('.') || n === 'node_modules' ? [] : listar(p)) : [p];
  });
import { converterBeamer } from '../../src/lib/importacao/beamer.ts';
const RES =
  /\\(?:begin|end|textbf|textit|emph|texttt|cite[a-z]*|includegraphics|pause|only|uncover|visible|alert|frametitle|item|label|ref|tikz|newcommand|color|textcolor|href|url|footnote|vspace|hspace|centering|small|large|tiny|bf|it)\b/;
const tot = {};
for (const f of process.argv.slice(2)) {
  const src = readFileSync(f, 'utf8');
  let r;
  try {
    const dir = dirname(f);
    const files = Object.fromEntries(
      listar(dir)
        .filter((p) => /\.(tex|bib)$/.test(p))
        .map((p) => [relative(dir, p), readFileSync(p, 'utf8')]),
    );
    r = converterBeamer(src, { filename: f.split('/').pop(), files });
  } catch (e) {
    console.log('\n#', f, 'ERRO', e.message);
    continue;
  }
  const blocos = r.deck.slides.flatMap((s, i) => s.blocks.map((b) => ({ ...b, slide: i + 1 })));
  const por = {};
  for (const b of blocos) por[b.type] = (por[b.type] ?? 0) + 1;
  console.log(
    `\n# ${f.split('/').slice(-2).join('/')} — ${r.deck.slides.length} slides, ${blocos.length} blocos`,
    JSON.stringify(por),
  );
  for (const b of blocos) {
    const d = b.data ?? {};
    if (b.type === 'fonte') console.log(`  FALLBACK slide ${b.slide}:`, JSON.stringify(d).slice(0, 140));
    const txt = [
      d.texto,
      d.titulo,
      d.subtitulo,
      d.legenda,
      ...(d.itens ?? []),
      ...(d.cabecalhos ?? []),
      ...(d.linhas ?? []).flat(),
    ]
      .filter((x) => typeof x === 'string')
      .join(' ');
    const m = b.type !== 'equacao' && b.type !== 'codigo' && !(b.type === 'figura' && d.tikz) && txt.match(RES);
    if (m)
      console.log(
        `  RESÍDUO ${m[0]} slide ${b.slide} [${b.type}]:`,
        txt.replace(/\s+/g, ' ').slice(Math.max(0, txt.search(RES) - 30), txt.search(RES) + 60),
      );
    if (b.type === 'figura' && !d.tikz && !d.imagem)
      console.log(`  FIGURA-VAZIA slide ${b.slide}`, JSON.stringify(d).slice(0, 120));
  }
  for (const d of r.diagnosticos) {
    const k = d.mensagem
      .replace(/[[{(].*$/, '')
      .replace(/\d+/g, 'N')
      .slice(0, 80);
    tot[k] = (tot[k] ?? 0) + 1;
  }
}
console.log('\n## avisos agregados');
for (const [k, n] of Object.entries(tot).sort((a, b) => b[1] - a[1])) console.log(String(n).padStart(4), k);
