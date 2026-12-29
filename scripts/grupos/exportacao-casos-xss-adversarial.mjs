// Caso do grupo exportacao (veio de scripts/xss-adversarial-browser.test.mjs).
// MEMÓRIA: não remover este import. Execute via
// `npm test -- scripts/xss-adversarial-browser.test.mjs`.
// systemd-run limita Node + Vite + Chrome a 4 GiB, sem swap:
// ver docs/TESTES-E-MEMORIA.md e scripts/AGENTS.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, realpath, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { abrir } from '../../src/lib/deck/ndjson.ts';
import { aguardarCondicao } from '../lib/aguardar.mjs';
import { subirEditor, abrirNavegador, raizDaSessao } from '../lib/sessao-de-teste.mjs';

// `aguardarAssentar` nunca veria zero animações no editor: a entrada da estrutura
// (`fill: both`) e os esqueletos das miniaturas ficam em document.getAnimations().
// Esperamos só a caixa do alvo ficar parada por alguns quadros.
async function aguardarLayout(page, seletor, timeout = 8000) {
  // Zera a medição anterior: chamadas seguidas com o mesmo seletor precisam
  // esperar quadros novos, não reaproveitar a estabilidade da chamada passada.
  await page.evaluate(() => {
    window.__assentarLayout = null;
  });
  await page.waitForFunction(
    (sel) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      const r = el.getBoundingClientRect();
      const atual = `${r.x}|${r.y}|${r.width}|${r.height}|${el.scrollHeight}|${el.scrollWidth}|${el.scrollTop}`;
      const estado = (window.__assentarLayout ??= { sel, anterior: null, estaveis: 0 });
      if (estado.sel !== sel) Object.assign(estado, { sel, anterior: null, estaveis: 0 });
      estado.estaveis = atual === estado.anterior ? estado.estaveis + 1 : 0;
      estado.anterior = atual;
      return estado.estaveis >= 3;
    },
    seletor,
    { polling: 'raf', timeout },
  );
}

async function aguardarFragmentos(page, timeout = 8000) {
  await aguardarCondicao(
    page,
    () =>
      [...document.querySelectorAll('#presentation-dialog [data-fragment]')].every((el) => {
        const opacidade = Number(getComputedStyle(el).opacity);
        return opacidade === 0 || opacidade === 1;
      }),
    undefined,
    { timeout, mensagem: 'as transições dos fragmentos não terminaram' },
  );
}

// Verificação de ausência: o HTML já sanitizado é inserido e a pausa é a janela em
// que um `onerror`/`onload` sobrevivente teria disparado. Não há estado a esperar.
const ESPERA_HANDLER_HOSTIL_MS = 80;

const EXEC = 'window.__xss=(window.__xss||0)+1';

const P = {
  img: `<img src=x onerror="${EXEC}">`,
  svg: `<svg onload="${EXEC}"></svg>`,
  script: `<script>${EXEC}</script>`,
  iframe: `<iframe srcdoc="<script>parent.__xss=(parent.__xss||0)+1</script>"></iframe>`,
  jsLink: `<a href="javascript:${EXEC}">clique</a>`,
  dataLink: `<a href="data:text/html,<script>${EXEC}</script>">clique</a>`,
  noscript: `<noscript><p title="</noscript><img src=x onerror='${EXEC}'>">quebrado</p></noscript>`,
  style: `<style>@import url("javascript:${EXEC}");</style>`,
  mXss: `<math><mtext><table><mglyph><style><!--</style><img title="--><img src=x onerror='${EXEC}'>">`,
};

const TEXTO = [P.img, P.svg, P.script, P.iframe, P.jsLink, P.dataLink, P.noscript, P.style, P.mXss].join(' ');
const CURTO = [P.img, P.jsLink].join(' ');
const MINI = P.img;
const LATEX = {
  hrefjs: `\\href{javascript:${EXEC}}{clique}`,
  hrefdata: `\\href{data:text/html,<script>${EXEC}</script>}{clique}`,
  hrefok: '\\href{https://example.com}{link lícito}',
  htmldata: `\\htmlData{href=javascript:${EXEC}}{clique}`,
  htmlstyle: `\\htmlStyle{background:url(javascript:${EXEC})}{x}`,
  htmlclass: `\\htmlClass{x" onmouseover="${EXEC}}{x}`,
  htmlid: `\\htmlId{x" onmouseover="${EXEC}}{x}`,
  includegraphics: `\\includegraphics{javascript:${EXEC}}`,
  url: `\\url{javascript:${EXEC}}`,
  texto: `\\text{${P.img}}`,
};

