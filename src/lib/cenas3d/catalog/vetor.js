import { T } from '../three.js';

/**
 * Vetor do bloco `movimento` em 3D: haste em degradê que sai do corpo, ponta cônica e a letra numa pílula que
 * encara a câmera. Componentes são tracejadas. O equivalente plano está em blocos/movimento/Movimento.svelte.
 */
const FONTE = "KaTeX_Math, 'Latin Modern Math', 'Cambria Math', serif";
const RAIO = 1.5;
const PILULA = 14;

/** Listras ao longo da haste. Uma textura por vetor, porque a repetição acompanha o comprimento. */
function tracos() {
  const dados = new Uint8Array(4 * 16);
  for (let i = 0; i < 16; i++) dados.fill(i < 10 ? 255 : 0, i * 4, i * 4 + 4);
  const textura = new T.DataTexture(dados, 1, 16);
  textura.wrapS = textura.wrapT = T.RepeatWrapping;
  textura.magFilter = T.LinearFilter;
  textura.needsUpdate = true;
  return textura;
}

function pilula(k, letra, indice, cor) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const pintar = () => {
    ctx.clearRect(0, 0, 128, 128);
    ctx.fillStyle = cor;
    ctx.beginPath();
    ctx.arc(64, 64, 61, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'alphabetic';
    const grande = `italic 82px ${FONTE}`;
    const pequena = `italic 54px ${FONTE}`;
    ctx.font = grande;
    const l1 = ctx.measureText(letra).width;
    ctx.font = pequena;
    const l2 = indice ? ctx.measureText(indice).width : 0;
    const x = 64 - (l1 + l2) / 2;
    const y = letra === letra.toUpperCase() ? 92 : 84;
    ctx.font = grande;
    ctx.fillText(letra, x, y - (indice ? 6 : 0));
    ctx.font = pequena;
    if (indice) ctx.fillText(indice, x + l1 + 1, y + 10);
    map.needsUpdate = true;
  };
  pintar();
  // A fonte matemática chega depois; até lá vale a serifada do sistema.
  document.fonts?.load?.(`italic 82px KaTeX_Math`).then(pintar, () => {});
  const no = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false }));
  no.renderOrder = 31;
  no.layers.enable(5);
  no.raycast = () => {};
  k.root.add(no);
  return no;
}

const comFrente = new WeakSet();
/**
 * Zera a profundidade antes dos vetores: eles ficam sempre à frente da cena, mas continuam se ocultando entre si.
 * Sem isso a haste aparece por dentro da ponta.
 */
function abrirFrente(k) {
  if (comFrente.has(k)) return;
  comFrente.add(k);
  const marco = new T.Mesh(
    new T.PlaneGeometry(0.01, 0.01),
    new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false, transparent: true }),
  );
  marco.renderOrder = 19;
  marco.frustumCulled = false;
  marco.raycast = () => {};
  marco.onBeforeRender = (renderer) => {
    renderer.state.buffers.depth.setMask(true);
    renderer.clearDepth();
  };
  k.root.add(marco);
}

/** `.place(origem, vetor, empurrar?)`: some e encolhe junto com o módulo, sem inverter de repente. */
export function criarVetor(k, letra, cor, { indice = '', componente = false, rotulo = true } = {}) {
  const r = componente ? RAIO * 0.72 : RAIO;
  abrirFrente(k);
  const no = k.group();
  const geometria = new T.CylinderGeometry(r, r, 1, 18, 8, true).translate(0, 0.5, 0);
  const cores = new Float32Array(geometria.attributes.position.count * 4);
  for (let i = 0; i < geometria.attributes.position.count; i++) {
    const h = geometria.attributes.position.getY(i);
    const inicio = componente ? 0.24 : 0.14;
    cores.set([1, 1, 1, h < 0.55 ? inicio + ((0.78 - inicio) * h) / 0.55 : 0.78 + ((h - 0.55) / 0.45) * 0.22], i * 4);
  }
  geometria.setAttribute('color', new T.BufferAttribute(cores, 4)).rotateX(Math.PI / 2);
  const luz = {
    color: cor,
    emissive: cor,
    emissiveIntensity: 0.32,
    roughness: 0.5,
    metalness: 0,
    // Sempre à vista, como no desenho plano: a força sai do centro do corpo mesmo apontando para dentro da rampa.
    transparent: true,
  };
  const listras = componente ? tracos() : null;
  const haste = new T.Mesh(geometria, new T.MeshStandardMaterial({ ...luz, vertexColors: true, alphaMap: listras }));
  const ponta = new T.Mesh(
    new T.ConeGeometry(r * 2.7, 9, 28).translate(0, 4.5, 0).rotateX(Math.PI / 2),
    new T.MeshStandardMaterial(luz),
  );
  for (const parte of [haste, ponta]) {
    parte.renderOrder = 20;
    no.add(parte);
  }
  const selo = rotulo ? pilula(k, letra, indice, cor) : null;
  const direcao = new T.Vector3();
  const cima = new T.Vector3(0, 0, 1);
  return {
    place(origem, vetor, empurrar = [0, 0, 0]) {
      const c = Math.hypot(...vetor);
      no.visible = c > 1;
      if (selo) selo.visible = no.visible;
      if (!no.visible) return;
      const cabeca = Math.min(9, c * 0.5);
      const porte = Math.min(1, (c - 1) / 10);
      direcao.set(...vetor).divideScalar(c);
      no.position.set(...origem);
      no.quaternion.setFromUnitVectors(cima, direcao);
      haste.scale.set(1, 1, c - cabeca);
      if (listras) listras.repeat.set(1, Math.max(1, Math.round((c - cabeca) / 6)));
      ponta.scale.setScalar(cabeca / 9);
      ponta.position.z = c - cabeca;
      if (!selo) return;
      const d = c + 9.5 * porte;
      selo.position.set(...origem.map((o, i) => o + (vetor[i] / c) * d + empurrar[i]));
      selo.scale.setScalar(Math.max(0.01, PILULA * porte));
    },
  };
}
