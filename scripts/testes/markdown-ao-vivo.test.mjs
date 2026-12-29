/**
 * Testes unitários puros do Modo Fonte ao Vivo (diretivas Markdown, resiliência, detecção de slide e segurança de caminhos).
 *
 * ATENÇÃO À MEMÓRIA: rode via `npm test -- scripts/markdown-ao-vivo.test.mjs`.
 */
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { converterMarkdown } from '../../src/lib/importacao/markdown.ts';
import {
  arquivoEditavelDeFonte,
  arquivoTemporarioDeFonte,
  caminhoOrigemSeguro,
  detectarSlideModificado,
} from '../../src/lib/importacao/vinculoFonte.ts';

test('converterMarkdown suporta diretivas :::indicador, :::caixa, :::timeline e :::colunas', () => {
  const md = [
    '# Aula Ao Vivo',
    '',
    ':::indicador',
    'valor: 98,5',
    'unidade: %',
    'legenda: Aproveitamento da turma',
    ':::',
    '',
    ':::alerta Atenção na prova',
    'Não esqueça as unidades no SI.',
    ':::',
    '',
    '---',
    '',
    '## Evolução histórica',
    '',
    ':::timeline Física Clássica',
    '- 1687 | Principia | Leis de Newton',
    '- 1865 | Maxwell | Eletromagnetismo',
    ':::',
    '',
    '---',
    '',
    '## Comparação em duas colunas',
    '',
    ':::colunas',
    'Texto da coluna esquerda.',
    '',
    '$$E = mc^2$$',
    ':::',
  ].join('\n');

  const res = converterMarkdown(md, { filename: 'aula.md' });
  assert.equal(res.diagnosticos.filter((d) => d.nivel === 'erro').length, 0);
  assert.equal(res.deck.slides.length, 3);

  const s1 = res.deck.slides[0];
  assert.equal(s1.origem?.arquivo, 'aula.md');
  assert.equal(s1.origem?.linha, 1);
  assert.ok(s1.blocks.some((b) => b.type === 'indicador' && b.data.valor === '98,5' && b.data.unidade === '%'));
  assert.ok(
    s1.blocks.some((b) => b.type === 'caixa' && b.data.estilo === 'alerta' && b.data.titulo === 'Atenção na prova'),
  );

  const s2 = res.deck.slides[1];
  const tl = s2.blocks.find((b) => b.type === 'timeline');
  assert.ok(tl && tl.type === 'timeline');
  assert.equal(tl.data.eventos.length, 2);
  assert.equal(tl.data.eventos[0]?.quando, '1687');

  const s3 = res.deck.slides[2];
  assert.equal(s3.layout, 'columns');
  assert.deepEqual(s3.grid.colunas, [1, 1]);
});

test('converterMarkdown é resiliente a diretivas abertas durante digitação e registra linha do aviso', () => {
  const mdIncompleto = ['# Slide 1', '', ':::caixa Nota em digitação', 'Texto ainda sem fechar a diretiva'].join('\n');

  const res = converterMarkdown(mdIncompleto, { filename: 'rascunho.md' });
  assert.equal(res.deck.slides.length, 1);
  const aviso = res.diagnosticos.find((d) => d.mensagem.includes('sem fechamento'));
  assert.ok(aviso);
  assert.equal(aviso.linha, 3);
});

test('detectarSlideModificado identifica qual slide mudou entre compilações', () => {
  const v1 = converterMarkdown('# Slide 1\n\nTexto A\n\n---\n\n## Slide 2\n\nTexto B').deck;
  const v2 = converterMarkdown('# Slide 1\n\nTexto A\n\n---\n\n## Slide 2\n\nTexto B editado').deck;
  const v3 = converterMarkdown(
    '# Slide 1\n\nTexto A\n\n---\n\n## Slide 2\n\nTexto B editado\n\n---\n\n## Slide 3\n\nNovo',
  ).deck;

  assert.equal(detectarSlideModificado(v1, v1), null);
  assert.equal(detectarSlideModificado(v1, v2), 1);
  assert.equal(detectarSlideModificado(v2, v3), 2);
});