let contador = 0;
function bloco(i, T, d) {
  return { i, T, d };
}
function slide(blocks, d = {}) {
  contador += 1;
  const id = `s${String(contador).padStart(7, '0')}`;
  return {
    i: id,
    T: 'slide',
    d: {
      categoria: `VETOR ${contador} ${MINI}`,
      rodape: `rodapé ${MINI}`,
      notes: `notas ${P.script}`,
      ...d,
    },
    g: {
      base: 'coluna',
      colunas: [1],
      linhas: blocks.map(() => 1),
      areas: blocks.map((b) => [b.i]),
      rolagem: true,
    },
  };
}
function deckDeTexto() {
  const blocks = [
    bloco('titulo', 'titulo', { titulo: TEXTO, subtitulo: TEXTO }),
    bloco('texto', 'texto', { texto: TEXTO }),
    bloco('lista', 'lista', { titulo: TEXTO, itens: [TEXTO, `<b>${TEXTO}</b>`], ordenada: false }),
    bloco('caixa', 'caixa', { titulo: TEXTO, texto: TEXTO, estilo: 'exemplo' }),
    bloco('citacao', 'citacao', { texto: TEXTO, fonte: TEXTO }),
    bloco('tabela', 'tabela', { cabecalhos: [TEXTO, TEXTO], linhas: [[TEXTO, `<i>${TEXTO}</i>`]] }),
    bloco('codigo', 'codigo', {
      codigo: `<img src=x onerror="${EXEC}">\n${P.script}`,
      linguagem: 'html',
      titulo: CURTO,
    }),
    bloco('atividade', 'atividade', {
      modalidade: 'quiz',
      titulo: CURTO,
      pergunta: TEXTO,
      opcoes: [CURTO, `<b>${CURTO}</b>`],
      indiceCorreto: 0,
    }),
    bloco('timeline', 'timeline', { eventos: [{ quando: CURTO, titulo: CURTO, texto: TEXTO }] }),
    bloco('comparacao', 'comparacao', {
      inicial: {
        imagem: '',
        nome: MINI,
        descricao: TEXTO,
        credito: CURTO,
        transformacao: { encaixe: 'conter', ampliacao: 1, deslocamento: { x: 0, y: 0 } },
      },
      revelada: {
        imagem: '',
        nome: MINI,
        descricao: TEXTO,
        credito: CURTO,
        transformacao: { encaixe: 'conter', ampliacao: 1, deslocamento: { x: 0, y: 0 } },
      },
      anotacoes: [{ id: 'a1', camada: 'inicial', texto: CURTO, ponto: { x: 0.5, y: 0.5 }, caixa: { x: 0.5, y: 0.5 } }],
      revelacao: { direcao: 'vertical', posicaoInicial: 50, modo: 'manual', duracao: 5 },
    }),
    bloco('dispositivo', 'dispositivo', {
      aparelho: 'celular',
      telas: { principal: { imagem: '', alt: TEXTO, ajuste: 'preencher' } },
    }),
    bloco('vazado', 'vazado', { texto: MINI, fundo: { tipo: 'cor', cor: '#285e71' } }),
    bloco('figura', 'figura', {
      tipo: 'imagem',
      imagem: '',
      alt: CURTO,
      legenda: TEXTO,
      fonte: CURTO,
      estiloLegenda: 'academica',
    }),
  ];
  return [slide(blocks, { categoria: `CAPA ${CURTO}`, rodape: `RODAPE ${CURTO}`, notes: `NOTAS ${TEXTO}` }), ...blocks];
}
function deckDeLatex() {
  const blocks = Object.entries(LATEX).map(([nome, latex]) =>
    bloco(`eq-${nome}`, 'equacao', { latex, legenda: TEXTO }),
  );
  return [slide(blocks), ...blocks];
}
function deckDeVazado() {
  const blocks = [
    bloco('vaz-href', 'vazado', { texto: `$${LATEX.hrefjs}$`, fundo: { tipo: 'cor', cor: '#285e71' } }),
    bloco('vaz-data', 'vazado', { texto: `$${LATEX.hrefdata}$`, fundo: { tipo: 'cor', cor: '#285e71' } }),
    bloco('vaz-data2', 'vazado', { texto: `$${LATEX.htmldata}$`, fundo: { tipo: 'cor', cor: '#285e71' } }),
    bloco('vaz-style', 'vazado', { texto: `$${LATEX.htmlstyle}$`, fundo: { tipo: 'cor', cor: '#285e71' } }),
    bloco('vaz-img', 'vazado', { texto: `$${LATEX.includegraphics}$`, fundo: { tipo: 'cor', cor: '#285e71' } }),
    bloco('vaz-ok', 'vazado', { texto: `$${LATEX.hrefok}$`, fundo: { tipo: 'cor', cor: '#285e71' } }),
    bloco('vaz-plain', 'vazado', { texto: MINI, fundo: { tipo: 'cor', cor: '#285e71' } }),
  ];
  return [slide(blocks), ...blocks];
}
function deckDeTikz() {
  const tikz = `\\begin{tikzpicture}
  \\node[draw] (a) at (0,0) {\\href{javascript:${EXEC}}{clique}};
  \\node[draw] (b) at (0,-1.5) {\\href{https://example.com}{link}};
  \\node[draw] (c) at (0,-3) {\\includegraphics[width=1cm]{javascript:${EXEC}}};
  \\special{dvisvgm:raw <image href="x" onerror="window.__xss=1"/>}
\\end{tikzpicture}`;
  const figura = {
    versao: 1,
    unidade: 'cm',
    dimensao: 2,
    camera: { posicao: [0, 0, 10], alvo: [0, 0, 0], cima: [0, 1, 0] },
    elementos: [
      { id: 'txt1', tipo: 'texto', papel: 'tinta', pos: [0, 0, 0], tex: LATEX.hrefjs, escala: 1 },
      { id: 'txt2', tipo: 'texto', papel: 'tinta', pos: [0, -1, 0], tex: CURTO, escala: 1 },
      { id: 'txt3', tipo: 'texto', papel: 'tinta', pos: [0, -2, 0], tex: LATEX.htmldata, escala: 1 },
      { id: 'ponto', tipo: 'ponto', papel: 'vermelho', pos: [1, 1, 0], tamanho: 5 },
      {
        id: 'traco',
        tipo: 'traco',
        papel: 'azul',
        trechos: [
          {
            pontos: [
              [-1, -1, 0],
              [1, 1, 0],
            ],
            fechado: false,
          },
        ],
        traco: true,
        peso: 1,
        tracejado: 'solido',
        setaInicio: false,
        setaFim: false,
        preenchimento: null,
        opacidade: 1,
      },
    ],
  };
  const blocks = [
    bloco('tikz-ok', 'figura', {
      tipo: 'imagem',
      imagem: '',
      alt: 'TikZ válido',
      legenda: CURTO,
      tikz: `\\begin{tikzpicture}\n  \\draw (0,0) -- (1,1);\n  \\node[draw] at (0,-1) {TikZ ok};\n\\end{tikzpicture}`,
      tikzMotor: 'tex',
      tikzBibliotecas: [],
    }),
    bloco('tikz-tex', 'figura', {
      tipo: 'imagem',
      imagem: '',
      alt: 'TikZ TeX',
      legenda: CURTO,
      tikz,
      tikzMotor: 'tex',
      tikzBibliotecas: [],
    }),
    bloco('tikz-proprio', 'figura', {
      tipo: 'imagem',
      imagem: '',
      alt: 'TikZ próprio',
      legenda: CURTO,
      figuraModelo: figura,
      tikzMotor: 'proprio',
    }),
  ];
  return [slide(blocks), ...blocks];
}
function arquivoDeck(linhas) {
  return (
    [
      JSON.stringify({
        f: 'nuwell/deck/1',
        v: 3,
        t: `Deck ${CURTO}`,
        m: { autor: CURTO, instituicao: CURTO, data: CURTO, assunto: TEXTO, idioma: 'pt-BR' },
        sw: 1280,
        sh: 720,
      }),
      ...linhas.map((linha) => JSON.stringify(linha)),
    ].join('\n') + '\n'
  );
}

