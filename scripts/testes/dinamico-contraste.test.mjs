// MEMÓRIA: não remover este import. Use npm test -- scripts/dinamico-contraste.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { contrasteDaPaleta, contrasteDoTexto, MANCHAS } from '../../src/lib/blocos/dinamico/contraste.ts';
import { coresDaPaleta, coresVisiveis, criarDadosDinamico, paletaVisivel } from '../../src/lib/blocos/dinamico/modelo.ts';
import { luminanciaHex, razaoContraste } from '../../src/lib/blocos/figura/contraste.ts';
import { reservarMovimento } from '../../src/lib/blocos/dinamico/movimento.ts';
test('texto usa pior contraste de todas as cores da paleta, incluindo fundo', () => {
  for (const nome of ['aurora', 'entardecer', 'oceano', 'papel', 'grafite']) {
    const cores = coresDaPaleta(nome),
      r = contrasteDaPaleta(cores);
    assert.equal(
      r.razao,
      Math.min(...[cores.fundo, ...cores.manchas].map((c) => razaoContraste(luminanciaHex(r.cor), luminanciaHex(c)))),
    );
    const outro = contrasteDaPaleta(cores, r.cor === '#ffffff' ? '#101820' : '#ffffff');
    assert.ok(r.razao >= outro.razao);
  }
  assert.equal(contrasteDaPaleta(coresDaPaleta('papel')).nivel, 'AAA');
  assert.deepEqual(MANCHAS[0], { x: -12, y: -18, largura: 78, altura: 110, duracao: 23 });
});
test('campo vetorial: preto por padrão, branco em papel e cores próprias preservadas', () => {
  const dados = (paleta, cores = coresDaPaleta(paleta)) => ({
    ...criarDadosDinamico(),
    estilo: 'vetores',
    paleta,
    cores,
  });
  for (const paleta of ['aurora', 'oceano', 'grafite']) {
    assert.equal(paletaVisivel('vetores', paleta), 'grafite');
    assert.equal(coresVisiveis(dados(paleta)).fundo, '#000000');
    assert.equal(contrasteDoTexto(dados(paleta)).cor, '#ffffff');
  }
  assert.equal(paletaVisivel('vetores', 'papel'), 'papel');
  assert.equal(coresVisiveis(dados('papel')).fundo, '#ffffff');
  assert.equal(contrasteDoTexto(dados('papel')).nivel, 'AAA');
  const proprias = { fundo: '#102030', manchas: ['#111111', '#222222', '#333333', '#444444'] };
  assert.deepEqual(coresVisiveis(dados('custom', proprias)), proprias);
  assert.deepEqual(coresVisiveis({ ...dados('papel'), estilo: 'malha' }), coresDaPaleta('papel'));
});
test('movimento tem um único dono e descarte antigo não cancela o atual', () => {
  let primeiro = 0,
    segundo = 0;
  const a = reservarMovimento(() => primeiro++),
    b = reservarMovimento(() => segundo++);
  assert.equal(primeiro, 1);
  a();
  const c = reservarMovimento(() => {});
  assert.equal(segundo, 1);
  b();
  c();
});

test('a instância anterior recupera o movimento quando a prévia prioritária sai', () => {
  let dono = '';
  const a = reservarMovimento(
    () => {
      dono = '';
    },
    () => {
      dono = 'a';
    },
  );
  const b = reservarMovimento(
    () => {
      dono = '';
    },
    () => {
      dono = 'b';
    },
  );
  assert.equal(dono, 'b');
  b();
  assert.equal(dono, 'a');
  a();
  assert.equal(dono, '');
});
