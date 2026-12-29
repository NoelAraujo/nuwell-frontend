// MEMÓRIA: não remover este import. Use npm test -- scripts/brotli.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { brotliDecompressSync } from 'node:zlib';
import { arquivoBrotli, compactarPasta, TAMANHO_MINIMO } from '../../vite/brotli.ts';

function pastaDeBuild() {
  const dir = mkdtempSync(join(tmpdir(), 'brotli-'));
  mkdirSync(join(dir, 'assets'));
  const js = 'export const x = 1;\n'.repeat(400);
  writeFileSync(join(dir, 'assets', 'app.js'), js);
  writeFileSync(join(dir, 'index.html'), `<!doctype html>${'<p>olá</p>'.repeat(200)}`);
  writeFileSync(join(dir, 'assets', 'pequeno.css'), 'a{}');
  writeFileSync(join(dir, 'assets', 'fonte.woff2'), Buffer.alloc(4096, 7));
  return { dir, js };
}

test('compacta texto grande, pula o pequeno e o que já é compactado', () => {
  const { dir, js } = pastaDeBuild();
  try {
    const total = compactarPasta(dir);
    assert.equal(total.arquivos, 2);
    assert.ok(total.depois < total.antes);
    assert.equal(brotliDecompressSync(readFileSync(join(dir, 'assets', 'app.js.br'))).toString(), js);
    assert.ok(existsSync(join(dir, 'index.html.br')));
    assert.ok(!existsSync(join(dir, 'assets', 'pequeno.css.br')), `abaixo de ${TAMANHO_MINIMO} bytes não compacta`);
    assert.ok(!existsSync(join(dir, 'assets', 'fonte.woff2.br')), 'woff2 já vem compactado');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('acha o .br da URL, com barra final, query e tipo certo', () => {
  const { dir } = pastaDeBuild();
  try {
    compactarPasta(dir);
    assert.equal(arquivoBrotli(dir, '/assets/app.js?v=1')?.tipo, 'text/javascript; charset=utf-8');
    assert.equal(arquivoBrotli(dir, '/')?.arquivo, join(dir, 'index.html.br'));
    assert.equal(arquivoBrotli(dir, '/assets/pequeno.css'), null, 'sem .br: segue para o gzip do preview');
    assert.equal(arquivoBrotli(dir, '/nao-existe.js'), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('não sai da pasta nem quebra com URL malformada', () => {
  const { dir } = pastaDeBuild();
  try {
    compactarPasta(dir);
    assert.equal(arquivoBrotli(dir, '/../../etc/passwd'), null);
    assert.equal(arquivoBrotli(dir, '/%2e%2e/%2e%2e/etc/passwd'), null);
    assert.equal(arquivoBrotli(dir, '/%E0%A4%A'), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