function htmlDeImportacao() {
  const md = `# Título ${P.img}\n\nParágrafo ${P.script} ${P.svg}\n\n---\n\n## Segundo\n\n$\\href{javascript:${EXEC}}{x}$\n\n[link](javascript:${EXEC})\n\n:::quiz\nPergunta ${P.img}\n\n- [x] ${P.script}\n- [ ] outra\n:::\n`;
  const ipynb = {
    cells: [
      { cell_type: 'markdown', metadata: {}, source: [`# Notebook ${P.img}\n`, `<script>${EXEC}</script>\n`] },
      {
        cell_type: 'code',
        metadata: {},
        execution_count: null,
        outputs: [],
        source: [`<img src=x onerror="${EXEC}">`],
      },
    ],
    metadata: { kernelspec: { name: 'python3', display_name: 'Python 3' } },
    nbformat: 4,
    nbformat_minor: 5,
  };
  const reveal = `<section><h1>Reveal ${P.img}</h1><p>${P.script} ${P.svg}</p><ul><li>${P.iframe}</li></ul></section><section><h2>Dois</h2><p>${P.dataLink}</p></section>`;
  return { md, ipynb: JSON.stringify(ipynb), reveal };
}

async function novoProjeto(root, nome, texto) {
  const pasta = join(root, 'projetos', nome);
  await mkdir(pasta, { recursive: true });
  await writeFile(join(pasta, 'deck.ndjson'), texto);
}