test('caminhoOrigemSeguro e filtros de temporários bloqueiam escapes e arquivos auxiliares LaTeX', () => {
  assert.equal(caminhoOrigemSeguro('main.tex'), 'main.tex');
  assert.equal(caminhoOrigemSeguro('./capitulos/intro.tex'), 'capitulos/intro.tex');
  assert.equal(caminhoOrigemSeguro('../deck.ndjson'), null);
  assert.equal(caminhoOrigemSeguro('/etc/passwd'), null);
  assert.equal(caminhoOrigemSeguro('a/../../b.tex'), null);

  assert.equal(arquivoTemporarioDeFonte('main.aux'), true);
  assert.equal(arquivoTemporarioDeFonte('main.synctex.gz'), true);
  assert.equal(arquivoTemporarioDeFonte('.#main.tex'), true);
  assert.equal(arquivoTemporarioDeFonte('main.tex'), false);
  assert.equal(arquivoEditavelDeFonte('aula.md'), true);
  assert.equal(arquivoEditavelDeFonte('refs.bib'), true);
  assert.equal(arquivoEditavelDeFonte('foto.png'), false);
});

test('diretivas ricas bilíngues (PT e EN): comparacao, dinamico, dispositivo, vazado e objeto3d', () => {
  const mdPt = `
## Comparação PT

:::comparacao
inicial: imagens/antes.png
revelada: imagens/depois.png
nome-inicial: Antes
nome-revelada: Depois
direcao: horizontal
posicao: 65
modo: automatico
duracao: 8
:::

---

## Dinâmico + Dispositivo PT

:::dinamico
titulo: Ondas Eletromagnéticas
subtitulo: Propagação no vácuo
estilo: aurora
paleta: oceano
alinhamento: centro
velocidade: 1.5
:::

:::dispositivo
aparelho: notebook
orientacao: paisagem
cor: preto
imagem: imagens/tela.png
fundo: escuro
tamanho: 120
:::

---

## Vazado + 3D PT

:::vazado
texto: FÍSICA
fundo: gradiente
gradiente-inicio: #1d4ed8
gradiente-fim: #0f172a
angulo: 90
alinhamento: centro
tamanho: 16
maiusculas: sim
:::

:::objeto3d
arquivo: modelos/atomo.glb
nome: Átomo de Bohr
escala: 1.2
luz: contraste
fundo: tema
rotacao: automatica
eixo: y
velocidade: 25
:::
`.trim();

  const resPt = converterMarkdown(mdPt, { filename: 'pt.md', idioma: 'pt-BR' });
  assert.equal(resPt.diagnosticos.length, 0);
  assert.equal(resPt.deck.slides.length, 3);
  const cmpPt = resPt.deck.slides[0].blocks.find((b) => b.type === 'comparacao');
  assert.ok(cmpPt);
  assert.equal(cmpPt.data.inicial.nome, 'Antes');
  assert.equal(cmpPt.data.revelacao.direcao, 'horizontal');
  assert.equal(cmpPt.data.revelacao.posicaoInicial, 65);
  assert.equal(cmpPt.data.revelacao.modo, 'automatico');

  const dinPt = resPt.deck.slides[1].blocks.find((b) => b.type === 'dinamico');
  const dispPt = resPt.deck.slides[1].blocks.find((b) => b.type === 'dispositivo');
  assert.ok(dinPt && dispPt);
  assert.equal(dinPt.data.paleta, 'oceano');
  assert.equal(dinPt.data.alinhamento, 'centro');
  assert.equal(dispPt.data.aparelho, 'notebook');
  assert.equal(dispPt.data.cor, 'preto');
  assert.equal(dispPt.data.fundo, 'escuro');

  const vazPt = resPt.deck.slides[2].blocks.find((b) => b.type === 'vazado');
  const objPt = resPt.deck.slides[2].blocks.find((b) => b.type === 'objeto3d');
  assert.ok(vazPt && objPt);
  assert.equal(vazPt.data.texto, 'FÍSICA');
  assert.equal(vazPt.data.fundo.tipo, 'gradiente');
  assert.equal(vazPt.data.visual.maiusculas, true);
  assert.equal(objPt.data.modelo.nome, 'Átomo de Bohr');
  assert.equal(objPt.data.rotacao.modo, 'automatica');

  const mdEn = `
## Comparison EN

:::comparison
before: imagens/before.png
after: imagens/after.png
before-label: Original
after-label: Processed
direction: vertical
position: 40
mode: manual
:::

---

## Dynamic + Device EN

:::dynamic
title: Harmonic Waves
subtitle: Energy conservation
style: mesh
palette: sunset
alignment: center
speed: 2
animation: true
:::

:::device
device: phone
orientation: portrait
color: gold
screen: imagens/app.png
background: transparent
size: 95
:::

---

## Cutout + 3D EN

:::cutout
text: PHYSICS
background: color
color: #0ea5a4
align: left
size: 14
uppercase: true
:::

:::object3d
file: modelos/pendulum.glb
name: Simple Pendulum
light: soft
background: transparent
rotation: auto
axis: z
speed: 30
:::
`.trim();

  const resEn = converterMarkdown(mdEn, { filename: 'en.md', idioma: 'en-US' });
  assert.equal(resEn.diagnosticos.length, 0);
  assert.equal(resEn.deck.slides.length, 3);
  const cmpEn = resEn.deck.slides[0].blocks.find((b) => b.type === 'comparacao');
  assert.ok(cmpEn);
  assert.equal(cmpEn.data.inicial.nome, 'Original');
  assert.equal(cmpEn.data.revelada.nome, 'Processed');
  assert.equal(cmpEn.data.revelacao.posicaoInicial, 40);

  const dinEn = resEn.deck.slides[1].blocks.find((b) => b.type === 'dinamico');
  const dispEn = resEn.deck.slides[1].blocks.find((b) => b.type === 'dispositivo');
  assert.ok(dinEn && dispEn);
  assert.equal(dinEn.data.estilo, 'malha');
  assert.equal(dinEn.data.paleta, 'entardecer');
  assert.equal(dispEn.data.aparelho, 'celular');
  assert.equal(dispEn.data.cor, 'dourado');

  const vazEn = resEn.deck.slides[2].blocks.find((b) => b.type === 'vazado');
  const objEn = resEn.deck.slides[2].blocks.find((b) => b.type === 'objeto3d');
  assert.ok(vazEn && objEn);
  assert.equal(vazEn.data.texto, 'PHYSICS');
  assert.equal(vazEn.data.visual.alinhamento, 'esquerda');
  assert.equal(objEn.data.modelo.nome, 'Simple Pendulum');
  assert.equal(objEn.data.luz.predefinicao, 'suave');
  assert.equal(objEn.data.rotacao.eixo, 'z');
});

test(':::indicador formata comandos LaTeX sem $ e adiciona espaço antes de unidades alfabéticas', () => {
  const md = `
:::indicador
valor: 2\\pi
unidade: rad
legenda: Fase em um período $T$
:::

:::metric
value: 98
unit: %
label: Eficiência
:::
`.trim();
  const res = converterMarkdown(md, { filename: 'metric.md' });
  const inds = res.deck.slides[0].blocks.filter((b) => b.type === 'indicador');
  assert.equal(inds.length, 2);
  assert.equal(inds[0].data.valor, '$2\\pi$');
  assert.equal(inds[0].data.unidade, ' rad');
  assert.equal(inds[1].data.valor, '98');
  assert.equal(inds[1].data.unidade, '%');
});
