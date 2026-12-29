/** Medição reproduzível de importação HTTP local, usando somente projetos temporários. */
import { readdir, readFile, mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { join, relative, dirname, basename, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { cpus } from 'node:os';
import { criarServico } from '../../vite/servico.ts';
import { abrirPastaDeProjetos } from '../../vite/projetos.ts';
import { abrir } from '../../src/lib/deck/ndjson.ts';
const corpus = resolve('test-fixtures/corpus-importacao');
async function files(dir) {
  return (
    await Promise.all(
      (await readdir(dir, { withFileTypes: true })).map(async (e) =>
        e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)],
      ),
    )
  ).flat();
}
const candidates = (await files(corpus)).filter((p) => p.endsWith('.tex') && !p.includes('/chapters/'));
const mains = [];
for (const path of candidates)
  if (/\\(?:begin\{document\}|begin\{frame\})/.test(await readFile(path, 'utf8'))) mains.push(path);
const root = await mkdtemp(join(tmpdir(), 'nuwell-medicoes-'));
let service;
const server = createServer((req, res) => {
  void service.atender(req, res, () => {
    res.writeHead(404);
    res.end();
  });
});
const rows = [];
try {
  service = await criarServico(root, abrirPastaDeProjetos(root), server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  for (const path of mains) {
    const all = (await files(dirname(path))).filter((p) => /\.(tex|bib|png|jpe?g|webp|svg|gif|avif)$/i.test(p));
    const selected = [];
    let assets = 0,
      source = 0;
    for (const p of all) {
      const data = await readFile(p);
      if (/\.(tex|bib)$/i.test(p)) source += data.length;
      else assets += data.length;
      selected.push({ nome: relative(dirname(path), p), base64: data.toString('base64') });
    }
    const body = JSON.stringify({ arquivos: selected, principal: basename(path) });
    const start = performance.now();
    const response = await fetch(`${origin}/api/importar/beamer`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    });
    const resultText = await response.text(),
      result = JSON.parse(resultText);
    const previewMs = performance.now() - start;
    if (!response.ok) throw Error(`${path}: ${result.erro}`);
    const commitStart = performance.now();
    const savedText = await (await fetch(`${origin}/api/importar/beamer/${result.token}`, { method: 'POST' })).text();
    const saved = JSON.parse(savedText);
    const commitMs = performance.now() - commitStart;
    const deck = abrir(saved.texto);
    if (!deck.ok) throw Error(deck.erro);
    rows.push({
      arquivo: relative(corpus, path),
      slides: deck.deck.slides.length,
      avisos: result.diagnosticos.length,
      arquivos: selected.length,
      fonteBytes: source,
      assetsBytes: assets,
      requestBytes: Buffer.byteLength(body),
      previewResponseBytes: Buffer.byteLength(resultText),
      commitResponseBytes: Buffer.byteLength(savedText),
      ndjsonBytes: Buffer.byteLength(saved.texto),
      previewMs: Number(previewMs.toFixed(2)),
      commitMs: Number(commitMs.toFixed(2)),
    });
  }
  const result = {
    data: new Date().toISOString(),
    node: process.version,
    plataforma: process.platform,
    cpu: cpus()[0]?.model,
    metodo:
      'Uma passagem sem aquecimento pelo HTTP de loopback. Previa inclui conversão e manifesto; commit inclui gravação de assets/origem/deck. Sem TeX/PDF, renderização de navegador ou tokenizer. Bytes incluem JSON/base64, sem compressão.',
    limites: { arquivoExpandidoBytes: 24 * 1024 * 1024, arquivos: 500, fonteParserBytes: 5_000_000 },
    casos: rows,
  };
  console.log(JSON.stringify(result, null, 2));
  if (process.argv.includes('--gravar')) {
    await mkdir('docs/evidencias', { recursive: true });
    await writeFile('docs/evidencias/beamer-importacao.json', JSON.stringify(result, null, 2) + '\n');
  }
} finally {
  await service?.fechar();
  await new Promise((r) => server.close(r));
  await rm(root, { recursive: true, force: true });
}
