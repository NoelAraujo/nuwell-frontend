// Desenho 2D de uma camada. A cena 3D e o editor pintam com a mesma função, sem esperar imagem carregar.

const LADO_DA_FOLHA = 400;
const PASSOS = 120;
const LARGURA_DO_TRACO = 4;
const QUADRADO = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
const TRIANGULO = [
  [0.5, 0],
  [1, 1],
  [0, 1],
];

const pares = (lista = []) =>
  Array.from({ length: Math.floor(lista.length / 2) }, (_, i) => lista.slice(2 * i, 2 * i + 2));
const elipse = () =>
  Array.from({ length: PASSOS }, (_, i) => {
    const t = (2 * Math.PI * i) / PASSOS;
    return [0.5 + 0.5 * Math.cos(t), 0.5 + 0.5 * Math.sin(t)];
  });

/** Pontos a distâncias iguais no parâmetro, para a ondulação não depender do número de vértices. */
function refinar(vertices, fechado) {
  const trechos = fechado ? vertices.length : vertices.length - 1;
  return Array.from({ length: fechado ? PASSOS : PASSOS + 1 }, (_, i) => {
    const u = (i * trechos) / PASSOS;
    const n = Math.min(Math.floor(u), trechos - 1);
    const [a, b] = [vertices[n], vertices[(n + 1) % vertices.length]];
    return [a[0] + (b[0] - a[0]) * (u - n), a[1] + (b[1] - a[1]) * (u - n)];
  });
}
function ondular(pontos, intensidade) {
  return pontos.map(([a, b], i) => {
    const t = (2 * Math.PI * i) / PASSOS;
    const onda = 0.55 * Math.sin(3 * t) + 0.35 * Math.sin(5 * t) + 0.25 * Math.sin(2 * t);
    const f = 1 + 0.0032 * intensidade * onda;
    return [0.5 + (a - 0.5) * f, 0.5 + (b - 0.5) * f];
  });
}

function contornoDoItem(item) {
  const { tipo, x, y, w, h, organico = 0 } = item;
  if (tipo === 'texto') return null;
  const fechado = tipo !== 'traco';
  let pontos = { retangulo: () => QUADRADO, triangulo: () => TRIANGULO, elipse, traco: () => pares(item.pontos) }[
    tipo
  ]();
  if (organico && pontos.length > 1) pontos = ondular(tipo === 'elipse' ? pontos : refinar(pontos, fechado), organico);
  return { fechado, pontos: pontos.map(([u, v]) => [x + u * w, y + v * h]) };
}

function pintarItem(ctx, item) {
  const { cor, opacidade = 100, suave = 0 } = item;
  ctx.globalAlpha *= opacidade / 100;
  // O filtro mede em pixels do canvas, não na unidade da folha.
  if (suave) ctx.filter = `blur(${suave * ctx.getTransform().a}px)`;
  ctx.fillStyle = ctx.strokeStyle = cor;
  const contorno = contornoDoItem(item);
  if (!contorno) {
    ctx.font = `600 ${item.h * 0.85}px system-ui, sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.fillText(item.texto ?? '', item.x, item.y + item.h / 2, item.w);
    return;
  }
  ctx.beginPath();
  for (const [x, y] of contorno.pontos) ctx.lineTo(x, y);
  if (contorno.fechado) {
    ctx.closePath();
    ctx.fill();
    return;
  }
  ctx.lineWidth = LARGURA_DO_TRACO;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.stroke();
}

function pintarDesenho(ctx, itens, lado) {
  ctx.save();
  ctx.scale(lado / LADO_DA_FOLHA, lado / LADO_DA_FOLHA);
  for (const item of itens) {
    ctx.save();
    pintarItem(ctx, item);
    ctx.restore();
  }
  ctx.restore();
}

export { LADO_DA_FOLHA, contornoDoItem, pintarDesenho };
