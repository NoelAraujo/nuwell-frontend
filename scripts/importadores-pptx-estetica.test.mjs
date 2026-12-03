// AVISO DE MEMÓRIA: rode via `npm test -- scripts/importadores-pptx-estetica.test.mjs` (limitador cgroup de 4 GiB).
import './exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { abrir, paraNDJSON } from '../src/lib/deck/ndjson.ts';
import { converterPptx } from '../src/lib/importacao/pptx.ts';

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
