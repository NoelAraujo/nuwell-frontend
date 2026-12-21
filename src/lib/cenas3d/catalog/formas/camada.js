import { num } from '../kit.js';
import { pintarDesenho } from '../../desenho.js';
import { imagemPronta } from '../../imagens.js';
import { MAPAS } from './mapas.js';

const LADO_MAXIMO = 1280;
const MAXIMO_NO_CACHE = 12;
/** Cor da lateral de cada mapa, para a espessura combinar com a folha. */
const LATERAL = { relevo: '#5f9e58', agua: '#2f86b6', rocha: '#bf5338' };
const FUNDOS = [
  ['transparente', 'Transparente'],
  ['cor', 'Cor lisa'],
  ['imagem', 'Imagem do projeto'],
  ['relevo', 'Mapa de relevo'],
  ['agua', 'Mapa de água'],
  ['rocha', 'Mapa de rocha'],
];
const ENCAIXES = [
  ['cobrir', 'Cobrir a folha (pode cortar)'],
  ['conter', 'Caber inteira (pode sobrar borda)'],
  ['esticar', 'Esticar até as bordas'],
];

/** Uma imagem embutida (data URL) tem megabytes: no cache basta o tamanho e o fim dela. */
const identidade = (url = '') => (url.length > 200 ? `${url.length}:${url.slice(-48)}` : url);

// Pintar a folha custa mais do que montar a peça, e a peça é montada a cada quadro de uma transição.
const pintadas = new Map();

function lembrar(chave, pintar) {
  if (!pintadas.has(chave)) {
    if (pintadas.size >= MAXIMO_NO_CACHE) pintadas.delete(pintadas.keys().next().value);
    pintadas.set(chave, pintar());
  }
  return pintadas.get(chave);
}

function encaixar(ctx, imagem, W, H, encaixe) {
  const [iw, ih] = [imagem.naturalWidth || imagem.width, imagem.naturalHeight || imagem.height];
  if (encaixe === 'esticar') return ctx.drawImage(imagem, 0, 0, W, H);
  const escala = (encaixe === 'cobrir' ? Math.max : Math.min)(W / iw, H / ih);
  ctx.drawImage(imagem, (W - iw * escala) / 2, (H - ih * escala) / 2, iw * escala, ih * escala);
}

function pintarFundo(ctx, W, H, { fundo, encaixe, cor }, imagem) {
  if (fundo === 'imagem' && imagem) return encaixar(ctx, imagem, W, H, encaixe);
  if (fundo === 'cor' || fundo === 'imagem') {
    ctx.fillStyle = cor;
    return ctx.fillRect(0, 0, W, H);
  }
  const mapa = MAPAS[fundo];
  if (!mapa) return;
  const escala = Math.max(W, H) / 400;
  ctx.save();
  ctx.translate((W - 400 * escala) / 2, (H - 400 * escala) / 2);
  ctx.scale(escala, escala);
  mapa(ctx);
  ctx.restore();
}

/** A folha pintada: fundo, depois o desenho, esticados juntos até as bordas. */
function folha(v, o) {
  const proporcao = v.largura / v.comprimento;
  const [W, H] =
    proporcao >= 1
      ? [LADO_MAXIMO, Math.round(LADO_MAXIMO / proporcao)]
      : [Math.round(LADO_MAXIMO * proporcao), LADO_MAXIMO];
  const imagem = v.fundo === 'imagem' && o.imagem ? imagemPronta(o.imagem) : undefined;
  const desenho = o.desenho ?? [];
  const chave = [W, H, v.fundo, v.encaixe, o.color, identidade(o.imagem), !!imagem, JSON.stringify(desenho)].join('|');
  return lembrar(chave, () => {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [W, H];
    const ctx = canvas.getContext('2d');
    pintarFundo(ctx, W, H, { fundo: v.fundo, encaixe: v.encaixe, cor: o.color }, imagem);
    if (desenho.length) {
      ctx.save();
      ctx.scale(1, H / W);
      pintarDesenho(ctx, desenho, W);
      ctx.restore();
    }
    return canvas;
  });
}

