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
