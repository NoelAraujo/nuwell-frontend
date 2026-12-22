// Fundos prontos das camadas, pintados em uma folha de 400 × 400. São versões enxutas dos mapas do mockup.

const LADO = 400;
const VERDES = ['#aad687', '#99cd80', '#84c47a', '#70ba73', '#57ae70', '#459f6b', '#378e65', '#287e5b', '#1d7056'];
const CAMADAS_DA_ROCHA = ['#f5ad68', '#e98851', '#d56a45', '#bf5338'];
const RIO = 'M165 -25C80 100 325 64 234 165S52 236 148 307 240 344 212 430';
const MORRO = 'M-115 -30Q-110 -110 -28 -125C56 -135 124 -72 116 12S32 88 -6 121-156 86-130 29Z';

function morro(ctx, x, y, escala) {
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgb(234 255 198 / .65)';
  VERDES.forEach((cor, i) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(escala * (1 - i * 0.099), escala * (1 - i * 0.099));
    ctx.lineWidth = 1.2 / (escala * (1 - i * 0.099));
    ctx.fillStyle = cor;
    const contorno = new Path2D(MORRO);
    ctx.fill(contorno);
    ctx.stroke(contorno);
    ctx.restore();
  });
}

function relevo(ctx) {
  ctx.fillStyle = '#cde59a';
  ctx.fillRect(0, 0, LADO, LADO);
  for (const [x, y, e] of [
    [22, 90, 1.19],
    [366, 312, 1.45],
    [45, 390, 0.76],
    [359, 5, 0.74],
  ])
    morro(ctx, x, y, e);
  ctx.lineCap = 'round';
  for (const [largura, cor] of [
    [39, '#ecf3be'],
    [27, '#43b8e6'],
    [2, '#bdecff'],
  ]) {
    ctx.lineWidth = largura;
    ctx.strokeStyle = cor;
    ctx.stroke(new Path2D(RIO));
  }
}

function agua(ctx) {
  ctx.fillStyle = '#79d9ef';
  ctx.fillRect(0, 0, LADO, LADO);
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = '#aff6ff';
  for (let i = 0; i < 33; i++) {
    const y = i * 16 - 80;
    ctx.fillStyle = `hsl(${191 + i * 0.7} 76% ${71 - i * 1.05}%)`;
    const onda = new Path2D(`M-5 ${y}q100 -70 200 0t220 0v100H-5Z`);
    ctx.fill(onda);
    ctx.stroke(onda);
  }
}

function rocha(ctx) {
  ctx.fillStyle = '#ffce90';
  ctx.fillRect(0, 0, LADO, LADO);
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#ffe1a9';
  for (let i = 0; i < 18; i++) {
    const y = i * 26 - 60;
    ctx.fillStyle = CAMADAS_DA_ROCHA[i % CAMADAS_DA_ROCHA.length];
    const estrato = new Path2D(`M-5 ${y}l90 27 40 -11 104 39 88 -30 100 18v80H-5Z`);
    ctx.fill(estrato);
    ctx.stroke(estrato);
  }
}

export const MAPAS = { relevo, agua, rocha };