async function superficiePerigosa(page, escopo) {
  return page.evaluate((seletor) => {
    const raiz = document.querySelector(seletor);
    if (!raiz) return null;
    const eventos = [];
    const scripts = [];
    const embutidos = [];
    const hrefs = [];
    const estilos = [];
    for (const el of [raiz, ...raiz.querySelectorAll('*')]) {
      for (const attr of el.attributes) {
        if (/^on/i.test(attr.name)) eventos.push(`${el.tagName.toLowerCase()}[${attr.name}]`);
      }
      const tag = el.tagName.toLowerCase();
      if (tag === 'script' || tag === 'style') scripts.push(tag);
      if (tag === 'iframe' || tag === 'object' || tag === 'embed') embutidos.push(tag);
      const href = el.getAttribute('href') || el.getAttribute('xlink:href') || '';
      if (href && /^\s*(?:javascript|data|vbscript):/i.test(href)) hrefs.push(`${tag}[href=${href.slice(0, 80)}]`);
      if (el.hasAttribute('srcdoc')) embutidos.push(`${tag}[srcdoc]`);
      const style = el.getAttribute('style') || '';
      if (/javascript:|vbscript:|expression\s*\(|@import/i.test(style)) estilos.push(`${tag}[style]`);
    }
    return { eventos, scripts, embutidos, hrefs, estilos };
  }, escopo);
}

async function verificar(page, onde) {
  assert.equal(await page.evaluate(() => window.__xss), undefined, `XSS executou em ${onde}`);
  for (const seletor of ['#main-preview', '#filmstrip-items', '#presentation-dialog']) {
    const r = await superficiePerigosa(page, seletor);
    if (!r) continue;
    assert.deepEqual(r.eventos, [], `atributo on* em ${onde} (${seletor})`);
    assert.deepEqual(r.scripts, [], `script/style inline em ${onde} (${seletor})`);
    assert.deepEqual(r.embutidos, [], `iframe/object/embed em ${onde} (${seletor})`);
    assert.deepEqual(r.hrefs, [], `href executável em ${onde} (${seletor})`);
    assert.deepEqual(r.estilos, [], `CSS executável em ${onde} (${seletor})`);
  }
}

async function inserirEscanear(page, html, onde) {
  await page.evaluate((conteudo) => {
    document.querySelector('#probe-xss')?.remove();
    const alvo = document.createElement('div');
    alvo.id = 'probe-xss';
    alvo.hidden = true;
    alvo.innerHTML = conteudo;
    document.body.append(alvo);
  }, html);
  await page.waitForTimeout(ESPERA_HANDLER_HOSTIL_MS);
  assert.equal(await page.evaluate(() => window.__xss), undefined, `XSS executou em ${onde}`);
  const r = await superficiePerigosa(page, '#probe-xss');
  assert.ok(r, `probe ausente em ${onde}`);
  assert.deepEqual(r.eventos, [], `atributo on* em ${onde}`);
  assert.deepEqual(r.scripts, [], `script/style inline em ${onde}`);
  assert.deepEqual(r.embutidos, [], `iframe/object/embed em ${onde}`);
  assert.deepEqual(r.hrefs, [], `href executável em ${onde}`);
  assert.deepEqual(r.estilos, [], `CSS executável em ${onde}`);
  await page.evaluate(() => document.querySelector('#probe-xss')?.remove());
}

async function verificarComponentes(page) {
  const componentes = await page.evaluate(
    async ({ EXEC, P, LATEX }) => {
      const svg = await import('/src/lib/tikz/compiler.ts');
      const enunciado = await import('/src/lib/blocos/atividade/aluno/sanitizarEnunciado.ts');
      const controles = await import('/src/lib/block-studio/controlesHtml.ts');
      const rotulos = await import('/src/lib/tikz/proprio/rotulos.ts');
      const mathJax = await import('/src/lib/math/mathJaxSvg.ts');
      const mathLive = await import('/src/lib/math/mathLive.ts');
      const svgHostil = `<svg xmlns="http://www.w3.org/2000/svg" onload="${EXEC}">
      <script>${EXEC}</script>
      <a href="javascript:${EXEC}"><text>js</text></a>
      <a href="data:text/html,%3Cscript%3E${encodeURIComponent(EXEC)}%3C/script%3E"><text>data</text></a>
      <a href="https://example.com"><text>ok</text></a>
      <image href="x" onerror="${EXEC}"/>
      <image href="data:text/html,%3Cscript%3E${encodeURIComponent(EXEC)}%3C/script%3E"/>
      <use href="javascript:${EXEC}"/>
      <foreignObject><body xmlns="http://www.w3.org/1999/xhtml"><img src="x" onerror="${EXEC}"/></body></foreignObject>
      <style>@import "javascript:${EXEC}";</style>
      <animate attributeName="href" values="javascript:${EXEC}"/>
      <set attributeName="href" to="javascript:${EXEC}"/>
      <rect style="background:url(javascript:${EXEC})" width="10" height="10"/>
    </svg>`;
      const svgLimpo = svg.sanitizarSvgTikz(svgHostil);
      const enunciadoLimpo = enunciado.sanitizarEnunciadoHtml(
        `<p>texto lícito</p><img src="x" onerror="${EXEC}"><a href="javascript:${EXEC}">link</a><svg onload="${EXEC}"></svg><script>${EXEC}</script><iframe srcdoc="<script>${EXEC}</script>"></iframe>`,
      );
      const latexLimpo = enunciado.sanitizarLatexEnunciado(
        `\\href{javascript:${EXEC}}{x}\\htmlData{href=javascript:${EXEC}}{y}\\includegraphics{javascript:${EXEC}}\\htmlStyle{background:url(javascript:${EXEC})}{z}`,
      );
      const controlesHtml =
        controles.campoTexto(`r<img src=x onerror="${EXEC}">`, 'chave', P.img) +
        controles.campoAreaTexto('rotulo', 'chave', P.img) +
        controles.nota(P.img);
      const rotuloHtml = await rotulos.renderizarRotulo(`\\href{javascript:${EXEC}}{x} ${P.img}`);
      const mathJaxJs = await mathJax.converterLaTeXParaSvg(LATEX.hrefjs);
      const mathJaxOk = await mathJax.converterLaTeXParaSvg(LATEX.hrefok);
      const mathLiveMod = await mathLive.carregarMathLive();
      const mathLiveJs = mathLive.converterFormula(mathLiveMod, LATEX.hrefjs, true);
      const mathLiveOk = mathLive.converterFormula(mathLiveMod, LATEX.hrefok, true);
      const sanitizadoJs = mathLive.sanitizarComandosPerigosos(LATEX.hrefjs);
      const sanitizadoOk = mathLive.sanitizarComandosPerigosos(LATEX.hrefok);
      return {
        svgLimpo,
        enunciadoLimpo,
        latexLimpo,
        controlesHtml,
        rotuloHtml,
        mathJaxJs: mathJaxJs.innerSvg,
        mathJaxOk: mathJaxOk.innerSvg,
        mathLiveJs: mathLiveJs.markup,
        mathLiveOk: mathLiveOk.markup,
        sanitizadoJs,
        sanitizadoOk,
      };
    },
    { EXEC, P, LATEX },
  );

  await inserirEscanear(page, componentes.svgLimpo, 'sanitizarSvgTikz');
  assert.match(componentes.svgLimpo, /href="https:\/\/example\.com"/, 'link https do TikZ some');
  assert.doesNotMatch(
    componentes.svgLimpo,
    /javascript:|data:text\/html|<script|<style|<animate|<set|<foreignObject|onerror/i,
    'SVG do TikZ ainda tem superfície ativa',
  );

  await inserirEscanear(page, componentes.enunciadoLimpo, 'sanitizarEnunciadoHtml');
  assert.match(componentes.enunciadoLimpo, /texto lícito/, 'texto lícito do enunciado some');
  assert.doesNotMatch(
    componentes.enunciadoLimpo,
    /javascript:|onerror|<script|<iframe|<svg/i,
    'enunciado ainda tem superfície ativa',
  );

  await inserirEscanear(page, componentes.controlesHtml, 'controlesHtml');
  assert.doesNotMatch(componentes.controlesHtml, /<img\b/i, 'controle do estúdio não escapou a tag');
  assert.match(componentes.controlesHtml, /&lt;img/, 'controle do estúdio não escapou o texto');

  await inserirEscanear(page, componentes.rotuloHtml, 'renderizarRotulo');
  assert.doesNotMatch(
    componentes.rotuloHtml,
    /<a\b|<img\b|<script\b/i,
    'rótulo do TikZ próprio ainda tem superfície ativa',
  );
  assert.match(componentes.rotuloHtml, /&lt;img/, 'rótulo do TikZ próprio não escapou o texto');

  assert.doesNotMatch(
    componentes.latexLimpo,
    /\\href|\\htmlData|\\htmlStyle|\\includegraphics|javascript:/i,
    'sanitizarLatexEnunciado deixou comando ativo',
  );
  assert.doesNotMatch(componentes.mathJaxJs, /javascript:|onerror|<script/i, 'MathJax do Vazado deixou JavaScript');
  assert.match(componentes.mathJaxOk, /href="https:\/\/example\.com"/, 'MathJax do Vazado perdeu link https');
  assert.doesNotMatch(componentes.mathLiveJs, /javascript:/i, 'MathLive deixou JavaScript');
  assert.match(componentes.mathLiveOk, /https:\/\/example\.com/, 'MathLive perdeu link https');
  assert.doesNotMatch(
    componentes.sanitizadoJs,
    /\\href|\\htmlData|\\htmlStyle|\\includegraphics|javascript:/i,
    'sanitizarComandosPerigosos deixou comando ativo',
  );
  assert.match(
    componentes.sanitizadoOk,
    /\\href\{https:\/\/example\.com\}/,
    'sanitizarComandosPerigosos perdeu link https',
  );
}

async function percorrerEditor(page) {
  await page.locator('#main-preview').waitFor();
  await page.locator('#filmstrip-items .mesa-item-wrap').first().waitFor({ state: 'attached' });
  const total = await page.locator('#filmstrip-items .mesa-item-wrap').count();
  assert.ok(total >= 1, 'o deck adversarial deveria ter slides');
  for (let i = 0; i < total; i += 1) {
    await page.locator('#filmstrip-items .mesa-thumb-button').nth(i).dispatchEvent('click');
    await page.waitForFunction((indice) => {
      const botao = document.querySelectorAll('#filmstrip-items .mesa-thumb-button')[indice];
      return botao?.getAttribute('aria-current') === 'page';
    }, i);
    await aguardarLayout(page, '#main-preview .deck-slide');
    await verificar(page, `editor, slide ${i + 1}`);
  }
  return total;
}

async function percorrerApresentacao(page, total) {
  await page.locator('#present-trigger').click();
  await page.locator('#presentation-dialog[open]').waitFor({ state: 'visible' });
  await aguardarLayout(page, '#presentation-dialog .deck-slide');
  await aguardarFragmentos(page);
  for (let i = 0; i < total * 4; i += 1) {
    await verificar(page, `apresentação, passo ${i + 1}`);
    await page.keyboard.press('ArrowRight');
    await aguardarLayout(page, '#presentation-dialog .deck-slide');
    await aguardarFragmentos(page);
  }
  await page.keyboard.press('Escape');
  await page.locator('#presentation-dialog').waitFor({ state: 'hidden' });
}

test('deck, importação e componentes não executam JavaScript de terceiro', { timeout: 280000 }, async () => {
  const root = await raizDaSessao();
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server;
  let browser;
  try {
    const textoDemo = arquivoDeck([...deckDeTexto(), ...deckDeLatex(), ...deckDeVazado(), ...deckDeTikz()]);
    assert.equal(abrir(textoDemo).ok, true, abrir(textoDemo).erro);
    await novoProjeto(root, 'demo', textoDemo);
    const nodeModules = await realpath(join(process.cwd(), 'node_modules'));
    server = await subirEditor({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1', fs: { allow: [root, process.cwd(), nodeModules] } },
    });
    await server.listen();
    browser = await abrirNavegador({
      headless: true,
      executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    });
    const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const dialogs = [];
    const popups = [];
    page.on('dialog', (dialog) => {
      dialogs.push(dialog.type());
      void dialog.dismiss().catch(() => {});
    });
    context.on('page', (popup) => {
      popups.push(popup.url());
    });
    const erros = [];
    page.on('pageerror', (error) => erros.push(error.message));

    const base = `http://127.0.0.1:${server.httpServer.address().port}`;
    await page.goto(`${base}/?projeto=demo`, { waitUntil: 'networkidle' });
    await page.locator('#filmstrip-items .mesa-item-wrap').first().waitFor({ state: 'attached' });
    await page.waitForFunction(() => document.querySelectorAll('#filmstrip-items .mesa-item-wrap').length === 4, null, {
      timeout: 15000,
    });
    assert.match(
      await page.evaluate(async () => (await import('/src/lib/state/editor.svelte.ts')).editor.title),
      /^Deck /,
      'o deck adversarial não abriu (fallback para o exemplo)',
    );
    const totalEditor = await percorrerEditor(page);
    await verificarComponentes(page);

    // Importação no navegador (clienteNavegador.ts): gera decks a partir de
    // Markdown, Jupyter e Reveal com HTML/LaTeX hostis e abre o resultado.
    const importados = await page.evaluate(async (entradas) => {
      const { importarNoNavegador } = await import('/src/lib/importacao/clienteNavegador.ts');
      const saida = {};
      for (const [nome, conteudo] of Object.entries(entradas)) {
        const bytes = new TextEncoder().encode(conteudo);
        const principal =
          nome === 'ipynb' ? 'adversario.ipynb' : nome === 'reveal' ? 'adversario.reveal.html' : 'adversario.md';
        const resultado = await importarNoNavegador({
          arquivos: [{ nome: principal, bytes }],
          projetoId: `xss-${nome}`,
        });
        saida[nome] = resultado.texto;
      }
      return saida;
    }, htmlDeImportacao());
    for (const [nome, texto] of Object.entries(importados)) {
      await novoProjeto(root, `importado-${nome}`, texto);
      await page.goto(`${base}/?projeto=importado-${nome}`, { waitUntil: 'networkidle' });
      const total = await percorrerEditor(page);
      await percorrerApresentacao(page, total);
    }

    await page.goto(`${base}/?projeto=demo`, { waitUntil: 'networkidle' });
    await percorrerEditor(page);
    await percorrerApresentacao(page, totalEditor);
    await page.locator('#filmstrip-items .mesa-thumb-button').nth(3).dispatchEvent('click');
    await page
      .locator('.tikz-svg-2d, .tikz-tex-svg svg, .tikz-figure__error')
      .first()
      .waitFor({ timeout: 30000 })
      .catch(() => {});
    await page.waitForFunction(() => document.querySelectorAll('.tikz-svg-2d').length > 0, null, {
      timeout: 30000,
    });
    const tikz = await page.evaluate(() => ({
      proprio: document.querySelectorAll('.tikz-svg-2d').length,
    }));
    assert.ok(tikz.proprio > 0, 'TikZ do motor próprio deixou de renderizar');

    await page.locator('#filmstrip-items .mesa-thumb-button').nth(1).dispatchEvent('click');
    await page.waitForFunction(
      () =>
        document.querySelectorAll('.latex-math').length > 0 &&
        document.querySelectorAll('[href="https://example.com"]').length > 0,
      null,
      { timeout: 30000 },
    );
    const legitimos = await page.evaluate(() => ({
      formulas: document.querySelectorAll('.latex-math').length,
      https: document.querySelectorAll('[href="https://example.com"]').length,
    }));
    assert.ok(legitimos.formulas > 0, 'KaTeX/MathLive deixou de renderizar equações');
    assert.ok(legitimos.https > 0, 'links https deixaram de funcionar');
    assert.deepEqual(dialogs, [], `diálogos JavaScript abertos: ${dialogs.join(', ')}`);
    assert.deepEqual(popups, [], `pop-ups abertos: ${popups.join(', ')}`);
    assert.deepEqual(erros, [], `erros de página: ${erros.join(' | ')}`);
  } finally {
    await browser?.close();
    await server?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(root, { recursive: true, force: true });
  }
});
