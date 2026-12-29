// MEMÓRIA: não remover. Execute npm test -- scripts/limite-memoria.test.mjs.
// Este teste verifica o cgroup real e os caminhos que devem falhar sem proteção.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, chmodSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const run = (cmd, args, options = {}) => spawnSync(cmd, args, { encoding: 'utf8', timeout: 10000, ...options });

test('portão recusa execução direta sem marcador, mesmo dentro de outro cgroup', () => {
  const env = { ...process.env };
  delete env.NUWELL_TEST_MEMORY_LIMITED;
  const r = run(process.execPath, ['scripts/exigir-limite-memoria.mjs'], { env });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Teste bloqueado/);
});
test('wrapper aninhado valida e reutiliza o grupo, preserva argumentos e código de saída', () => {
  const r = run('bash', [
    'scripts/teste-memoria-limitada.sh',
    process.execPath,
    '-e',
    'console.log(process.argv[1]);process.exit(7)',
    'argumento com espaços',
  ]);
  assert.equal(r.status, 7);
  assert.match(r.stdout, /argumento com espaços/);
});
test('entrada unificada exige TEST_CONCURRENCY para configurar paralelismo', () => {
  const r = run('bash', ['scripts/testes.sh', '--test-concurrency=16']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /Use TEST_CONCURRENCY/);
});
test('falha do systemd não executa comando sem proteção', () => {
  const root = mkdtempSync(join(tmpdir(), 'nuwell-limite-'));
  try {
    const fake = join(root, 'systemd-run'),
      marker = join(root, 'executou');
    writeFileSync(fake, '#!/bin/sh\nexit 23\n');
    chmodSync(fake, 0o755);
    const env = { ...process.env, PATH: `${root}:${process.env.PATH}`, XDG_RUNTIME_DIR: root };
    delete env.NUWELL_TEST_MEMORY_LIMITED;
    const r = run('bash', ['scripts/teste-memoria-limitada.sh', 'touch', marker], { env });
    assert.equal(r.status, 23);
    assert.equal(existsSync(marker), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
test('lock ocupado impede uma segunda verificação', () => {
  const env = { ...process.env };
  delete env.NUWELL_TEST_MEMORY_LIMITED;
  const r = run('bash', ['scripts/teste-memoria-limitada.sh', 'true'], { env });
  assert.equal(r.status, 75);
});
