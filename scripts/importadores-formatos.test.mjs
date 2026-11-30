// AVISO DE MEMÓRIA: rode via `npm test -- scripts/importadores-formatos.test.mjs` (limitador cgroup de 4 GiB).
import './exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { abrir, paraNDJSON } from '../src/lib/deck/ndjson.ts';
import { converterJupyter } from '../src/lib/importacao/jupyter.ts';
import { converterRevealHtml } from '../src/lib/importacao/revealHtml.ts';
import { converterPptx } from '../src/lib/importacao/pptx.ts';
import { converterOdp } from '../src/lib/importacao/odp.ts';
import { converterCodigoAvulso, converterImagensAvulsas, converterOrg } from '../src/lib/importacao/auxiliares.ts';

const PNG_1X1_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const PNG_1X1_BYTES = new Uint8Array(Buffer.from(PNG_1X1_B64, 'base64'));

function validarDeckEstrito(deck) {
  const ndjson = paraNDJSON(deck);
  const res = abrir(ndjson);
  assert.equal(res.ok, true, res.ok ? '' : res.erro);
  return res.ok ? res.deck : null;
}

test('converterJupyter converte markdown, codigo executavel e outputs de imagem base64', () => {
  const nb = JSON.stringify({
    metadata: { title: 'Aula Python', kernelspec: { language: 'python' } },
    cells: [
      { cell_type: 'markdown', source: ['# Introdução\n', 'Texto explicativo.'] },
      {
        cell_type: 'code',
        source: ['print(2 + 2)\n'],
        outputs: [
          { output_type: 'display_data', data: { 'image/png': PNG_1X1_B64 } },
          { output_type: 'stream', text: '4\n' },
        ],
      },
    ],
  });

  const res = converterJupyter(nb, { filename: 'aula.ipynb' });
  assert.equal(res.deck.titulo, 'Aula Python');
  assert.equal(res.deck.slides.length, 1);
  assert.ok(res.assetsExtraidos && Object.keys(res.assetsExtraidos).length === 1);
  const tipos = res.deck.slides[0].blocks.map((b) => b.type);
  assert.ok(tipos.includes('titulo'));
  assert.ok(tipos.includes('codigo'));
  assert.ok(tipos.includes('figura'));
  validarDeckEstrito(res.deck);
});

test('converterRevealHtml converte secoes aninhadas, notas, tabela, codigo, video e imagem base64', () => {
  const html = `<!doctype html><html><head><title>Deck Reveal</title></head><body>
    <div class="reveal"><div class="slides">
      <section>
        <h1>Título Reveal</h1>
        <p>Parágrafo de teste.</p>
        <img src="data:image/png;base64,${PNG_1X1_B64}" alt="Gráfico">
        <aside class="notes">Lembrar de pausar aqui.</aside>
      </section>
      <section>
        <section>
          <h2>Sub-slide 1</h2>
          <pre><code class="language-python">x = 10</code></pre>
        </section>
        <section>
          <h2>Sub-slide 2</h2>
          <table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>
          <iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>
        </section>
      </section>
    </div></div></body></html>`;

  const res = converterRevealHtml(html, { filename: 'aula.reveal.html' });
  assert.equal(res.deck.titulo, 'Deck Reveal');
  assert.equal(res.deck.slides.length, 3);
  assert.equal(res.deck.slides[0].notes, 'Lembrar de pausar aqui.');
  assert.ok(res.assetsExtraidos && Object.keys(res.assetsExtraidos).length === 1);
  assert.ok(res.deck.slides[1].blocks.some((b) => b.type === 'codigo' && b.data.linguagem === 'python'));
  assert.ok(res.deck.slides[2].blocks.some((b) => b.type === 'tabela'));
  assert.ok(res.deck.slides[2].blocks.some((b) => b.type === 'video'));
  validarDeckEstrito(res.deck);
});

