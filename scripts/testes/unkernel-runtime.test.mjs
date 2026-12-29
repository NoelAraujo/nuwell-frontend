import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getRuntimeStrategy, normalizeRunLanguage } from '../../src/lib/blocos/codigo/execucao/runCodeLanguages.ts';
import { montarComandoUnkernel, runUnkernel } from '../../src/lib/blocos/codigo/execucao/unkernelRuntime.ts';

const STRINGS = {
  stdoutLabel: 'Saída',
  stderrLabel: 'Erro',
  timeoutLabel: 'Tempo excedido',
  timeoutHint: 'Verifique laços infinitos.',
  localRuntimeFailed: 'Falha local',
  localRuntimeUnavailable: 'Indisponível localmente.',
};

describe('unkernelRuntime', () => {
  it('reconhece sh/bash/zsh/shell com estratégia unkernel', () => {
    assert.equal(normalizeRunLanguage('sh'), 'shell');
    assert.equal(normalizeRunLanguage('bash'), 'shell');
    assert.equal(normalizeRunLanguage('language-shell'), 'shell');
    assert.equal(getRuntimeStrategy('shell'), 'unkernel');
  });

  it('monta comando BusyBox sem exigir distro para shell e exige distro para C++', () => {
    const sh = montarComandoUnkernel('shell');
    assert.equal(sh.recipe.requiresDistro, false);
    assert.match(sh.script, /sh "\/tmp\/nuwell_run\/main\.sh"/);

    const cpp = montarComandoUnkernel('cpp');
    assert.equal(cpp.recipe.requiresDistro, true);
    assert.match(cpp.script, /command -v g\+\+/);
  });

  it('devolve stdout/stderr de execução bem-sucedida', async () => {
    const res = await runUnkernel('echo ola', 'shell', {
      strings: STRINGS,
      execute: async () => ({ status: 'ok', stdout: 'ola\n', stderr: '', exitCode: 0 }),
    });
    assert.equal(res.failed, false);
    assert.equal(res.meta, 'unkernel');
    assert.deepEqual(res.blocks, [{ kind: 'stdout', label: 'Saída', text: 'ola' }]);
  });

  it('orienta sobre imagem .erofs quando falta distro e não há fallback remoto', async () => {
    const res = await runUnkernel('int main(){}', 'cpp', {
      strings: STRINGS,
      distroUrl: '',
      execute: async () => ({ status: 'missing-distro', stdout: '', stderr: '', exitCode: null }),
    });
    assert.equal(res.failed, true);
    assert.equal(res.meta, 'unkernel-missing-distro');
    assert.match(res.blocks[0]?.text ?? '', /\.erofs/);
  });

  it('escala para fallback remoto quando fornecido e distro está ausente', async () => {
    const res = await runUnkernel('int main(){}', 'cpp', {
      strings: STRINGS,
      execute: async () => ({ status: 'missing-distro', stdout: '', stderr: '', exitCode: null }),
      escalateToRemote: async () => ({
        blocks: [{ kind: 'stdout', label: 'Saída', text: 'remoto' }],
        failed: false,
        meta: 'remote',
      }),
    });
    assert.equal(res.failed, false);
    assert.equal(res.meta, 'remote');
  });
});