function materialDaFace(T, canvas, { transparente, opacidade }) {
  const mapa = new T.CanvasTexture(canvas);
  mapa.colorSpace = T.SRGBColorSpace;
  mapa.anisotropy = 16;
  const translucida = transparente || opacidade < 1;
  return new T.MeshBasicMaterial({
    map: mapa,
    side: T.DoubleSide,
    transparent: translucida,
    opacity: opacidade,
    depthWrite: !translucida,
    alphaTest: transparente ? 0.004 : 0,
  });
}

function contorno(k, [w, l], z, cor) {
  const [x, y] = [w / 2, l / 2];
  const ponto = (px, py) => [px, py, z];
  const linha = k.line([ponto(-x, -y), ponto(x, -y), ponto(x, y), ponto(-x, y), ponto(-x, -y)], cor, { opacity: 0.45 });
  linha.raycast = () => {};
}

export default {
  id: 'for-camada',
  name: 'Camada',
  words: 'camada folha placa plano papel mapa imagem desenho fundo vista explodida terreno slide',
  icon: 'M12 3l9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5',
  color: '#dfe8f7',
  size: 80,
  params: [
    { key: 'largura', label: 'Largura', unit: 'cm', min: 40, max: 600, step: 5, value: 240 },
    { key: 'comprimento', label: 'Comprimento', unit: 'cm', min: 40, max: 600, step: 5, value: 240 },
    { key: 'fundo', label: 'Fundo', value: 'cor', options: FUNDOS },
    {
      key: 'encaixe',
      label: 'Encaixe da imagem',
      value: 'cobrir',
      options: ENCAIXES,
      when: (v) => v.fundo === 'imagem',
    },
    {
      key: 'espessura',
      label: 'Espessura',
      unit: 'cm',
      min: 0,
      max: 40,
      step: 1,
      value: 4,
      when: (v) => v.fundo !== 'transparente',
    },
    { key: 'opacidade', label: 'Opacidade', unit: '%', min: 0, max: 100, step: 1, value: 100 },
    { key: 'elevacao', label: 'Afastar das outras camadas', unit: 'cm', min: 0, max: 400, step: 1, value: 0 },
  ],
  readings: ({ largura, comprimento }) => [['Área da folha', `${num(largura * comprimento)} cm²`]],
  model:
    'Folha plana com fundo, desenho e imagem opcionais. Os mapas são ilustrações, sem escala. Empilhe camadas e use "Afastar" em etapas diferentes para a vista explodida.',
  build(k, v, o) {
    const { T } = k;
    const transparente = v.fundo === 'transparente';
    const espessura = transparente ? 0 : v.espessura;
    const opcoes = { transparente, opacidade: v.opacidade / 100 };
    const face = materialDaFace(T, folha(v, o), opcoes);
    const centro = v.elevacao + espessura / 2;
    let malha;
    if (espessura < 0.5) malha = new T.Mesh(new T.PlaneGeometry(v.largura, v.comprimento), face);
    else {
      const corLateral = new T.Color(LATERAL[v.fundo] ?? o.color).multiplyScalar(0.85);
      const lateral = new T.MeshStandardMaterial({
        color: corLateral,
        roughness: 0.7,
        transparent: opcoes.opacidade < 1,
        opacity: opcoes.opacidade,
        depthWrite: opcoes.opacidade >= 1,
      });
      malha = new T.Mesh(new T.BoxGeometry(v.largura, v.comprimento, espessura), [
        lateral,
        lateral,
        lateral,
        lateral,
        face,
        lateral,
      ]);
    }
    malha.position.set(0, 0, espessura < 0.5 ? v.elevacao + 0.01 : centro);
    k.root.add(malha);
    if (transparente) contorno(k, [v.largura, v.comprimento], v.elevacao + 0.02, o.color);
  },
};
