// Gera as fixtures binárias mínimas de importação (PPTX e ODP).
// Determinístico: mesmas entradas, mesmos bytes (mtime fixo em 1981-01-01).
// Uso: ./scripts/teste-memoria-limitada.sh node scripts/gerar-fixtures-importacao-minima.mjs
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strToU8, zipSync } from 'fflate';

const RAIZ = fileURLToPath(new URL('../..', import.meta.url));
const DESTINO = join(RAIZ, 'test-fixtures/importacao-minima');
const MTIME = Date.UTC(1981, 0, 1); // data fixa, dentro da faixa DOS

const entrada = (texto) => [strToU8(texto), { mtime: MTIME }];

const PPTX = {
  'ppt/presentation.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldIdLst><p:sldId id="256" r:id="rId2"/></p:sldIdLst>
</p:presentation>`,
  'ppt/_rels/presentation.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/>
</Relationships>`,
  'ppt/slides/slide1.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree>
    <p:sp>
      <p:nvSpPr><p:cNvPr id="2" name="Título"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
      <p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>O Sistema Solar</a:t></a:r></a:p></p:txBody>
    </p:sp>
    <p:sp>
      <p:nvSpPr><p:cNvPr id="3" name="Conteúdo"/><p:cNvSpPr/><p:nvPr><p:ph type="body"/></p:nvPr></p:nvSpPr>
      <p:txBody><a:bodyPr/><a:lstStyle/>
        <a:p><a:r><a:t>O Sol concentra 99,8% da massa.</a:t></a:r></a:p>
        <a:p><a:r><a:t>Júpiter é o maior planeta.</a:t></a:r></a:p>
      </p:txBody>
    </p:sp>
  </p:spTree></p:cSld>
</p:sld>`,
};

const ODP = {
  'content.xml': `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content
  xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"
  xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
  xmlns:presentation="urn:oasis:names:tc:opendocument:xmlns:presentation:1.0"
  xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"
  xmlns:xlink="urn:oasis:names:tc:opendocument:xmlns:xlink:1.0">
  <office:body><office:presentation>
    <draw:page draw:name="Slide 1">
      <draw:frame presentation:class="title">
        <draw:text-box><text:p>O Sistema Solar</text:p></draw:text-box>
      </draw:frame>
      <draw:frame presentation:class="outline">
        <draw:text-box>
          <text:list>
            <text:list-item><text:p>O Sol concentra 99,8% da massa.</text:p></text:list-item>
            <text:list-item><text:p>Júpiter é o maior planeta.</text:p></text:list-item>
          </text:list>
        </draw:text-box>
      </draw:frame>
    </draw:page>
  </office:presentation></office:body>
</office:document-content>`,
};

function zipar(arquivos) {
  return zipSync(Object.fromEntries(Object.entries(arquivos).map(([nome, texto]) => [nome, entrada(texto)])));
}

await writeFile(join(DESTINO, 'astronomia.pptx'), zipar(PPTX));
await writeFile(join(DESTINO, 'astronomia.odp'), zipar(ODP));
console.log('Fixtures geradas em', DESTINO);
