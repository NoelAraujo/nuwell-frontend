// MEMÓRIA: não remover este import. Execute via npm test -- scripts/fundo-slide.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abrir, paraNDJSON, validar } from '../../src/lib/deck/ndjson.ts';
import { abrirEspacoSobreDinamico, dinamicoComoFundo } from '../../src/lib/deck/fundoDinamico.ts';
import { criarBloco } from '../../src/lib/deck/editar.ts';
import { coresDaPaleta, criarDadosDinamico } from '../../src/lib/blocos/dinamico/modelo.ts';
import { PRESETS } from '../../src/lib/deck/presets.ts';
import { referenciaCorHarmonica } from '../../src/lib/coresHarmonicas.ts';
import {
  compositeOver,
  contrastRatio,
  INK_CLARO,
  INK_ESCURO,
  melhorTomContraste,
  superficiesHarmonicas,
} from '../../src/lib/block-studio/cores.ts';

function deckComFundo(fundo, aparencia) {
  return {
    titulo: 'Teste Fundo e Cores',
    slides: [
      {
        id: 1,
        layout: 'columns',
        square: false,
        category: 'SEÇÃO',
        number: '01',
        footer: '',
        ...(fundo !== undefined && { fundo }),
        blocks: [
          {
            id: 'a',
            type: 'titulo',
            data: { titulo: 'Capa', subtitulo: 'Subtítulo' },
            ...(aparencia && { aparencia }),
          },
          { id: 'b', type: 'texto', data: { texto: 'Conteúdo.' } },
        ],
        grid: PRESETS.columns,
      },
    ],
  };
}

test('round-trip NDJSON v3 preserva fundo de cor harmônica e cor livre no bloco com opacidade', () => {
  const corHarmonicaFundo = referenciaCorHarmonica('background', 3);
  const corHarmonicaBorda = referenciaCorHarmonica('annotation', 0);
  const deck = deckComFundo(
    { tipo: 'cor', cor: corHarmonicaFundo, texto: 'claro' },
    { corFundo: '#ffffffe0', corTexto: '#1e2f36', borda: corHarmonicaBorda },
  );
  assert.deepEqual(validar(deck), { ok: true, erros: [] });
  const ndjson = paraNDJSON(deck);
  const reaberto = abrir(ndjson);
  assert.equal(reaberto.ok, true);
  if (!reaberto.ok) return;
  assert.deepEqual(reaberto.deck.slides[0].fundo, { tipo: 'cor', cor: corHarmonicaFundo, texto: 'claro' });
  assert.deepEqual(reaberto.deck.slides[0].blocks[0].aparencia, {
    corFundo: '#ffffffe0',
    corTexto: '#1e2f36',
    borda: corHarmonicaBorda,
  });
});

test('round-trip NDJSON v3 preserva fundo de imagem com véu, foco, desfoque e opacidade', () => {
  const fundo = {
    tipo: 'imagem',
    imagem: '/api/projetos/demo/imagens/capa.webp',
    ajuste: 'contain',
    foco: { x: 0.25, y: 0.75 },
    opacidade: 0.85,
    veu: { cor: 'escuro', intensidade: 0.45 },
    desfoque: 6,
    texto: 'claro',
  };
  const deck = deckComFundo(fundo);
  assert.deepEqual(validar(deck), { ok: true, erros: [] });
  const reaberto = abrir(paraNDJSON(deck));
  assert.equal(reaberto.ok, true);
  if (!reaberto.ok) return;
  assert.deepEqual(reaberto.deck.slides[0].fundo, fundo);
});

test('rejeita fundo inválido no NDJSON e na validação', () => {
  const invalido = deckComFundo({ tipo: 'imagem', imagem: 'capa.png', desfoque: 25 });
  assert.equal(validar(invalido).ok, false);

  const veuInvalido = deckComFundo({ tipo: 'imagem', imagem: 'capa.png', veu: { cor: 'escuro', intensidade: 0.99 } });
  assert.equal(validar(veuInvalido).ok, false);

  const campoExtra = deckComFundo({ tipo: 'cor', cor: '#111111', extra: 1 });
  assert.equal(validar(campoExtra).ok, false);
});

test('todas as superfícies harmônicas padrão atingem WCAG AAA no texto principal e AA+ no secundário em todos os acentos', () => {
  const acentos = [
    '#356fd1',
    '#326fd2',
    '#0e8073',
    '#17833f',
    '#97691b',
    '#b85510',
    '#d03b3b',
    '#d72665',
    '#8155e4',
    '#4a6585',
  ];
  for (const acento of acentos) {
    for (const sup of superficiesHarmonicas(acento)) {
      const principal = contrastRatio(sup.ink, sup.color);
      const muted = sup.tone === 'dark' ? '#dce7ee' : '#354852';
      const secundario = contrastRatio(muted, sup.color);
      assert.ok(
        principal >= 7.0,
        `Contraste principal insuficiente (${principal.toFixed(2)}:1) em ${sup.id} com acento ${acento}`,
      );
      assert.ok(
        secundario >= 4.5,
        `Contraste secundário insuficiente (${secundario.toFixed(2)}:1) em ${sup.id} com acento ${acento}`,
      );
    }
  }
  // Cartões neutros padrão (claro sobre fundo escuro, escuro sobre fundo claro)
  assert.ok(contrastRatio(INK_ESCURO, compositeOver('#ffffffeb', '#151a1e')) >= 10);
  assert.ok(contrastRatio(INK_CLARO, compositeOver('#121b21e0', '#ffffff')) >= 10);
});

