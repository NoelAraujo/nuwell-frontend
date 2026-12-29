// AVISO DE MEMÓRIA: rode via `npm test -- scripts/importadores-pptx-estetica.test.mjs` (limitador cgroup de 4 GiB).
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { abrir, paraNDJSON } from '../../src/lib/deck/ndjson.ts';
import { converterPptx } from '../../src/lib/importacao/pptx.ts';
import { converterOdp } from '../../src/lib/importacao/odp.ts';
import { prepararImportacaoNavegadorCore } from '../../src/lib/importacao/nucleoImportacao.ts';

const PNG_1X1 = new Uint8Array(
  Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'),
);

function validarDeckEstrito(deck) {
  const ndjson = paraNDJSON(deck);
  const res = abrir(ndjson);
  assert.equal(res.ok, true, res.ok ? '' : res.erro);
  return res.ok ? res.deck : null;
}

const PRES_BASE = (n) => ({
  'ppt/presentation.xml': strToU8(
    `<p:presentation><p:sldSz cx="9144000" cy="6858000"/><p:sldIdLst>${Array.from(
      { length: n },
      (_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`,
    ).join('')}</p:sldIdLst></p:presentation>`,
  ),
  'ppt/_rels/presentation.xml.rels': strToU8(
    `<Relationships>${Array.from(
      { length: n },
      (_, i) => `<Relationship Id="rId${i + 1}" Type="slide" Target="slides/slide${i + 1}.xml"/>`,
    ).join('')}</Relationships>`,
  ),
});

test('Fase 1.1 & 4.1: fundo <p:bg> (cor do tema) e fallback de slideLayout', () => {
  const pptx = zipSync({
    ...PRES_BASE(2),
    'ppt/theme/theme1.xml': strToU8(`
      <a:theme><a:themeElements><a:clrScheme name="Nuwell">
        <a:dk1><a:srgbClr val="0F172A"/></a:dk1>
        <a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>
        <a:accent1><a:srgbClr val="1E3A8A"/></a:accent1>
      </a:clrScheme></a:themeElements></a:theme>
    `),
    'ppt/slides/slide1.xml': strToU8(`
      <p:sld>
        <p:cSld>
          <p:bg><p:bgPr><a:solidFill><a:schemeClr val="accent1"/></a:solidFill></p:bgPr></p:bg>
          <p:spTree>
            <p:sp>
              <p:nvSpPr><p:nvPr><p:ph type="ctrTitle"/></p:nvPr></p:nvSpPr>
              <p:spPr><a:xfrm><a:off x="457200" y="2000000"/><a:ext cx="8229600" cy="1200000"/></a:xfrm></p:spPr>
              <p:txBody><a:p><a:r><a:rPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:rPr><a:t>Capa Escura</a:t></a:r></a:p></p:txBody>
            </p:sp>
          </p:spTree>
        </p:cSld>
      </p:sld>
    `),
    'ppt/slides/slide2.xml': strToU8(`
      <p:sld><p:cSld><p:spTree>
        <p:sp><p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>Herdado do layout</a:t></a:r></a:p></p:txBody></p:sp>
        <p:sp><p:nvSpPr><p:nvPr><p:ph idx="1"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>Coluna esquerda</a:t></a:r></a:p></p:txBody></p:sp>
        <p:sp><p:nvSpPr><p:nvPr><p:ph idx="2"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>Coluna direita</a:t></a:r></a:p></p:txBody></p:sp>
      </p:spTree></p:cSld></p:sld>
    `),
    'ppt/slides/_rels/slide2.xml.rels': strToU8(
      '<Relationships><Relationship Id="rL1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/></Relationships>',
    ),
    'ppt/slideLayouts/slideLayout1.xml': strToU8(`
      <p:sldLayout><p:cSld>
        <p:bg><p:bgPr><a:solidFill><a:srgbClr val="F8FAFC"/></a:solidFill></p:bgPr></p:bg>
        <p:spTree>
          <p:sp><p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="457200" y="274638"/><a:ext cx="8229600" cy="900000"/></a:xfrm></p:spPr></p:sp>
          <p:sp><p:nvSpPr><p:nvPr><p:ph idx="1"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="457200" y="1400000"/><a:ext cx="3800000" cy="4000000"/></a:xfrm></p:spPr></p:sp>
          <p:sp><p:nvSpPr><p:nvPr><p:ph idx="2"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="4800000" y="1400000"/><a:ext cx="3800000" cy="4000000"/></a:xfrm></p:spPr></p:sp>
        </p:spTree>
      </p:cSld></p:sldLayout>
    `),
  });

  const res = converterPptx(pptx, { filename: 'tema-layout.pptx' });
  const s1 = res.deck.slides[0];
  assert.equal(s1.layout, 'center');
  assert.deepEqual(s1.fundo, { tipo: 'cor', cor: '#1e3a8a', texto: 'auto' });
  assert.equal(s1.blocks[0].aparencia?.corTexto, '#ffffff');
  assert.equal(s1.blocks[0].aparencia?.alinhamento, 'center');

  // Slide 2 herda fundo e coordenadas de 2 colunas do slideLayout!
  const s2 = res.deck.slides[1];
  assert.equal(s2.layout, 'split');
  assert.deepEqual(s2.fundo, { tipo: 'cor', cor: '#f8fafc', texto: 'auto' });
  assert.deepEqual(s2.grid.areas, [
    ['b1', 'b1'],
    ['b2', 'b3'],
  ]);
  validarDeckEstrito(res.deck);
});

test('Fase 1.2: imagem traseira >= 70% + retângulo translúcido vira slide.fundo + veu', () => {
  const pptx = zipSync({
    ...PRES_BASE(1),
    'ppt/slides/slide1.xml': strToU8(`
      <p:sld><p:cSld><p:spTree>
        <p:pic>
          <p:nvPicPr><p:cNvPr id="1" name="Fundo"/></p:nvPicPr>
          <p:blipFill><a:blip r:embed="rImg1"/></p:blipFill>
          <p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="9144000" cy="6858000"/></a:xfrm></p:spPr>
        </p:pic>
        <p:sp>
          <p:spPr>
            <a:xfrm><a:off x="0" y="0"/><a:ext cx="9144000" cy="6858000"/></a:xfrm>
            <a:solidFill><a:srgbClr val="000000"><a:alpha val="55000"/></a:srgbClr></a:solidFill>
          </p:spPr>
        </p:sp>
        <p:sp>
          <p:nvSpPr><p:nvPr><p:ph type="ctrTitle"/></p:nvPr></p:nvSpPr>
          <p:spPr><a:xfrm><a:off x="914400" y="2500000"/><a:ext cx="7315200" cy="1200000"/></a:xfrm></p:spPr>
          <p:txBody><a:p><a:r><a:t>Título sobre foto</a:t></a:r></a:p></p:txBody>
        </p:sp>
      </p:spTree></p:cSld></p:sld>
    `),
    'ppt/slides/_rels/slide1.xml.rels': strToU8(
      '<Relationships><Relationship Id="rImg1" Type="image" Target="../media/bg.png"/></Relationships>',
    ),
    'ppt/media/bg.png': PNG_1X1,
  });

  const res = converterPptx(pptx, { filename: 'fundo-foto.pptx' });
  const s1 = res.deck.slides[0];
  assert.equal(s1.fundo?.tipo, 'imagem');
  assert.equal(s1.fundo?.imagem, 'pptx-img-1.png');
  assert.deepEqual(s1.fundo?.veu, { cor: 'escuro', intensidade: 0.55 });
  assert.deepEqual(
    s1.blocks.map((b) => b.type),
    ['titulo'],
    'imagem de fundo não deve virar bloco figura competindo na grade',
  );
  validarDeckEstrito(res.deck);
});

test('Fase 1.4 & 2.1–2.3: grupo <p:grpSp>, fusão de cards, legenda sobreposta e filtro decorativo', () => {
  const pptx = zipSync({
    ...PRES_BASE(2),
    'ppt/slides/slide1.xml': strToU8(`
      <p:sld><p:cSld><p:spTree>
        <!-- Linha decorativa fina descartável -->
        <p:sp><p:spPr><a:xfrm><a:off x="457200" y="1200000"/><a:ext cx="8229600" cy="20000"/></a:xfrm><a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill></p:spPr></p:sp>
        <!-- Card 1 dentro de um grupo à esquerda -->
        <p:grpSp>
          <p:grpSpPr><a:xfrm><a:off x="457200" y="1500000"/><a:ext cx="3800000" cy="3600000"/><a:chOff x="0" y="0"/><a:chExt cx="3800000" cy="3600000"/></a:xfrm></p:grpSpPr>
          <p:sp><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="3800000" cy="3600000"/></a:xfrm><a:solidFill><a:srgbClr val="EFF6FF"/></a:solidFill><a:ln><a:solidFill><a:srgbClr val="3B82F6"/></a:solidFill></a:ln></p:spPr></p:sp>
          <p:sp><p:spPr><a:xfrm><a:off x="200000" y="200000"/><a:ext cx="3400000" cy="700000"/></a:xfrm></p:spPr><p:txBody><a:p><a:r><a:t>Card Esquerdo</a:t></a:r></a:p></p:txBody></p:sp>
          <p:sp><p:spPr><a:xfrm><a:off x="200000" y="1100000"/><a:ext cx="3400000" cy="1800000"/></a:xfrm></p:spPr><p:txBody><a:p><a:r><a:t>Descrição do card esquerdo.</a:t></a:r></a:p></p:txBody></p:sp>
        </p:grpSp>
        <!-- Card 2 à direita -->
        <p:sp><p:spPr><a:xfrm><a:off x="4800000" y="1500000"/><a:ext cx="3800000" cy="3600000"/></a:xfrm><a:solidFill><a:srgbClr val="F0FDF4"/></a:solidFill></p:spPr></p:sp>
        <p:sp><p:spPr><a:xfrm><a:off x="5000000" y="1700000"/><a:ext cx="3400000" cy="700000"/></a:xfrm></p:spPr><p:txBody><a:p><a:pPr algn="r"/><a:r><a:rPr b="1"/><a:t>Card Direito</a:t></a:r></a:p></p:txBody></p:sp>
        <p:sp><p:spPr><a:xfrm><a:off x="5000000" y="2600000"/><a:ext cx="3400000" cy="1800000"/></a:xfrm></p:spPr><p:txBody><a:p><a:r><a:t>Descrição do card direito.</a:t></a:r></a:p></p:txBody></p:sp>
      </p:spTree></p:cSld></p:sld>
    `),
    'ppt/slides/slide2.xml': strToU8(`
      <p:sld><p:cSld><p:spTree>
        <p:pic>
          <p:nvPicPr><p:cNvPr id="2" name="Foto"/></p:nvPicPr>
          <p:blipFill><a:blip r:embed="rImg2"/></p:blipFill>
          <p:spPr><a:xfrm><a:off x="1000000" y="1000000"/><a:ext cx="6000000" cy="4000000"/></a:xfrm></p:spPr>
        </p:pic>
        <p:sp>
          <p:spPr><a:xfrm><a:off x="1200000" y="4200000"/><a:ext cx="5600000" cy="600000"/></a:xfrm></p:spPr>
          <p:txBody><a:p><a:r><a:t>Legenda sobre a foto</a:t></a:r></a:p></p:txBody>
        </p:sp>
      </p:spTree></p:cSld></p:sld>
    `),
    'ppt/slides/_rels/slide2.xml.rels': strToU8(
      '<Relationships><Relationship Id="rImg2" Type="image" Target="../media/foto.png"/></Relationships>',
    ),
    'ppt/media/foto.png': PNG_1X1,
  });

  const res = converterPptx(pptx, { filename: 'cards-sobreposicao.pptx' });
  const s1 = res.deck.slides[0];
  assert.equal(s1.layout, 'split');
  assert.deepEqual(
    s1.blocks.map((b) => b.type),
    ['caixa', 'caixa'],
  );
  assert.equal(s1.blocks[0].data.titulo, 'Card Esquerdo');
  assert.equal(s1.blocks[0].aparencia?.corFundo, '#eff6ff');
  assert.equal(s1.blocks[0].aparencia?.borda, '#3b82f6');
  assert.equal(s1.blocks[1].data.titulo, 'Card Direito');
  assert.equal(s1.blocks[1].aparencia?.corFundo, '#f0fdf4');

  const s2 = res.deck.slides[1];
  assert.deepEqual(
    s2.blocks.map((b) => b.type),
    ['figura'],
  );
  assert.equal(s2.blocks[0].data.legenda, 'Legenda sobre a foto');
  assert.equal(s2.blocks[0].data.estiloLegenda, 'sobreposta');
  assert.equal(s2.blocks[0].data.posicaoLegenda, 'faixa');

  validarDeckEstrito(res.deck);
});

test('Fundo de imagem em template claro: infere texto escuro e resolve asset no pipeline do navegador', async () => {
  const sp = (txt, x, y, cx, cy, ph = '') =>
    `<p:sp>
      <p:nvSpPr><p:cNvPr id="2" name="T"/><p:nvPr>${ph ? `<p:ph type="${ph}"/>` : ''}</p:nvPr></p:nvSpPr>
      <p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm></p:spPr>
      <p:txBody><a:p><a:r><a:rPr><a:solidFill><a:srgbClr val="333E4A"/></a:solidFill></a:rPr><a:t>${txt}</a:t></a:r></a:p></p:txBody>
    </p:sp>`;

  const slide1 = `<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
    <p:cSld>
      <p:bg><p:bgPr><a:blipFill><a:blip r:embed="rIdBg"/></a:blipFill></p:bgPr></p:bg>
      <p:spTree>
        ${sp('Roteiro', 400000, 300000, 8000000, 900000, 'title')}
        ${sp('01', 500000, 2200000, 800000, 500000)}
        ${sp('02', 3000000, 2200000, 800000, 500000)}
        ${sp('03', 5500000, 2200000, 800000, 500000)}
        ${sp('Contexto', 300000, 3400000, 1400000, 700000)}
        ${sp('Métodos', 2800000, 3400000, 1400000, 700000)}
        ${sp('Conclusão', 5300000, 3400000, 1400000, 700000)}
      </p:spTree>
    </p:cSld>
  </p:sld>`;

  const pptx = zipSync({
    ...PRES_BASE(1),
    'ppt/slides/slide1.xml': strToU8(slide1),
    'ppt/slides/_rels/slide1.xml.rels': strToU8(
      '<Relationships><Relationship Id="rIdBg" Type="image" Target="../media/bg.png"/></Relationships>',
    ),
    'ppt/media/bg.png': PNG_1X1,
  });

  const prep = await prepararImportacaoNavegadorCore([{ nome: 'roteiro.pptx', bytes: pptx }], {
    referenciarAssets: true,
  });
  const s1 = prep.deck.slides[0];
  assert.equal(s1.fundo?.tipo, 'imagem');
  assert.equal(s1.fundo?.texto, 'escuro');
  assert.match(s1.fundo?.imagem ?? '', /^imagens\/[0-9a-f]+\.png$/);
  const nomeArquivo = s1.fundo.imagem.slice('imagens/'.length);
  assert.ok(
    prep.assets.some((a) => a.arquivo === nomeArquivo),
    'asset da imagem de fundo deve estar incluído em prep.assets',
  );
  assert.ok(
    s1.blocks.some((b) => b.type === 'timeline'),
    'roteiro numerado horizontal deve virar timeline',
  );
  validarDeckEstrito(prep.deck);
});

test('ODP compartilha geometria 2D: colunas, cards, logo periférico repetido e roteiro→timeline', () => {
  const stylesXml = `
    <office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
      xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
      xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0">
      <office:automatic-styles>
        <style:page-layout style:name="PM1">
          <style:page-layout-properties fo:page-width="28cm" fo:page-height="15.75cm"/>
        </style:page-layout>
      </office:automatic-styles>
    </office:document-styles>`;

  const logoFrame = `<draw:frame svg:x="0.8cm" svg:y="13.8cm" svg:width="2.4cm" svg:height="1.2cm">
    <draw:image xlink:href="Pictures/logo.png"/>
  </draw:frame>`;

  const contentXml = `
    <office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
      xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"
      xmlns:presentation="urn:oasis:names:tc:opendocument:xmlns:presentation:1.0"
      xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
      xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"
      xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"
      xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
      xmlns:xlink="http://www.w3.org/1999/xlink">
      <office:automatic-styles>
        <style:style style:name="dp1" style:family="drawing-page">
          <style:drawing-page-properties draw:fill="solid" draw:fill-color="#f8fafc"/>
        </style:style>
        <style:style style:name="card" style:family="graphic">
          <style:graphic-properties draw:fill="solid" draw:fill-color="#ffffff" draw:stroke="solid" svg:stroke-color="#cbd5e1"/>
        </style:style>
        <style:style style:name="txtEscuro" style:family="text">
          <style:text-properties fo:color="#1e293b" fo:font-size="18pt"/>
        </style:style>
      </office:automatic-styles>
      <office:body><office:presentation>
        <draw:page draw:name="p1" draw:style-name="dp1">
          <draw:frame presentation:class="title" svg:x="1.5cm" svg:y="0.8cm" svg:width="25cm" svg:height="2cm">
            <draw:text-box><text:p text:style-name="txtEscuro">Comparativo</text:p></draw:text-box>
          </draw:frame>
          <draw:rect draw:style-name="card" svg:x="1.5cm" svg:y="3.5cm" svg:width="11.5cm" svg:height="9cm"/>
          <draw:frame svg:x="2cm" svg:y="4cm" svg:width="10.5cm" svg:height="1.5cm">
            <draw:text-box><text:p text:style-name="txtEscuro">Esquerda</text:p></draw:text-box>
          </draw:frame>
          <draw:frame svg:x="2cm" svg:y="6cm" svg:width="10.5cm" svg:height="5cm">
            <draw:text-box><text:p text:style-name="txtEscuro">Conteúdo da esquerda</text:p></draw:text-box>
          </draw:frame>
          <draw:frame svg:x="14.5cm" svg:y="3.5cm" svg:width="12cm" svg:height="9cm">
            <draw:image xlink:href="Pictures/diagrama.png"/>
          </draw:frame>
          ${logoFrame}
        </draw:page>
        <draw:page draw:name="p2" draw:style-name="dp1">
          <draw:frame presentation:class="title" svg:x="1.5cm" svg:y="0.8cm" svg:width="25cm" svg:height="2cm">
            <draw:text-box><text:p text:style-name="txtEscuro">Roteiro</text:p></draw:text-box>
          </draw:frame>
          <draw:frame svg:x="2cm" svg:y="5cm" svg:width="2.5cm" svg:height="1.2cm"><draw:text-box><text:p>01</text:p></draw:text-box></draw:frame>
          <draw:frame svg:x="11cm" svg:y="5cm" svg:width="2.5cm" svg:height="1.2cm"><draw:text-box><text:p>02</text:p></draw:text-box></draw:frame>
          <draw:frame svg:x="20cm" svg:y="5cm" svg:width="2.5cm" svg:height="1.2cm"><draw:text-box><text:p>03</text:p></draw:text-box></draw:frame>
          <draw:frame svg:x="1.2cm" svg:y="8.5cm" svg:width="5cm" svg:height="2cm"><draw:text-box><text:p>Contexto</text:p></draw:text-box></draw:frame>
          <draw:frame svg:x="10.2cm" svg:y="8.5cm" svg:width="5cm" svg:height="2cm"><draw:text-box><text:p>Métodos</text:p></draw:text-box></draw:frame>
          <draw:frame svg:x="19.2cm" svg:y="8.5cm" svg:width="5cm" svg:height="2cm"><draw:text-box><text:p>Resultados</text:p></draw:text-box></draw:frame>
          ${logoFrame}
        </draw:page>
        <draw:page draw:name="p3" draw:style-name="dp1">
          <draw:frame presentation:class="title" svg:x="1.5cm" svg:y="0.8cm" svg:width="25cm" svg:height="2cm">
            <draw:text-box><text:p>Encerramento</text:p></draw:text-box>
          </draw:frame>
          <draw:frame svg:x="1.5cm" svg:y="4cm" svg:width="25cm" svg:height="6cm">
            <draw:text-box><text:p>Obrigado!</text:p></draw:text-box>
          </draw:frame>
          ${logoFrame}
        </draw:page>
      </office:presentation></office:body>
    </office:document-content>`;

  const odp = zipSync({
    'styles.xml': strToU8(stylesXml),
    'content.xml': strToU8(contentXml),
    'Pictures/logo.png': PNG_1X1,
    'Pictures/diagrama.png': PNG_1X1,
  });

  const res = converterOdp(odp, { filename: 'aula.odp' });
  assert.equal(res.deck.slides.length, 3);
  // Logo periférico repetido em 3 slides filtrado: só `diagrama.png` deve ser extraído.
  assert.equal(Object.keys(res.assetsExtraidos).length, 1);

  // Slide 1: fundo da página + layout split (card caixa à esquerda + figura à direita).
  const s1 = res.deck.slides[0];
  assert.deepEqual(s1.fundo, { tipo: 'cor', cor: '#f8fafc', texto: 'auto' });
  assert.equal(s1.layout, 'split');
  assert.deepEqual(
    s1.blocks.map((b) => b.type),
    ['titulo', 'caixa', 'figura'],
  );
  assert.equal(s1.blocks[1].data.titulo, 'Esquerda');
  assert.equal(s1.blocks[1].aparencia?.corFundo, '#ffffff');
  assert.equal(s1.blocks[1].aparencia?.borda, '#cbd5e1');
  assert.equal(s1.blocks[1].aparencia?.corSecundaria, '#1e293b');

  // Slide 2: roteiro numerado horizontal vira timeline.
  const s2 = res.deck.slides[1];
  const tl = s2.blocks.find((b) => b.type === 'timeline');
  assert.ok(tl, 'ODP deve detectar roteiro numerado como timeline');
  assert.equal(tl.data.eventos.length, 3);

  validarDeckEstrito(res.deck);
});

test('Heurística 2D: detecta pseudo-tabela desenhada como caixas alinhadas e rejeita lista numerada', () => {
  const sp = (txt, x, y, cx, cy, ph = '') =>
    `<p:sp>
      <p:nvSpPr><p:cNvPr id="2" name="T"/><p:nvPr>${ph ? `<p:ph type="${ph}"/>` : ''}</p:nvPr></p:nvSpPr>
      <p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm></p:spPr>
      <p:txBody><a:p><a:r><a:t>${txt}</a:t></a:r></a:p></p:txBody>
    </p:sp>`;

  const rectCard = `<p:sp>
    <p:nvSpPr><p:cNvPr id="1" name="Card"/><p:nvPr/></p:nvSpPr>
    <p:spPr>
      <a:xfrm><a:off x="400000" y="1200000"/><a:ext cx="3800000" cy="4600000"/></a:xfrm>
      <a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill>
      <a:ln><a:solidFill><a:srgbClr val="D6DDE6"/></a:solidFill></a:ln>
    </p:spPr>
  </p:sp>`;

  const slideTabela = `<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
    <p:cSld><p:spTree>
      ${sp('Desempenho', 400000, 200000, 8000000, 700000, 'title')}
      ${rectCard}
      ${sp('Treino', 600000, 1600000, 1500000, 400000)}
      ${sp('Acurácia', 2400000, 1600000, 1500000, 400000)}
      ${sp('1', 600000, 2200000, 1500000, 400000)}
      ${sp('81,6%', 2400000, 2200000, 1500000, 400000)}
      ${sp('2', 600000, 2800000, 1500000, 400000)}
      ${sp('83,2%', 2400000, 2800000, 1500000, 400000)}
      ${sp('Média', 600000, 3400000, 1500000, 400000)}
      ${sp('82,4%', 2400000, 3400000, 1500000, 400000)}
    </p:spTree></p:cSld>
  </p:sld>`;

  const slideListaNumerada = `<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
    <p:cSld><p:spTree>
      ${sp('Objetivos', 400000, 200000, 8000000, 700000, 'title')}
      ${sp('1', 600000, 1600000, 500000, 400000)}
      ${sp('Classificar gestos', 1300000, 1600000, 5000000, 400000)}
      ${sp('2', 600000, 2200000, 500000, 400000)}
      ${sp('Controlar mão 3D', 1300000, 2200000, 5000000, 400000)}
      ${sp('3', 600000, 2800000, 500000, 400000)}
      ${sp('Validar latência', 1300000, 2800000, 5000000, 400000)}
    </p:spTree></p:cSld>
  </p:sld>`;

  const pptx = zipSync({
    ...PRES_BASE(2),
    'ppt/slides/slide1.xml': strToU8(slideTabela),
    'ppt/slides/slide2.xml': strToU8(slideListaNumerada),
  });

  const res = converterPptx(pptx, { filename: 'pseudo-tabela.pptx' });
  const tab = res.deck.slides[0].blocks.find((b) => b.type === 'tabela');
  assert.ok(tab, 'grade 2D de caixas de texto deve virar bloco tabela');
  assert.deepEqual(tab.data.cabecalhos, ['Treino', 'Acurácia']);
  assert.deepEqual(tab.data.linhas, [
    ['1', '81,6%'],
    ['2', '83,2%'],
    ['Média', '82,4%'],
  ]);

  assert.equal(
    res.deck.slides[1].blocks.some((b) => b.type === 'tabela'),
    false,
    'lista numerada vertical (1, 2, 3) não deve ser confundida com tabela',
  );
  validarDeckEstrito(res.deck);
});

test('PowerPoint e Impress preservam a prévia EMF de um objeto OLE como SVG', () => {
  // EMR_HEADER, MOVETOEX, LINETO, EOF. O arquivo contém apenas uma diagonal.
  const emf = new Uint8Array(140);
  const view = new DataView(emf.buffer);
  const gravar = (offset, ...valores) => valores.forEach((v, i) => view.setUint32(offset + i * 4, v, true));
  gravar(0, 1, 88, 0, 0, 100, 100, 0, 0, 2600, 2600, 0x464d4520, 0x10000, 140, 4, 1);
  gravar(72, 1000, 1000, 260, 260);
  gravar(88, 27, 16, 10, 10, 54, 16, 90, 90, 14, 20, 0, 0, 20);
  const pptx = converterPptx(zipSync({
    ...PRES_BASE(1),
    'ppt/slides/slide1.xml': strToU8(`<p:sld><p:spTree><p:graphicFrame>
      <p:xfrm><a:off x="1000000" y="1000000"/><a:ext cx="3000000" cy="3000000"/></p:xfrm>
      <mc:Fallback><p:oleObj><p:pic><a:blip r:embed="rId2"/></p:pic></p:oleObj></mc:Fallback>
      </p:graphicFrame></p:spTree></p:sld>`),
    'ppt/slides/_rels/slide1.xml.rels': strToU8(
      '<Relationships><Relationship Id="rId2" Type="image" Target="../media/fig.emf"/></Relationships>',
    ),
    'ppt/media/fig.emf': emf,
  }));
  const odp = converterOdp(zipSync({
    'content.xml': strToU8(`<office:document-content><office:body><office:presentation><draw:page draw:name="A">
      <draw:frame svg:x="1cm" svg:y="2cm" svg:width="8cm" svg:height="8cm">
      <draw:object-ole xlink:href="./Obj1"/><draw:image xlink:href="./ObjectReplacements/Obj1"/>
      </draw:frame></draw:page></office:presentation></office:body></office:document-content>`),
    'ObjectReplacements/Obj1': emf,
  }));
  for (const res of [pptx, odp]) {
    const figuras = res.deck.slides[0].blocks.filter(b => b.type === 'figura');
    assert.equal(figuras.length, 1);
    const nome = figuras[0].data.imagem;
    assert.match(nome, /\.svg$/);
    assert.match(new TextDecoder().decode(res.assetsExtraidos[nome]), /<(path|line)\b/);
    validarDeckEstrito(res.deck);
  }
});
