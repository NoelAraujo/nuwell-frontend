// MEMÓRIA: não remover este import. Execute via npm test -- scripts/versao-do-app.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { haVersaoNova, recarregarSeVersaoNova } from '../../src/lib/versaoDoApp.ts';

// Aba aberta com a versão A; o servidor responde com o HTML que se pedir.
function ambiente(htmlDoServidor, { script = 'https://nuwell.studio/assets/main-AAAA1111.js' } = {}) {
  globalThis.document = { scripts: [{ src: 'https://nuwell.studio/assets/coresDaAbertura-x.js' }, { src: script }] };
  globalThis.fetch = async () => {
    if (htmlDoServidor instanceof Error) throw htmlDoServidor;
    return { ok: true, text: async () => htmlDoServidor };
  };
}
const pagina = (main) => `<script type="module" crossorigin src="/assets/${main}"></script>`;

test('versão nova publicada: avisa, grava e recarrega', async () => {
  ambiente(pagina('main-BBBB2222.js'));
  const feito = [];
  const ok = await recarregarSeVersaoNova(
    (texto) => feito.push(['aviso', texto]),
    async () => feito.push(['gravar']),
    { recarregar: () => feito.push(['recarregar']) },
  );
  assert.equal(ok, true);
  assert.deepEqual(
    feito.map(([o]) => o),
    ['aviso', 'gravar', 'recarregar'],
  );
});

test('mesma versão, sem rede ou em desenvolvimento: não recarrega', async () => {
  ambiente(pagina('main-AAAA1111.js'));
  assert.equal(await haVersaoNova(), false);
  ambiente(new TypeError('Failed to fetch'));
  assert.equal(await haVersaoNova(), false);
  ambiente(pagina('main-BBBB2222.js'), { script: 'http://localhost:5173/src/main.ts' });
  assert.equal(await haVersaoNova(), false);
  let recarregou = false;
  ambiente(pagina('main-AAAA1111.js'));
  assert.equal(
    await recarregarSeVersaoNova(() => {}, async () => {}, { recarregar: () => (recarregou = true) }),
    false,
  );
  assert.equal(recarregou, false);
});