test('melhorTomContraste compõe transparência sobre o fundo base antes de escolher claro ou escuro', () => {
  // Preto 37% sobre branco vira cinza claro (#9f9f9f): precisa de texto escuro ('light')
  assert.equal(melhorTomContraste('#00000060', '#ffffff'), 'light');
  // Branco 37% sobre grafite escuro vira cinza escuro: precisa de texto claro ('dark')
  assert.equal(melhorTomContraste('#ffffff60', '#151a1e'), 'dark');
  // Cartão escuro 88% sobre branco precisa de texto claro ('dark')
  assert.equal(melhorTomContraste('#121b21e0', '#ffffff'), 'dark');
});

const slideDinamico = (data, extra = {}) => ({
  id: 1,
  layout: 'coluna',
  square: false,
  category: '',
  number: '01',
  footer: '',
  blocks: [{ id: 'b1', type: 'dinamico', data: { ...criarDadosDinamico(), ...data }, ...extra }],
  grid: { colunas: [1], linhas: [1], areas: [['b1']] },
});

test('fundo dinâmico do slide: round-trip só com o que foge do padrão', () => {
  const fundo = { tipo: 'dinamico', dinamico: { estilo: 'vetores', paleta: 'papel' }, areaTexto: 'direita' };
  const reaberto = abrir(paraNDJSON(deckComFundo(fundo)));
  assert.equal(reaberto.ok, true);
  assert.deepEqual(reaberto.deck.slides[0].fundo, fundo);
  assert.deepEqual(abrir(paraNDJSON(deckComFundo({ tipo: 'dinamico' }))).deck.slides[0].fundo, { tipo: 'dinamico' });
  for (const invalido of [
    { tipo: 'dinamico', dinamico: { titulo: 'Texto é bloco' } },
    { tipo: 'dinamico', dinamico: { estilo: 'inexistente' } },
    { tipo: 'dinamico', dinamico: { paleta: 'papel', cores: coresDaPaleta('papel') } },
    { tipo: 'dinamico', dinamico: { paleta: 'custom' } },
    { tipo: 'dinamico', areaTexto: 'topo' },
  ])
    assert.equal(validar(deckComFundo(invalido)).ok, false, JSON.stringify(invalido));
});

test('inserir bloco leva o fundo dinâmico para trás e mantém o texto como título', () => {
  const comTexto = slideDinamico({ estilo: 'vetores', paleta: 'grafite', titulo: 'Campos', subtitulo: '' });
  const antes = JSON.stringify(comTexto);
  const base = abrirEspacoSobreDinamico(comTexto, 'texto');
  assert.equal(JSON.stringify(comTexto), antes, 'não altera a entrada');
  assert.deepEqual(base.fundo, {
    tipo: 'dinamico',
    dinamico: { estilo: 'vetores', paleta: 'grafite' },
  });
  assert.deepEqual(
    base.blocks.map((b) => [b.id, b.type, b.data.titulo]),
    [['b1', 'titulo', 'Campos']],
  );
  assert.equal(base.semRotulos, true);
  const { slide } = criarBloco(base, 'texto', 'b1');
  assert.deepEqual(validar({ titulo: 'T', slides: [slide] }), { ok: true, erros: [] });
});

test('fundo dinâmico sem texto sai da grade; em grade ou posição livre só converte a pedido', () => {
  const vazio = slideDinamico({ titulo: 'Escondido', tituloVisivel: false, subtitulo: '' });
  const { slide } = criarBloco(abrirEspacoSobreDinamico(vazio, 'equacao'), 'equacao', 'b1');
  assert.deepEqual(
    slide.blocks.map((b) => b.type),
    ['equacao'],
  );
  assert.deepEqual(validar({ titulo: 'T', slides: [slide] }), { ok: true, erros: [] });
  const emGrade = slideDinamico({ tela: { modo: 'grade' } });
  assert.equal(abrirEspacoSobreDinamico(emGrade, 'texto'), emGrade);
  const livre = slideDinamico({ titulo: '', subtitulo: '' }, { pos: [28, 10, 40, 80] });
  assert.equal(abrirEspacoSobreDinamico(livre, 'texto'), livre);
  assert.equal(dinamicoComoFundo(livre, 'b1').blocks.length, 0);
  assert.equal(dinamicoComoFundo(livre, 'outro'), null);
});
