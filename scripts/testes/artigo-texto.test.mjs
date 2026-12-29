// MEMÓRIA: não remover este import. Execute via npm test -- scripts/artigo-texto.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { linhasDoTexto } from '../../src/lib/blocos/artigo/texto.ts';
import {
  DISPOSITIVOS_ARTIGO,
  completarDadosArtigo,
  tirarPadroesArtigo,
  validarDadosArtigo,
} from '../../src/lib/blocos/artigo/modelo.ts';

// Página de 600 x 800 pontos; no PDF o y cresce para cima.
const visao = { width: 600, height: 800, transform: [1, 0, 0, -1, 0, 800] };
const item = (str, x, y, width, tamanho = 10) => ({ str, width, transform: [tamanho, 0, 0, tamanho, x, y] });

test('junta os trechos da mesma linha e separa as colunas', () => {
  const linhas = linhasDoTexto(
    [item('Abs', 50, 700, 18), item('tract', 68, 700, 25), item('of the', 96, 700, 30), item('coluna dois', 320, 700, 60),
      item('segunda linha', 50, 688, 70), { str: '  ', width: 3, transform: [10, 0, 0, 10, 0, 0] },
      { str: 'carimbo', width: 40, transform: [0, 10, -10, 0, 20, 300] }],
    visao,
  );
  assert.deepEqual(linhas.map((l) => l.t), ['Abstract of the', 'coluna dois', 'segunda linha']);
  assert.ok(Math.abs(linhas[0].x - 50 / 600) < 0.001);
  assert.ok(Math.abs(linhas[0].y - (800 - 700 - 8.5) / 800) < 0.001);
  assert.ok(Math.abs(linhas[0].l - 76 / 600) < 0.001);
});

test('o artigo aceita texto nas páginas e legenda nos destaques', () => {
  const linhas = linhasDoTexto([item('Resumo', 0, 795, 900, 20)], visao);
  assert.ok(linhas[0].x + linhas[0].l <= 1 && linhas[0].y >= 0);
  const dados = {
    paginas: [{ id: 'p1', imagem: 'imagens/a.png', linhas }],
    destaques: [{ id: 'd1', pagina: 'p1', legenda: 'O resumo', area: { x: 0, y: 0, largura: 1, altura: 0.1 } }],
  };
  assert.equal(validarDadosArtigo(dados), null);
  dados.paginas[0].linhas = [{ t: 'sem posição' }];
  assert.match(validarDadosArtigo(dados), /obrigatório/);
});

test('o artigo aceita molduras de dispositivo, omite o padrão e recusa valor inválido', () => {
  for (const dispositivo of DISPOSITIVOS_ARTIGO) {
    assert.equal(validarDadosArtigo({ paginas: [], destaques: [], dispositivo }), null, dispositivo);
  }
  assert.equal(completarDadosArtigo({ paginas: [], destaques: [] }).dispositivo, 'nenhum');
  assert.equal('dispositivo' in tirarPadroesArtigo({ paginas: [], destaques: [], dispositivo: 'nenhum' }), false);
  assert.equal(tirarPadroesArtigo({ paginas: [], destaques: [], dispositivo: 'notebook' }).dispositivo, 'notebook');
  assert.notEqual(validarDadosArtigo({ paginas: [], destaques: [], dispositivo: 'projetor' }), null);
});
