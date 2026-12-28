// Liga as peças: terminais de peças diferentes (ou da mesma) a até `tolerance` mm formam o mesmo nó.
// Puro (sem DOM, sem Three.js). Ver CONTRATO.md.
//
// `links: [[terminal, …], …]` liga terminais por dentro da peça (tiras da protoboard). Peça sem elementos e com
// `links` é uma placa: seus terminais são furos, e um nó feito só de furos não existe (fica fora de `nets`).

export function connect(pieces, { tolerance = 6 } = {}) {
  const points = [],
    index = new Map();
  for (const piece of pieces) {
    const holes = piece.links && !piece.elements?.length;
    for (const [name, at] of Object.entries(piece.terminals ?? {})) {
      const label = `${piece.id}.${name}`;
      const linked = holes && piece.links.some((group) => group.includes(name));
      index.set(label, points.length);
      points.push({ label, at, hole: !!linked });
    }
  }

  const parent = points.map((_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  // Ordenado em x: só compara vizinhos dentro da tolerância.
  const order = points.map((_, i) => i).sort((a, b) => points[a].at[0] - points[b].at[0]);
  for (let i = 0; i < order.length; i += 1) {
    const a = points[order[i]].at;
    for (let j = i + 1; j < order.length; j += 1) {
      const b = points[order[j]].at;
      if (b[0] - a[0] > tolerance) break;
      if (Math.hypot(a[0] - b[0], a[1] - b[1], (a[2] ?? 0) - (b[2] ?? 0)) <= tolerance) {
        parent[find(order[i])] = find(order[j]);
      }
    }
  }

  for (const piece of pieces)
    for (const group of piece.links ?? []) {
      const members = group.map((name) => index.get(`${piece.id}.${name}`)).filter((i) => i !== undefined);
      for (let i = 1; i < members.length; i += 1) parent[find(members[i])] = find(members[0]);
    }

  let count = 0;
  const ids = new Map();
  const nets = {};
  points.forEach((point, i) => {
    if (!point.hole && !ids.has(find(i))) ids.set(find(i), count++);
  });
  points.forEach((point, i) => {
    const id = ids.get(find(i));
    if (id !== undefined) nets[point.label] = id;
  });

  const internal = new Map();
  const elements = [];
  for (const piece of pieces) {
    for (const el of piece.elements ?? []) {
      const nodes = el.nodes.map((node) => {
        if (Object.hasOwn(piece.terminals ?? {}, node)) return nets[`${piece.id}.${node}`];
        const key = `${piece.id}:${node}`;
        if (!internal.has(key)) internal.set(key, count++);
        return internal.get(key);
      });
      const out = { ...el, key: `${piece.id}:${el.id}`, nodes };
      if (el.controlledBy !== undefined) out.controlledBy = `${piece.id}:${el.controlledBy}`;
      if (el.supply !== undefined) out.supply = `${piece.id}:${el.supply}`;
      elements.push(out);
    }
  }
  return { elements, nets, count };
}
