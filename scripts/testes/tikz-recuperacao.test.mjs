// MEMÓRIA: não remover este import. Use npm test -- scripts/tikz-recuperacao.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { criarRecuperacaoDesenho } from '../../src/lib/tikz/proprio/recuperacao.ts';
import { prepareTikzSource } from '../../src/lib/tikz/source.ts';

const figura = {
  versao: 1,
  unidade: 'cm',
  dimensao: 2,
  camera: { posicao: [0, 0, 10], alvo: [0, 0, 0], cima: [0, 1, 0] },
  elementos: [],
};
const fonte = String.raw`\draw (0,0) -- (1,1);`;
const imagemAntiga = { id: 'anterior' };

test('desenho bem sucedido substitui a última imagem', async () => {
  const executar = criarRecuperacaoDesenho({ renderizar: async () => ({ id: 'nova' }), tex: async () => '<svg/>' });
  assert.deepEqual(await executar({ figura, modeloEditado: false, ultimaImagem: imagemAntiga }), {
    tipo: 'imagem',
    imagem: { id: 'nova' },
    ultimaImagem: { id: 'nova' },
  });
});

test('auto usa TeX na falha de render quando existe fonte e o modelo não foi editado', async () => {
  let preparada;
  const executar = criarRecuperacaoDesenho({
    renderizar: async () => {
      throw new Error('WebGL indisponível');
    },
    tex: async (fontePreparada) => {
      preparada = fontePreparada;
      return '<svg>ok</svg>';
    },
  });
  const resultado = await executar({ figura, fonte, motor: 'auto', modeloEditado: false, ultimaImagem: imagemAntiga });
  assert.equal(resultado.tipo, 'tex');
  assert.equal(resultado.svg, '<svg>ok</svg>');
  assert.equal(resultado.ultimaImagem, imagemAntiga);
  assert.equal(resultado.motivo.codigo, 'erro-proprio');
  assert.match(preparada.source, /\\begin\{tikzpicture\}/);
});

test('cancelamento, fonte ausente, modo próprio e modelo editado não iniciam TeX', async () => {
  let chamadasTex = 0;
  const falhar = async () => {
    throw new Error('render falhou');
  };
  const executar = criarRecuperacaoDesenho({
    renderizar: falhar,
    tex: async () => {
      chamadasTex++;
      return '<svg/>';
    },
  });
  for (const entrada of [
    { figura, fonte, motor: 'proprio', modeloEditado: false },
    { figura, modeloEditado: false },
    { figura, fonte, modeloEditado: true },
  ]) {
    const resultado = await executar({ ...entrada, ultimaImagem: imagemAntiga });
    assert.equal(resultado.tipo, 'erro');
    assert.equal(resultado.ultimaImagem, imagemAntiga);
  }
  const cancelada = criarRecuperacaoDesenho({
    renderizar: async () => {
      throw new DOMException('cancelado', 'AbortError');
    },
    tex: async () => {
      chamadasTex++;
      return '<svg/>';
    },
  });
  assert.equal((await cancelada({ figura, fonte, modeloEditado: false })).motivo.codigo, 'cancelado');
  assert.equal(chamadasTex, 0);
});

test('falha de TeX mantém a imagem anterior e reporta o motivo estruturado', async () => {
  const executar = criarRecuperacaoDesenho({
    renderizar: async () => {
      throw Object.assign(new Error('modelo sem suporte'), {
        motivo: { codigo: 'recurso-3d', mensagem: 'Requer TeX.' },
      });
    },
    tex: async () => {
      throw new Error('TeX falhou');
    },
  });
  const resultado = await executar({ figura, fonte, modeloEditado: false, ultimaImagem: imagemAntiga });
  assert.equal(resultado.tipo, 'erro');
  assert.equal(resultado.ultimaImagem, imagemAntiga);
  assert.equal(resultado.motivo.codigo, 'erro-proprio');
  assert.equal(resultado.motivo.recurso, 'recurso-3d');
});

test('modelo editado prevalece até sobre TeX forçado', async () => {
  let renderizadas = 0,
    chamadasTex = 0;
  const executar = criarRecuperacaoDesenho({
    renderizar: async () => {
      renderizadas++;
      return { id: 'modelo' };
    },
    tex: async () => {
      chamadasTex++;
      return '<svg/>';
    },
  });
  const resultado = await executar({ figura, fonte, motor: 'tex', modeloEditado: true });
  assert.equal(resultado.tipo, 'imagem');
  assert.equal(renderizadas, 1);
  assert.equal(chamadasTex, 0);
});

test('fonte preparada preserva bibliotecas, pacotes e opções no compilador TeX', async () => {
  const preparada = prepareTikzSource(fonte, {
    libraries: ['arrows.meta'],
    packages: ['amsmath'],
    opcoesLatex: 'scale=2',
  });
  let recebida;
  const executar = criarRecuperacaoDesenho({
    renderizar: async () => {
      throw new Error('render falhou');
    },
    tex: async (entrada) => {
      recebida = entrada;
      return '<svg/>';
    },
  });
  await executar({ figura, fonte: preparada, modeloEditado: false });
  assert.equal(recebida, preparada);
  assert.deepEqual(recebida.libraries, ['arrows.meta']);
  assert.deepEqual(recebida.packages, ['amsmath']);
  assert.equal(recebida.opcoesLatex, 'scale=2');
});

test('cancelamento sinalizado chega ao renderer e não inicia TeX após resolução tardia', async () => {
  const controle = new AbortController();
  let sinalRenderer,
    chamadasTex = 0;
  const executar = criarRecuperacaoDesenho({
    renderizar: async (_figura, opcoes) => {
      sinalRenderer = opcoes.signal;
      controle.abort();
      return { id: 'tardia' };
    },
    tex: async () => {
      chamadasTex++;
      return '<svg/>';
    },
  });
  const resultado = await executar({ figura, fonte, modeloEditado: false, signal: controle.signal });
  assert.equal(sinalRenderer, controle.signal);
  assert.equal(resultado.tipo, 'erro');
  assert.equal(resultado.motivo.codigo, 'cancelado');
  assert.equal(chamadasTex, 0);
});
