// Duplicação grosseira em src/: blocos idênticos de >= 30 linhas em arquivos distintos.
// Somente leitura. Uso: node scripts/relatorio-duplicacao.mjs [--json=arquivo] [--min=30]
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const min = Number(process.argv.find((a) => a.startsWith('--min='))?.slice(6) ?? 30);
const ignorar = /(?:engine\.bundle\.js|plotly\.min\.js|picoc\.umd\.js|\.min\.js|\.d\.ts)$/;
const exts = new Set(['.ts', '.svelte', '.js', '.mjs', '.css', '.html']);

async function andar(dir, relBase) {
  const saida = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const rel = `${relBase}/${e.name}`;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) saida.push(...(await andar(abs, rel)));
    else if (e.isFile() && exts.has(path.extname(e.name)) && !ignorar.test(rel)) saida.push({ abs, rel });
  }
  return saida;
}

const arquivos = await andar(path.join(root, 'src'), 'src');
const porArquivo = new Map();
for (const f of arquivos) {
  const texto = await readFile(f.abs, 'utf8');
  const linhas = [];
  texto.split(/\r?\n/).forEach((bruta, idx) => {
    const norm = bruta.trim().replace(/\s+/g, ' ');
    if (norm) linhas.push({ texto: norm, linha: idx + 1 });
  });
  if (linhas.length >= min) porArquivo.set(f.rel, linhas);
}

function hashJanela(linhas, i) {
  return createHash('sha1')
    .update(
      linhas
        .slice(i, i + min)
        .map((l) => l.texto)
        .join('\n'),
    )
    .digest('base64');
}

const baldes = new Map();
const hashes = new Map(); // arquivo -> array de hash por índice
for (const [rel, linhas] of porArquivo) {
  const hs = new Array(Math.max(0, linhas.length - min + 1));
  for (let i = 0; i < hs.length; i++) {
    const h = hashJanela(linhas, i);
    hs[i] = h;
    let b = baldes.get(h);
    if (!b) baldes.set(h, (b = []));
    b.push({ rel, i });
  }
  hashes.set(rel, hs);
}

const blocos = [];
for (const ocorrencias of baldes.values()) {
  if (ocorrencias.length < 2) continue;
  for (let x = 0; x < ocorrencias.length; x++) {
    for (let y = x + 1; y < ocorrencias.length; y++) {
      const a = ocorrencias[x],
        b = ocorrencias[y];
      if (a.rel === b.rel) continue;
      const ha = hashes.get(a.rel),
        hb = hashes.get(b.rel);
      // Só trata a janela como início de bloco se a anterior não for idêntica.
      if (a.i > 0 && b.i > 0 && ha[a.i - 1] === hb[b.i - 1]) continue;
      const la = porArquivo.get(a.rel),
        lb = porArquivo.get(b.rel);
      // Confirma e estende o bloco para frente.
      let n = 0;
      while (a.i + n < la.length && b.i + n < lb.length && la[a.i + n].texto === lb[b.i + n].texto) n++;
      if (n < min) continue;
      const textoBloco = la
        .slice(a.i, a.i + n)
        .map((l) => l.texto)
        .join('\n');
      if (textoBloco.replace(/\s/g, '').length < min * 20) continue;
      blocos.push({
        arquivoA: a.rel,
        linhaA: la[a.i].linha,
        indiceA: a.i,
        arquivoB: b.rel,
        linhaB: lb[b.i].linha,
        indiceB: b.i,
        linhas: n,
        caracteres: textoBloco.replace(/\s/g, '').length,
        inicio: la[a.i].texto.slice(0, 110),
      });
    }
  }
}

// Remove blocos contidos em outro bloco do mesmo par.
blocos.sort((a, b) => b.linhas - a.linhas || b.caracteres - a.caracteres);
const finais = [];
for (const b of blocos) {
  const contido = finais.some(
    (f) =>
      f.arquivoA === b.arquivoA &&
      f.arquivoB === b.arquivoB &&
      b.indiceA >= f.indiceA &&
      b.indiceA + b.linhas <= f.indiceA + f.linhas,
  );
  if (!contido) finais.push(b);
}
finais.sort((a, b) => b.linhas - a.linhas || b.caracteres - a.caracteres);

const porPar = new Map();
for (const b of finais) {
  const chave = `${b.arquivoA}\0${b.arquivoB}`;
  const atual = porPar.get(chave) ?? { arquivoA: b.arquivoA, arquivoB: b.arquivoB, blocos: 0, linhas: 0, maior: 0 };
  atual.blocos++;
  atual.linhas += b.linhas;
  atual.maior = Math.max(atual.maior, b.linhas);
  porPar.set(chave, atual);
}
const pares = [...porPar.values()].sort((a, b) => b.linhas - a.linhas || b.blocos - a.blocos);

const saida = {
  geradoEm: new Date().toISOString(),
  minimoLinhas: min,
  arquivosAnalisados: porArquivo.size,
  totalBlocos: finais.length,
  totalPares: pares.length,
  linhasDuplicadasSomadas: finais.reduce((s, b) => s + b.linhas, 0),
  pares,
  blocos: finais,
};
const arg = process.argv.find((a) => a.startsWith('--json='));
if (arg) await writeFile(arg.slice(7), JSON.stringify(saida, null, 2));
else console.log(JSON.stringify(saida, null, 2));
