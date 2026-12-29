// Sondagem por etapas do Beamer: lê → converte → serializa → reabre → inspeciona cada slide.
// MEMÓRIA: não remover este import. Execute via ./scripts/teste-memoria-limitada.sh node scripts/beamer-sondagem.mjs <zip>
import '../exigir-limite-memoria.mjs';
import { mkdtemp, readFile, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarImportador } from '../../vite/importacao.ts';
import { abrir, paraNDJSON } from '../../src/lib/deck/ndjson.ts';

const zipPath = process.argv[2];
const zip = await readFile(zipPath);
const root = await mkdtemp(join(tmpdir(), 'nuwell-sonda-'));
const T = (s) => console.log(`\n=== ${s}`);
const RESIDUO =
  /\\(?:begin|end|textbf|textit|texttt|textbackslash|cite[a-z]*|input|include|includegraphics|pause|only|uncover|frametitle|framesubtitle|item|label|ref|tikz|usepackage|newcommand|\\)\b|\\\[|\\\]/;
try {
  T('1 preparar (ler pacote + converter)');
  const imp = criarImportador(root);
  const prev = await imp.preparar({ arquivos: [{ nome: 'taylor.zip', base64: zip.toString('base64') }] });
  console.log({ nome: prev.nome, titulo: prev.titulo, slides: prev.slides, avisos: prev.diagnosticos.length });
  for (const d of prev.diagnosticos) console.log(' -', d.nivel, d.arquivo ?? '', '|', d.mensagem);

  T('2 gravar + reabrir (NDJSON)');
  const salvo = await imp.gravar(prev.token);
  const r = abrir(salvo.texto);
  if (!r.ok) throw new Error('reabrir falhou: ' + r.erro);
  const r2 = abrir(paraNDJSON(r.deck));
  console.log('roundtrip estável:', r2.ok && paraNDJSON(r2.deck) === paraNDJSON(r.deck));

  T('3 arquivos gravados');
  const base = join(root, 'projetos', prev.nome);
  for (const sub of ['', 'imagens'])
    console.log(sub || '.', (await readdir(join(base, sub)).catch(() => [])).join(', '));

  T('4 inspeção por slide');
  r.deck.slides.forEach((s, i) => {
    console.log(`\n-- slide ${i + 1} | grade: ${JSON.stringify(s.grid?.colunas?.length ?? '-')} colunas`);
    for (const b of s.blocks) {
      const d = b.data ?? {};
      const textos = [
        d.texto,
        d.latex,
        d.codigo,
        d.legenda,
        d.tikz,
        d.fonte,
        ...(d.itens ?? []),
        ...(d.cabecalhos ?? []),
      ].filter((x) => typeof x === 'string');
      const joined = textos.join(' ⏎ ');
      const flags = [];
      if (RESIDUO.test(b.type === 'equacao' || (b.type === 'figura' && d.tikz) ? '' : joined))
        flags.push('RESÍDUO-LATEX');
      if (b.type === 'figura' && !d.tikz && !d.imagem) flags.push('FIGURA-VAZIA');
      if (b.type === 'figura' && !d.tikz && d.imagem && !/^(imagens\/|\/api\/)/.test(d.imagem))
        flags.push('CAMINHO-ESTRANHO');
      if (b.type === 'equacao' && !d.latex?.trim()) flags.push('EQUAÇÃO-VAZIA');
      if (b.type === 'fonte') flags.push('FALLBACK-FONTE');
      console.log(`  [${b.type}] ${flags.join(' ')} ${joined.replace(/\s+/g, ' ').slice(0, 130)}`);
      if (b.type === 'figura')
        console.log(
          '     figura:',
          JSON.stringify({
            imagem: d.imagem,
            tikz: d.tikz ? d.tikz.slice(0, 40) + '…' : undefined,
            escala: d.escala,
            rotacao: d.rotacao,
            recorte: d.recorte,
            largura: d.largura,
          }),
        );
    }
    if ((process.argv[3] ?? '').split(',').includes(String(i + 1))) {
      console.log('  RAW grid:', JSON.stringify(s.grid));
      for (const b of s.blocks) console.log('  RAW', b.id, b.type, JSON.stringify(b.data).slice(0, 400));
    }
    const extras = Object.keys(s).filter((k) => !['blocks', 'grid', 'id'].includes(k));
    if (extras.length)
      console.log('  slide extras:', extras.map((k) => `${k}=${JSON.stringify(s[k]).slice(0, 80)}`).join(' '));
  });
} finally {
  await rm(root, { recursive: true, force: true });
}
