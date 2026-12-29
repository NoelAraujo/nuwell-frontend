// MEMÓRIA: não remover este import. Use npm test -- scripts/titulo.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blocoNovo } from '../../src/lib/deck/catalogo.ts';
import { duplicarBloco } from '../../src/lib/deck/editar.ts';
import { abrir, idDeSlide, paraNDJSON, serializar, validarAparencia } from '../../src/lib/deck/ndjson.ts';
import { transacao } from '../../src/lib/deck/operacoes.ts';
import { sincronizarDadosEstruturados } from '../../src/lib/importacao/beamer-validacao.ts';

function slide(blocks = [], { id = 1, layout = 'coluna', rolagem = true } = {}) {
  return {
    id,
    layout,
    square: false,
    category: 'TÍTULO / TESTE',
    number: '01',
    footer: 'Rodapé de teste',
    blocks,
    grid: {
      colunas: [1],
      linhas: blocks.length ? blocks.map(() => 1) : [1],
      areas: blocks.length ? blocks.map((bloco) => [bloco.id]) : [['.']],
      ...(rolagem && { rolagem: true }),
    },
  };
}

const deckCom = (blocks) => ({ titulo: 'Título', slides: [slide(blocks)] });
const linhasDo = (texto) =>
  texto
    .trimEnd()
    .split('\n')
    .map((linha) => JSON.parse(linha));

const blocoTitulo = (id, extras = {}) => {
  const base = blocoNovo('titulo', id);
  return { ...base, data: { ...base.data, ...extras.data }, ...(extras.aparencia && { aparencia: extras.aparencia }) };
};

const linhaDo = (texto, id) => linhasDo(texto).find((linha) => linha.i === id);

test('round-trip: semSubtitulo e extras de aparência vão e voltam', () => {
  const original = blocoTitulo('title', {
    data: { titulo: 'Uma ideia', subtitulo: 'O detalhe', semSubtitulo: true },
    aparencia: { corSecundaria: '#b00020', espaco: 0 },
  });
  const texto = paraNDJSON(deckCom([original]));
  const linha = linhaDo(texto, 'title');

  assert.equal(linha.d.semSubtitulo, true);
  assert.deepEqual(linha.aparencia, { corSecundaria: '#b00020', espaco: 0 });
  assert.equal(Object.hasOwn(linha.d, 'corSecundaria'), false);

  const lido = abrir(texto);
  assert.equal(lido.ok, true, lido.ok ? '' : lido.erro);
  const bloco = lido.deck.slides[0].blocks[0];
  assert.equal(bloco.data.semSubtitulo, true);
  assert.equal(bloco.data.subtitulo, 'O detalhe');
  assert.deepEqual(bloco.aparencia, { corSecundaria: '#b00020', espaco: 0 });
});

test('round-trip: campos ausentes são omitidos e espaco 0 é preservado', () => {
  const semExtras = blocoTitulo('title');
  const texto = paraNDJSON(deckCom([semExtras]));
  const linha = linhaDo(texto, 'title');
  assert.equal(Object.hasOwn(linha.d, 'semSubtitulo'), false);
  assert.equal(Object.hasOwn(linha, 'aparencia'), false);

  const comZero = blocoTitulo('title', { aparencia: { espaco: 0 } });
  const linhaZero = linhaDo(paraNDJSON(deckCom([comZero])), 'title');
  assert.deepEqual(linhaZero.aparencia, { espaco: 0 });
});

test('validação recusa semSubtitulo não booleano, corSecundaria inválida e espaco fora de 0–2', () => {
  const limpo = paraNDJSON(deckCom([blocoTitulo('title')]));
  const com = (alterar) => {
    const linhas = linhasDo(limpo).map((linha) => JSON.parse(JSON.stringify(linha)));
    alterar(linhas.find((linha) => linha.i === 'title'));
    return linhas.map((linha) => JSON.stringify(linha)).join('\n') + '\n';
  };

  const semSubtituloInvalido = abrir(
    com((linha) => {
      linha.d.semSubtitulo = 'sim';
    }),
  );
  assert.equal(semSubtituloInvalido.ok, false);
  assert.match(semSubtituloInvalido.erro, /semSubtitulo/);

  const corInvalida = abrir(
    com((linha) => {
      linha.aparencia = { corSecundaria: 'red;position:fixed' };
    }),
  );
  assert.equal(corInvalida.ok, false);
  assert.match(corInvalida.erro, /corSecundaria/);

  for (const espaco of [-0.1, 2.1, '1']) {
    const fora = abrir(
      com((linha) => {
        linha.aparencia = { espaco };
      }),
    );
    assert.equal(fora.ok, false, `devia recusar espaco ${JSON.stringify(espaco)}`);
    assert.match(fora.erro, /espaco/);
  }
  assert.match(validarAparencia({ espaco: Infinity }), /espaco/);
  assert.match(validarAparencia({ espaco: NaN }), /espaco/);
  assert.equal(validarAparencia({ espaco: 0 }), null);
  assert.equal(validarAparencia({ espaco: 2 }), null);
});

