// MEMÓRIA: não remover este import. Execute via npm test -- scripts/gerar-avisos-terceiros.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gerarAvisos } from '../build/gerar-avisos-terceiros.mjs';

const RAIZ = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const GERADOR = path.join(RAIZ, 'scripts/build/gerar-avisos-terceiros.mjs');
const AVISOS = path.join(RAIZ, 'docs/legal/THIRD-PARTY-NOTICES.md');

function rodarGerador(args = []) {
  return spawnSync(process.execPath, [GERADOR, ...args], {
    cwd: RAIZ,
    encoding: 'utf8',
    timeout: 120_000,
  });
}

function producaoDoLock(lock) {
  return Object.entries(lock.packages || {})
    .filter(([chave, meta]) => chave !== '' && !meta.dev)
    .map(([chave, meta]) => {
      const m = chave.match(/(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/]+)$/);
      return { nome: m ? m[1] : chave, versao: meta.version };
    });
}

// Só `--check`: gerar antes regravaria o arquivo versionado e nunca acusaria que ele envelheceu.
test('o arquivo versionado está em dia com o que o gerador produz', () => {
  const check = rodarGerador(['--check']);
  assert.equal(check.status, 0, check.stderr || check.stdout);
});

test('o resultado contém todos os pacotes de produção do lockfile', async () => {
  const lock = JSON.parse(await readFile(path.join(RAIZ, 'package-lock.json'), 'utf8'));
  const esperados = producaoDoLock(lock);
  const avisos = await readFile(AVISOS, 'utf8');
  assert.ok(esperados.length > 0, 'lockfile sem entradas de produção');
  for (const { nome, versao } of esperados) {
    assert.ok(avisos.includes(`### ${nome}@${versao}`), `THIRD-PARTY-NOTICES.md não contém ${nome}@${versao}`);
  }
});

test('nenhum pacote fica sem texto de licença', async () => {
  const { pacotes, registro } = await gerarAvisos();
  assert.ok(pacotes.length > 0, 'nenhum pacote coletado');
  for (const pkg of pacotes) {
    assert.ok(pkg.licencas.length > 0, `${pkg.nome}@${pkg.versao} sem referência de licença`);
    const ids = new Set(pkg.licencas);
    assert.equal(ids.size, pkg.licencas.length, `${pkg.nome}@${pkg.versao} repete referência`);
    for (const id of pkg.licencas) {
      const texto = registro.porId(id);
      assert.ok(texto, `${pkg.nome}@${pkg.versao}: texto ${id} ausente`);
      assert.ok(texto.corpo.trim().length > 0, `${pkg.nome}@${pkg.versao}: texto ${id} vazio`);
    }
  }
});