test('converterPptx le slides, listas, tabela, imagem e notas de pacote PPTX', () => {
  const pptx = zipSync({
    'ppt/presentation.xml': strToU8(
      '<p:presentation><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst></p:presentation>',
    ),
    'ppt/_rels/presentation.xml.rels': strToU8(
      '<Relationships><Relationship Id="rId1" Type="slide" Target="slides/slide1.xml"/></Relationships>',
    ),
    'ppt/slides/slide1.xml': strToU8(`
      <p:sld>
        <p:sp><p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>Slide PPTX</a:t></a:r></a:p></p:txBody></p:sp>
        <p:sp><p:nvSpPr><p:nvPr><p:ph type="body"/></p:nvPr></p:nvSpPr><p:txBody>
          <a:p><a:pPr><a:buChar char="•"/></a:pPr><a:r><a:t>Item A</a:t></a:r></a:p>
          <a:p><a:pPr><a:buChar char="•"/></a:pPr><a:r><a:t>Item B</a:t></a:r></a:p>
        </p:txBody></p:sp>
        <a:tbl><a:tr><a:tc><a:p><a:r><a:t>Col</a:t></a:r></a:p></a:tc></a:tr><a:tr><a:tc><a:p><a:r><a:t>42</a:t></a:r></a:p></a:tc></a:tr></a:tbl>
        <p:pic><p:nvPicPr><p:cNvPr name="Pic1" descr="Foto"/></p:nvPicPr><p:blipFill><a:blip r:embed="rIdImg"/></p:blipFill></p:pic>
      </p:sld>
    `),
    'ppt/slides/_rels/slide1.xml.rels': strToU8(`
      <Relationships>
        <Relationship Id="rIdImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.png"/>
        <Relationship Id="rIdNote" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide1.xml"/>
      </Relationships>
    `),
    'ppt/notesSlides/notesSlide1.xml': strToU8('<p:notes><a:p><a:r><a:t>Nota do PPTX</a:t></a:r></a:p></p:notes>'),
    'ppt/media/image1.png': PNG_1X1_BYTES,
  });

  const res = converterPptx(pptx, { filename: 'aula.pptx' });
  assert.equal(res.deck.titulo, 'Slide PPTX');
  assert.equal(res.deck.slides.length, 1);
  assert.equal(res.deck.slides[0].notes, 'Nota do PPTX');
  assert.ok(res.assetsExtraidos && Object.keys(res.assetsExtraidos).length === 1);
  const tipos = res.deck.slides[0].blocks.map((b) => b.type);
  assert.deepEqual(tipos, ['titulo', 'lista', 'tabela', 'figura']);
  validarDeckEstrito(res.deck);
});

test('converterOdp le draw:page, listas, tabela, imagem e notas de pacote ODP', () => {
  const odp = zipSync({
    'content.xml': strToU8(`
      <office:document-content>
        <draw:page draw:name="page1">
          <draw:frame presentation:class="title"><draw:text-box><text:p>Slide ODP</text:p></draw:text-box></draw:frame>
          <draw:frame presentation:class="outline"><draw:text-box><text:list><text:list-item><text:p>Ponto 1</text:p></text:list-item><text:list-item><text:p>Ponto 2</text:p></text:list-item></text:list></draw:text-box></draw:frame>
          <draw:frame><table:table><table:table-row><table:table-cell><text:p>X</text:p></table:table-cell></table:table-row><table:table-row><table:table-cell><text:p>9</text:p></table:table-cell></table:table-row></table:table></draw:frame>
          <draw:frame><draw:image xlink:href="Pictures/img1.png"/><svg:title>Figura ODP</svg:title></draw:frame>
          <presentation:notes><draw:frame><draw:text-box><text:p>Nota do ODP</text:p></draw:text-box></draw:frame></presentation:notes>
        </draw:page>
      </office:document-content>
    `),
    'Pictures/img1.png': PNG_1X1_BYTES,
  });

  const res = converterOdp(odp, { filename: 'aula.odp' });
  assert.equal(res.deck.titulo, 'Slide ODP');
  assert.equal(res.deck.slides.length, 1);
  assert.equal(res.deck.slides[0].notes, 'Nota do ODP');
  assert.ok(res.assetsExtraidos && Object.keys(res.assetsExtraidos).length === 1);
  const tipos = res.deck.slides[0].blocks.map((b) => b.type);
  assert.deepEqual(tipos, ['titulo', 'lista', 'tabela', 'figura']);
  validarDeckEstrito(res.deck);
});