test('salvar conteúdo no diálogo preserva semSubtitulo quando o payload o inclui', () => {
  const original = blocoTitulo('title', {
    data: { titulo: 'Antes', subtitulo: 'Fica', semSubtitulo: true },
    aparencia: { corSecundaria: '#123456', espaco: 1.5 },
  });
  const base = deckCom([original]);
  const bloco = base.slides[0].blocks[0];

  const draft = JSON.parse(JSON.stringify(bloco.data));
  draft.titulo = 'Depois';
  const dados = sincronizarDadosEstruturados('titulo', draft);
  const unset = Object.keys(bloco.data).filter((chave) => !(chave in dados));

  assert.equal(unset.includes('semSubtitulo'), false);

  const aplicado = transacao(base, [{ op: 'set', s: idDeSlide(1), i: 'title', d: dados, unset }]);
  assert.equal(aplicado.ok, true, aplicado.ok ? '' : aplicado.erro);
  const salvo = aplicado.deck.slides[0].blocks[0];
  assert.equal(salvo.data.titulo, 'Depois');
  assert.equal(salvo.data.semSubtitulo, true);
  assert.equal(salvo.data.subtitulo, 'Fica');
  assert.deepEqual(salvo.aparencia, { corSecundaria: '#123456', espaco: 1.5 });
});

test('duplicar bloco mantém semSubtitulo, cor secundária e espaço', () => {
  const original = blocoTitulo('title', {
    data: { semSubtitulo: true },
    aparencia: { corSecundaria: '#0f766e', espaco: 1.2 },
  });
  const feito = duplicarBloco(slide([original]), 'title');
  assert.ok(feito);
  const copia = feito.slide.blocks.find((bloco) => bloco.id === feito.id);
  assert.equal(copia.data.semSubtitulo, true);
  assert.deepEqual(copia.aparencia, original.aparencia);
  assert.notEqual(copia.aparencia, original.aparencia);

  const texto = paraNDJSON({ titulo: 'Duplicado', slides: [feito.slide] });
  for (const linha of linhasDo(texto).filter((linha) => linha.T === 'titulo')) {
    assert.equal(linha.d.semSubtitulo, true);
    assert.deepEqual(linha.aparencia, original.aparencia);
  }
});

test('ausência dos campos mantém o comportamento legado', () => {
  const legado = blocoNovo('titulo', 'title');
  const itens = serializar(deckCom([legado]));
  const item = itens.find((linha) => linha.i === 'title');
  assert.equal(Object.hasOwn(item.d, 'semSubtitulo'), false);
  assert.equal(Object.hasOwn(item, 'aparencia'), false);

  const antigo = [
    { f: 'nuwell/deck/1', v: 3, t: 'Antigo' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'X', rodape: '', cantosRetos: false },
      g: { colunas: [1], linhas: [1], areas: [['title']] },
    },
    { i: 'title', T: 'titulo', d: { titulo: 'Legado', subtitulo: 'Visível' } },
  ];
  const textoAntigo = antigo.map((linha) => JSON.stringify(linha)).join('\n') + '\n';
  for (const versao of [1, 2]) {
    const recusado = abrir(textoAntigo.replace('"v":3', `"v":${versao}`));
    assert.equal(recusado.ok, false, `v${versao} deve ser recusada`);
    assert.match(recusado.erro, new RegExp(`versão ${versao} não é aceita`));
  }
  const lido = abrir(textoAntigo);
  assert.equal(lido.ok, true, lido.ok ? '' : lido.erro);
  const bloco = lido.deck.slides[0].blocks[0];
  assert.equal(bloco.data.semSubtitulo, undefined);
  assert.equal(bloco.aparencia, undefined);
  assert.deepEqual(bloco.data, { titulo: 'Legado', subtitulo: 'Visível' });
});

test('animacao legada é aceita na leitura e descartada: revelação é global', () => {
  const texto =
    [
      { f: 'nuwell/deck/1', v: 3, t: 'Legado' },
      {
        i: 's0000001',
        T: 'slide',
        d: { categoria: '', rodape: '', cantosRetos: false },
        g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['title']] },
      },
      {
        i: 'title',
        T: 'titulo',
        d: { titulo: 'Uma ideia', subtitulo: 'O detalhe', animacao: { parts: { 'title:0': 1, 'subtitle:0': 2 } } },
      },
    ]
      .map((item) => JSON.stringify(item))
      .join('\n') + '\n';
  const lido = abrir(texto);
  assert.equal(lido.ok, true, lido.ok ? '' : lido.erro);
  const bloco = lido.deck.slides[0].blocks[0];
  assert.equal(Object.hasOwn(bloco, 'animation'), false);
  assert.equal(Object.hasOwn(bloco.data, 'animacao'), false);
  assert.equal(Object.hasOwn(linhaDo(paraNDJSON(lido.deck), 'title').d, 'animacao'), false);
});
