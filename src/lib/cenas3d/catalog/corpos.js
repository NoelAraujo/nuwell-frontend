import { T } from '../three.js';
import { copiaDoModelo, modeloPronto, prepararModelo } from '../modelos/carregar.js';
import * as esculpido from './esculpidos.js';

/**
 * Corpos do bloco `movimento` em 3D. Cada um nasce virado para +X, com o centro na origem do grupo.
 * `apoio`: do centro ao chão. `rolar(s)`: gira rodas, bola e patas conforme a distância percorrida.
 */
export const COR_NATURAL = '#2f69d2';
/** Na cor padrão do bloco cada objeto tem a sua cor de verdade; outra cor pinta a carroceria, os gomos, a borracha… */
const tintaDe = (cor) => (cor.toLowerCase() === COR_NATURAL ? undefined : cor);

/** Deixa um corpo de base em z = 0 com o centro na origem. */
function centrar(to, { no, rolar }, apoio) {
  no.position.z -= apoio;
  to.add(no);
  return { apoio, rolar };
}
/** Modelo em Y para cima e frente em +Z, no tamanho pedido e centrado na origem de `to`. */
function vestir(to, modelo, comprimento, giro) {
  const eixo = new T.Group();
  eixo.rotation.set(Math.PI / 2, giro, 0);
  eixo.add(modelo);
  const pose = new T.Group();
  pose.add(eixo);
  pose.updateMatrixWorld(true);
  const caixa = new T.Box3().setFromObject(pose, true);
  const tamanho = caixa.getSize(new T.Vector3());
  const escala = comprimento / Math.max(tamanho.x, tamanho.y);
  pose.scale.setScalar(escala);
  pose.position.copy(caixa.getCenter(new T.Vector3())).multiplyScalar(-escala);
  to.add(pose);
  return { apoio: (tamanho.z * escala) / 2, escala };
}

const MODELOS = {
  esfera(k, to, cor) {
    const { material } = k.sphere(10, cor, { to });
    Object.assign(material, { roughness: 0.28, bumpMap: null, envMapIntensity: 0.7 });
    return { apoio: 10 };
  },
  bola: (k, to, cor) => centrar(to, esculpido.bola(tintaDe(cor)), 10),
  carrinho(k, to, cor) {
    const tinta = tintaDe(cor);
    const carro = copiaDoModelo('carro', (material) => {
      if (tinta && material.name.startsWith('Paint 1')) material.color.set(tinta);
    });
    const rodas = carro.children.filter((no) => no.name.startsWith('Roda'));
    const { apoio } = vestir(to, carro, 50, Math.PI / 2);
    // O eixo da roda é o X do modelo; o raio do pneu, na escala da cena, é 4,1.
    return { apoio, rolar: (s) => rodas.forEach((r) => (r.rotation.x = s / 4.1)) };
  },
  caixa: (k, to, cor) => centrar(to, esculpido.bloco(modeloPronto('madeira'), tintaDe(cor)), 9),
  foguete(k, to, cor, { impulso }) {
    const { no } = esculpido.foguete(tintaDe(cor));
    no.scale.setScalar(0.66);
    no.rotation.y = Math.PI / 2;
    no.position.x = -22;
    to.add(no);
    if (!impulso) return { apoio: 12 };
    const chama = k.cone(2.6, 14, '#f2762e', { to, at: [-28, 0, 0], axis: 'x', look: 'glow', opacity: 0.85 });
    chama.rotation.z = Math.PI;
    const miolo = k.cone(1.5, 8, '#ffe08a', { to, at: [-25, 0, 0], axis: 'x', look: 'glow' });
    miolo.rotation.z = Math.PI;
    return { apoio: 12, rolar: (s) => (chama.scale.x = 1 + 0.12 * Math.sin(s * 0.9) + 0.08 * Math.sin(s * 2.3)) };
  },
  satelite: (k, to) =>
    vestir(
      to,
      copiaDoModelo('satelite', (m) => m.color.multiplyScalar(0.78)),
      58,
      Math.PI / 2,
    ),
  disco: (k, to, cor) => centrar(to, esculpido.disco(tintaDe(cor)), 4),
  barata: (k, to) => centrar(to, esculpido.barata(), 5),
};
const PRECISA = { carrinho: 'carro', satelite: 'satelite', caixa: 'madeira' };

/** O que baixar antes de `criarCorpo`. Devolve null se nada falta. */
export const prepararCorpo = (tipo) => (PRECISA[tipo] ? prepararModelo(PRECISA[tipo]) : null);

export const NOMES_DOS_CORPOS = [
  ['esfera', 'Esfera'],
  ['bola', 'Bola'],
  ['carrinho', 'Carrinho'],
  ['barata', 'Barata'],
  ['foguete', 'Foguete'],
  ['caixa', 'Caixa'],
  ['satelite', 'Satélite'],
  ['disco', 'Disco'],
];

/** Cópia translúcida: só a casca aparece. Uma máscara grava antes a profundidade e esconde o que fica por dentro. */
function esmaecer(no, opacidade) {
  const partes = [];
  no.traverse((parte) => parte.isMesh && partes.push(parte));
  for (const parte of partes) {
    const mascara = new T.Mesh(parte.geometry, new T.MeshBasicMaterial({ colorWrite: false, transparent: true }));
    mascara.renderOrder = 1;
    parte.add(mascara);
    parte.castShadow = false;
    parte.renderOrder = 2;
    Object.assign(parte.material, { transparent: true, opacity: opacidade, depthWrite: false });
  }
}

export function criarCorpo(k, tipo, cor, { impulso = false, fantasma = 0 } = {}) {
  const no = k.group();
  const { apoio, rolar = () => {} } = MODELOS[tipo](k, no, cor, { impulso });
  if (fantasma) esmaecer(no, fantasma);
  return { no, apoio, rolar };
}