test('converterOrg, converterCodigoAvulso e converterImagensAvulsas geram decks validos', () => {
  const org = converterOrg(
    `#+TITLE: Aula Org\n* Tópico 1\n- Item 1\n- Item 2\n#+BEGIN_SRC python\nprint(1)\n#+END_SRC\n`,
    { filename: 'aula.org' },
  );
  assert.equal(org.deck.titulo, 'Aula Org');
  assert.equal(org.deck.slides.length, 1);
  validarDeckEstrito(org.deck);

  const cod = converterCodigoAvulso([{ nome: 'algoritmo.py', conteudo: 'def f(x):\n    return x * 2\n' }]);
  assert.equal(cod.deck.slides.length, 1);
  assert.equal(cod.deck.slides[0].blocks[1].type, 'codigo');
  validarDeckEstrito(cod.deck);

  const imgs = converterImagensAvulsas([{ nome: 'diagrama.png' }]);
  assert.equal(imgs.deck.slides.length, 1);
  assert.equal(imgs.deck.slides[0].blocks[0].type, 'figura');
  validarDeckEstrito(imgs.deck);
});

test('converterPptx reconhece :::quiz (com bullets/body), :::poll (com a:br) e :::alerta como blocos nativos', () => {
  const pptx = zipSync({
    'ppt/presentation.xml': strToU8(
      '<p:presentation><p:sldIdLst><p:sldId id="256" r:id="rId1"/><p:sldId id="257" r:id="rId2"/></p:sldIdLst></p:presentation>',
    ),
    'ppt/_rels/presentation.xml.rels': strToU8(
      '<Relationships><Relationship Id="rId1" Type="slide" Target="slides/slide1.xml"/><Relationship Id="rId2" Type="slide" Target="slides/slide2.xml"/></Relationships>',
    ),
    'ppt/slides/slide1.xml': strToU8(`
      <p:sld>
        <p:sp><p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>Revisão</a:t></a:r></a:p></p:txBody></p:sp>
        <p:sp><p:nvSpPr><p:nvPr><p:ph type="body"/></p:nvPr></p:nvSpPr><p:txBody>
          <a:p><a:r><a:t>:::quiz</a:t></a:r></a:p>
          <a:p><a:r><a:t>Qual é a derivada de $x^2$?</a:t></a:r></a:p>
          <a:p><a:pPr><a:buChar char="•"/></a:pPr><a:r><a:t>[x] $2x$</a:t></a:r></a:p>
          <a:p><a:pPr><a:buChar char="•"/></a:pPr><a:r><a:t>[ ] $x$</a:t></a:r></a:p>
          <a:p><a:r><a:t>:::</a:t></a:r></a:p>
        </p:txBody></p:sp>
      </p:sld>
    `),
    'ppt/slides/slide2.xml': strToU8(`
      <p:sld>
        <p:sp><p:txBody><a:p>
          <a:r><a:t>:::poll</a:t></a:r><a:br/>
          <a:r><a:t>Qual tema revisar?</a:t></a:r><a:br/>
          <a:r><a:t>- [ ] Limites</a:t></a:r><a:br/>
          <a:r><a:t>- [ ] Derivadas</a:t></a:r><a:br/>
          <a:r><a:t>:::</a:t></a:r>
        </a:p></p:txBody></p:sp>
        <p:sp><p:txBody>
          <a:p><a:r><a:t>:::alerta Atenção</a:t></a:r></a:p>
          <a:p><a:r><a:t>Revise os sinais.</a:t></a:r></a:p>
          <a:p><a:r><a:t>:::</a:t></a:r></a:p>
        </p:txBody></p:sp>
      </p:sld>
    `),
  });

  const res = converterPptx(pptx, { filename: 'quiz.pptx' });
  assert.equal(res.deck.slides.length, 2);
  const s1Blocks = res.deck.slides[0].blocks;
  assert.deepEqual(
    s1Blocks.map((b) => b.type),
    ['titulo', 'atividade'],
  );
  assert.equal(s1Blocks[1].data.modalidade, 'quiz');
  assert.equal(s1Blocks[1].data.pergunta, 'Qual é a derivada de $x^2$?');
  assert.deepEqual(s1Blocks[1].data.opcoes, ['$2x$', '$x$']);
  assert.equal(s1Blocks[1].data.indiceCorreto, 0);

  const s2Blocks = res.deck.slides[1].blocks;
  assert.deepEqual(
    s2Blocks.map((b) => b.type),
    ['atividade', 'caixa'],
  );
  assert.equal(s2Blocks[0].data.modalidade, 'votacao');
  assert.deepEqual(s2Blocks[0].data.opcoes, ['Limites', 'Derivadas']);
  assert.equal(s2Blocks[1].data.estilo, 'alerta');
  validarDeckEstrito(res.deck);
});

