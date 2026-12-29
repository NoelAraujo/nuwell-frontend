// MEMÓRIA: não remover este import. Execute via npm test -- scripts/imagens-externas.test.mjs.
import '../exigir-limite-memoria.mjs';
import '../lib/registrar-runas.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';

const { BancoNavegador } = await import('../../src/lib/projetos/bancoNavegador.ts');
const { externalizarImagens, internalizarImagens } = await import('../../src/lib/projetos/imagensExternas.ts');

const dataUrl = (tipo = 'png') => `data:image/${tipo};base64,${randomBytes(60_000).toString('base64')}`;
const deck = (...imagens) =>
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Imagens' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'T' },
      g: { base: 'coluna', colunas: [1], linhas: imagens.map(() => 1), areas: imagens.map((_, n) => [`f${n}`]) },
    },
    ...imagens.map((imagem, n) => ({ i: `f${n}`, T: 'figura', d: { imagem, alt: `foto ${n}` } })),
  ]
    .map((r) => JSON.stringify(r))
    .join('\n') + '\n';

/** O backend interno do banco só aparece pelo comportamento: o texto bruto vem de `listarDecks`. */
test('externaliza e internaliza sem perder um byte, repetindo a imagem só uma vez', async () => {
  const a = dataUrl('png'),
    b = dataUrl('jpeg');
  const texto = `x ${a} y ${b} z ${a}`;
  const guardados = new Map();
  const { texto: curto, novas } = await externalizarImagens(texto, () => false);
  assert.ok(curto.length < 200, `texto guardado curto (${curto.length})`);
  assert.equal(novas.length, 2, 'a imagem repetida é gravada uma vez');
  assert.ok(novas.every((n) => /^[0-9a-f]{16}\.(png|jpg)$/.test(n.arquivo)));
  for (const n of novas) guardados.set(n.arquivo, new Blob([n.bytes]));
  const volta = await internalizarImagens('p', curto, async (arquivo) => guardados.get(arquivo) ?? null);
  assert.equal(volta, texto);
  const jaTem = await externalizarImagens(texto, () => true);
  assert.equal(jaTem.novas.length, 0, 'o que já está gravado não volta');
});

test('referência sem asset fica como está (não quebra deck de outra origem)', async () => {
  const texto = '{"imagem":"imagens/0123456789abcdef.png"}';
  assert.equal(await internalizarImagens('p', texto, async () => null), texto);
});

test('banco: o deck guardado é pequeno, a leitura devolve o texto original e a revisão fecha', async () => {
  const banco = new BancoNavegador();
  const original = deck(dataUrl('png'), dataUrl('webp'), dataUrl('png'));
  assert.ok(original.length > 150_000);
  const salvo = await banco.salvarProjeto('aula', original, null);
  assert.equal(salvo.ok, true, salvo.erro);

  const lido = await banco.lerProjeto('aula');
  assert.equal(lido.texto, original, 'leitura idêntica ao que o editor enviou');
  assert.equal(lido.revisao, salvo.revisao);

  // Segundo salvamento com a revisão lida: sem conflito, nada de regravar o que já existe.
  const outro = original.replace('foto 0', 'foto zero');
  const salvo2 = await banco.salvarProjeto('aula', outro, lido.revisao);
  assert.equal(salvo2.ok, true, 'revisão lida continua válida');
  assert.equal((await banco.lerProjeto('aula')).texto, outro);

  // Renomear mantém as imagens (agora como assets do nome novo).
  const renomeado = await banco.renomearProjeto('aula', 'aula nova');
  assert.equal(renomeado.ok, true, renomeado.erro);
  assert.equal((await banco.lerProjeto(renomeado.nome)).texto, outro);
});
