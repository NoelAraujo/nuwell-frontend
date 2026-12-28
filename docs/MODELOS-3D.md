# Modelos 3D do bloco Movimento

Arquivos em `src/lib/cenas3d/modelos/`. Só são baixados quando um slide usa o objeto.

| Arquivo         | Objeto                   | Origem                                                                                                                                      | Licença                           | Tamanho          |
| --------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | ---------------- |
| `carro.js`      | Carrinho                 | _Car Concept_, Eric Chadwick / DGG, em [glTF-Sample-Assets](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept) | CC BY 4.0, **exige crédito**      | 11,5 MB → 340 KB |
| `satelite.js`   | Satélite                 | _TESS_, NASA                                                                                                                                | uso livre, sem o logotipo da NASA | 1,7 MB → 165 KB  |
| `madeira.js`    | Caixa                    | _oak_veneer_01_, [Poly Haven](https://polyhaven.com/a/oak_veneer_01)                                                                        | CC0                               | 20 KB            |
| `compensado.js` | Rampa                    | _plywood_, Poly Haven                                                                                                                       | CC0                               | 36 KB            |
| `asfalto.js`    | Estrada                  | _asphalt_02_, Poly Haven                                                                                                                    | CC0                               | 128 KB           |
| `grama.js`      | Campo e beira da estrada | _leafy_grass_ (só o relevo), Poly Haven                                                                                                     | CC0                               | 92 KB            |
| `terra.js`      | Terra                    | `earth_atmos_2048.jpg` dos exemplos do three.js, derivado de imagens da NASA                                                                | MIT / NASA                        | 114 KB           |

Bola, foguete, barata, disco e o bloco de madeira são esculpidos em `src/lib/cenas3d/catalog/esculpidos.js`.

## O que mudou em relação aos originais

- **Carro:** menos triângulos (44 mil), texturas menores, sem as variantes de cor. A placa e os tapetes perderam a
  marca da Khronos, que a licença não cobre. Cada roda virou um nó `Roda…` com o eixo na origem.
- **TESS:** o arquivo original usa os mapas de relevo como cor, o que deixa o satélite roxo. O relevo voltou ao lugar e
  o corpo ficou prateado.

As texturas são WebP de 512 px (a Terra, 1536 × 768) em `data:`.

## Como refazer

Numa pasta fora do projeto, instale `@gltf-transform/cli`, salve o script abaixo como `reduzir.mjs` e rode:

```sh
node reduzir.mjs carro CarConcept.glb carro.glb 0.2 0.004 256
node reduzir.mjs tess tess.glb satelite.glb 0.6 0.002 1024
```

O `.glb` vai em base64 no `export default` do arquivo `.js`.

```js
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import {
  dedup,
  flatten,
  join,
  prune,
  weld,
  simplify,
  textureCompress,
  meshopt,
  dequantize,
  unpartition,
} from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import draco3d from 'draco3dgltf';
import sharp from 'sharp';
import { statSync } from 'node:fs';
const [, , modo, de, para, ratio, erro, lado] = process.argv;
await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(),
  'meshopt.encoder': MeshoptEncoder,
  'meshopt.decoder': MeshoptDecoder,
});
const doc = await io.read(de);
const r = doc.getRoot();
const tirar = new Set(['KHR_materials_variants', 'KHR_materials_transmission', 'KHR_materials_iridescence']);
for (const e of r.listExtensionsUsed()) if (e.extensionName === 'KHR_draco_mesh_compression') e.dispose();
if (modo === 'carro') {
  for (const e of r.listExtensionsUsed()) if (tirar.has(e.extensionName)) e.dispose();
  for (const m of r.listMaterials()) {
    m.setOcclusionTexture(null);
    const n = m.getName();
    // Placa e tapetes trazem a marca da Khronos, que a licença do modelo não cobre.
    if (/License|Floormat/.test(n)) {
      m.setBaseColorTexture(null)
        .setNormalTexture(null)
        .setBaseColorFactor(n === 'License' ? [0.8, 0.82, 0.85, 1] : [0.03, 0.03, 0.035, 1]);
    }
    m.setEmissiveTexture(null);
    if (!/^(Signallight|Brakelight|Headlight)$/.test(n)) m.setEmissiveFactor([0, 0, 0]);
    if (/^(Mechanical|Panel Sides|Interior.*|Dashboard|Disc)$/.test(n))
      m.setNormalTexture(null).setMetallicRoughnessTexture(null);
    if (n === 'Glass')
      m.setAlphaMode('BLEND')
        .setBaseColorFactor([0.05, 0.07, 0.09, 0.55])
        .setRoughnessFactor(0.05)
        .setDoubleSided(false);
  }
}
if (modo === 'tess') {
  // O arquivo da NASA traz os mapas de relevo no lugar da cor (o satélite sai roxo). Cada um volta ao seu lugar.
  for (const m of r.listMaterials()) {
    const n = m.getName();
    const t = m.getBaseColorTexture();
    if (/foil|reflector/.test(n))
      m.setBaseColorTexture(null)
        .setNormalTexture(n === 'foil_silver' ? t : null)
        .setBaseColorFactor(n === 'foil_silver' ? [0.78, 0.8, 0.84, 1] : [0.72, 0.74, 0.78, 1])
        .setMetallicFactor(0.9)
        .setRoughnessFactor(n === 'foil_silver' ? 0.32 : 0.4);
    if (n === 'TESS') m.setMetallicFactor(0.1).setRoughnessFactor(0.45);
  }
}
for (const me of r.listMeshes())
  for (const p of me.listPrimitives())
    for (const s of ['TANGENT', 'TEXCOORD_1', 'COLOR_0', 'TEXCOORD_2'])
      if (p.getAttribute(s) && !(s === 'COLOR_0' && modo !== 'carro')) p.setAttribute(s, null);
await doc.transform(dequantize(), dedup(), flatten(), prune());
for (const n of r.listNodes())
  console.log(
    'no',
    n.getName(),
    n.getParentNode()?.getName() ?? '-',
    n
      .getMesh()
      ?.listPrimitives()
      .map((p) => p.getMaterial()?.getName())
      .join('|') ?? '',
  );
if (process.env.SO) process.exit(0);
// Rodas ficam separadas: `join` só junta o que não tem nome reservado.
const roda = (n) => modo === 'carro' && rodas.has(n);
const rodas = new Set();
for (const e of r.listExtensionsUsed()) if (e.extensionName === 'KHR_draco_mesh_compression') e.dispose();
if (modo === 'carro') {
  // Cada roda vira um nó só (roda, pneu e disco), com o eixo na origem do nó.
  const { getBounds } = await import('@gltf-transform/functions');
  const cena = r.listScenes()[0];
  const grupos = {};
  const centros = Object.fromEntries(
    r
      .listNodes()
      .filter((n) => /Wheel.*Rim$/.test(n.getName()))
      .map((n) => {
        const b = getBounds(n);
        return [n.getName().slice(5, -3), b.min.map((c, i) => (c + b.max[i]) / 2)];
      }),
  );
  for (const n of r.listNodes()) {
    const mats =
      n
        .getMesh()
        ?.listPrimitives()
        .map((p) => p.getMaterial()?.getName())
        .join() ?? '';
    if (!/Rim1|Disc|Tireside/.test(mats)) continue;
    const b = getBounds(n);
    const c = b.min.map((x, i) => (x + b.max[i]) / 2);
    const [id, o] = Object.entries(centros).sort(
      (p, q) => Math.hypot(...p[1].map((x, i) => x - c[i])) - Math.hypot(...q[1].map((x, i) => x - c[i])),
    )[0];
    const g = (grupos[id] ??= (() => {
      const x = doc.createNode('Roda' + id).setTranslation(o);
      cena.addChild(x);
      return x;
    })());
    const m = n.getWorldMatrix();
    m[12] -= o[0];
    m[13] -= o[1];
    m[14] -= o[2];
    g.addChild(n);
    n.setMatrix(m);
    rodas.add(n);
  }
  console.log('rodas', JSON.stringify(centros));
}
await doc.transform(
  join({ filter: (n) => !roda(n) }),
  weld(),
  simplify({ simplifier: MeshoptSimplifier, ratio: +ratio, error: +erro }),
  prune(),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [+lado, +lado], quality: 82 }),
  dedup(),
  meshopt({ encoder: MeshoptEncoder, level: 'high' }),
);
await io.write(para, doc);
let t = 0,
  d = 0;
for (const n of r.listNodes())
  for (const p of n.getMesh()?.listPrimitives() ?? []) {
    d++;
    t += p.getIndices().getCount() / 3;
  }
console.log(
  'final',
  statSync(para).size >> 10,
  'KB',
  t,
  'tri',
  d,
  'desenhos',
  r
    .listExtensionsUsed()
    .map((e) => e.extensionName)
    .join(' '),
);
```