test('converterOdp, converterRevealHtml, converterOrg e converterJupyter reconhecem diretivas :::quiz / :::open-response', () => {
  // ODP: <text:p> + <text:list> dentro da mesma text-box
  const odp = zipSync({
    'content.xml': strToU8(`
      <office:document-content>
        <draw:page draw:name="page1">
          <draw:frame presentation:class="title"><draw:text-box><text:p>Quiz ODP</text:p></draw:text-box></draw:frame>
          <draw:frame presentation:class="outline"><draw:text-box>
            <text:p>:::quiz</text:p>
            <text:p>Capital da França?</text:p>
            <text:list>
              <text:list-item><text:p>[x] Paris</text:p></text:list-item>
              <text:list-item><text:p>[ ] Roma</text:p></text:list-item>
            </text:list>
            <text:p>:::</text:p>
          </draw:text-box></draw:frame>
        </draw:page>
      </office:document-content>
    `),
  });
  const odpRes = converterOdp(odp, { filename: 'quiz.odp' });
  assert.deepEqual(
    odpRes.deck.slides[0].blocks.map((b) => b.type),
    ['titulo', 'atividade'],
  );
  assert.equal(odpRes.deck.slides[0].blocks[1].data.modalidade, 'quiz');
  assert.deepEqual(odpRes.deck.slides[0].blocks[1].data.opcoes, ['Paris', 'Roma']);
  validarDeckEstrito(odpRes.deck);

  // Reveal.js HTML: diretiva dividida entre <p> e <ul>, e open-response em <p> com <br>
  const html = `<!doctype html><html><body><div class="reveal"><div class="slides">
    <section>
      <h2>Quiz Reveal</h2>
      <p>:::quiz</p>
      <p>2 + 2 = ?</p>
      <ul><li>[ ] 3</li><li>[x] 4</li></ul>
      <p>:::</p>
    </section>
    <section>
      <p>:::open-response<br>Explique com suas palavras.<br>:::</p>
    </section>
  </div></div></body></html>`;
  const revRes = converterRevealHtml(html, { filename: 'quiz.reveal.html' });
  assert.deepEqual(
    revRes.deck.slides[0].blocks.map((b) => b.type),
    ['titulo', 'atividade'],
  );
  assert.equal(revRes.deck.slides[0].blocks[1].data.indiceCorreto, 1);
  assert.deepEqual(
    revRes.deck.slides[1].blocks.map((b) => b.type),
    ['atividade'],
  );
  assert.equal(revRes.deck.slides[1].blocks[0].data.modalidade, 'resposta-aberta');
  validarDeckEstrito(revRes.deck);

  // Org-mode
  const orgRes = converterOrg(`#+TITLE: Aula Org\n* Pergunta\n:::quiz\nQuanto é 3 x 3?\n- [x] 9\n- [ ] 6\n:::\n`, {
    filename: 'quiz.org',
  });
  assert.deepEqual(
    orgRes.deck.slides[0].blocks.map((b) => b.type),
    ['titulo', 'atividade'],
  );
  assert.equal(orgRes.deck.slides[0].blocks[1].data.modalidade, 'quiz');
  assert.deepEqual(orgRes.deck.slides[0].blocks[1].data.opcoes, ['9', '6']);
  validarDeckEstrito(orgRes.deck);

  // Jupyter Notebook
  const nbRes = converterJupyter(
    JSON.stringify({
      cells: [{ cell_type: 'markdown', source: [':::quiz\nTeste Jupyter?\n- [x] Sim\n- [ ] Não\n:::\n'] }],
    }),
    { filename: 'quiz.ipynb' },
  );
  assert.deepEqual(
    nbRes.deck.slides[0].blocks.map((b) => b.type),
    ['atividade'],
  );
  assert.equal(nbRes.deck.slides[0].blocks[0].data.modalidade, 'quiz');
  validarDeckEstrito(nbRes.deck);
});
