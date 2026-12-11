/** GLB pequeno gerado localmente, sem licença ou download de modelo externo. */
export function glbFixture(patch = {}, binExtra = 0) {
  const pos = new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0, 0.5, 0]);
  const doc = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    materials: [
      {
        doubleSided: true,
        pbrMetallicRoughness: { baseColorFactor: [0.1, 0.55, 0.8, 1], metallicFactor: 0, roughnessFactor: 0.6 },
      },
    ],
    buffers: [{ byteLength: pos.byteLength + binExtra }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pos.byteLength }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [-0.5, -0.5, 0], max: [0.5, 0.5, 0] },
    ],
    ...patch,
  };
  const json = Buffer.from(JSON.stringify(doc));
  const n = Math.ceil(json.length / 4) * 4;
  const binN = Math.ceil((pos.byteLength + binExtra) / 4) * 4;
  const out = Buffer.alloc(12 + 8 + n + 8 + binN);
  out.writeUInt32LE(0x46546c67);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(n, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  out.fill(0x20, 20, 20 + n);
  json.copy(out, 20);
  out.writeUInt32LE(binN, 20 + n);
  out.writeUInt32LE(0x004e4942, 24 + n);
  Buffer.from(pos.buffer).copy(out, 28 + n);
  return out;
}

/**
 * GLB com uma animação de rotação de verdade e uma animação sem canal — o formato que o FBX do
 * Unity/Mixamo gera ("Take 001" vazio). Prova que o clipe vazio é descartado e que o clipe real
 * move o modelo, sem baixar nenhum modelo externo.
 */
export function glbAnimadoFixture({ nomeClipe = 'Girar', nomeVazio = 'Vazio', vazioPrimeiro = false } = {}) {
  const pos = new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0, 0.5, 0]);
  const tempos = new Float32Array([0, 1]);
  // Repouso e meia-volta em Y (90°): a interpolação LINEAR de quaternion do glTF gira o nó.
  const giro = new Float32Array([0, 0, 0, 1, 0, Math.SQRT1_2, 0, Math.SQRT1_2]);
  const deslocTempos = pos.byteLength;
  const deslocGiro = deslocTempos + tempos.byteLength;
  const bin = Buffer.alloc(deslocGiro + giro.byteLength);
  Buffer.from(pos.buffer, pos.byteOffset, pos.byteLength).copy(bin, 0);
  Buffer.from(tempos.buffer, tempos.byteOffset, tempos.byteLength).copy(bin, deslocTempos);
  Buffer.from(giro.buffer, giro.byteOffset, giro.byteLength).copy(bin, deslocGiro);

  const animacoes = [
    {
      name: nomeClipe,
      channels: [{ sampler: 0, target: { node: 0, path: 'rotation' } }],
      samplers: [{ input: 1, output: 2, interpolation: 'LINEAR' }],
    },
    { name: nomeVazio, channels: [], samplers: [] },
  ];
  if (vazioPrimeiro) animacoes.reverse();

  const doc = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    materials: [
      {
        doubleSided: true,
        pbrMetallicRoughness: { baseColorFactor: [0.1, 0.55, 0.8, 1], metallicFactor: 0, roughnessFactor: 0.6 },
      },
    ],
    buffers: [{ byteLength: bin.byteLength }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: pos.byteLength, target: 34962 },
      { buffer: 0, byteOffset: deslocTempos, byteLength: tempos.byteLength },
      { buffer: 0, byteOffset: deslocGiro, byteLength: giro.byteLength },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [-0.5, -0.5, 0], max: [0.5, 0.5, 0] },
      { bufferView: 1, componentType: 5126, count: 2, type: 'SCALAR', min: [0], max: [1] },
      { bufferView: 2, componentType: 5126, count: 2, type: 'VEC4' },
    ],
    animations: animacoes,
  };

  const json = Buffer.from(JSON.stringify(doc));
  const n = Math.ceil(json.length / 4) * 4;
  const binN = Math.ceil(bin.byteLength / 4) * 4;
  const out = Buffer.alloc(12 + 8 + n + 8 + binN);
  out.writeUInt32LE(0x46546c67);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(n, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  out.fill(0x20, 20, 20 + n);
  json.copy(out, 20);
  out.writeUInt32LE(binN, 20 + n);
  out.writeUInt32LE(0x004e4942, 24 + n);
  bin.copy(out, 28 + n);
  return out;
}
