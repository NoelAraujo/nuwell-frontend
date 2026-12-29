import { T } from '../three.js';

// Modelos baixados pelas peças. São abertos antes de a cena ser montada, porque as peças se constroem sem espera.
// Cada um é um arquivo próprio no build e só é baixado quando algum objeto o usa.
const prontos = new Map();
const pedidos = new Map();

async function abrirGlb({ default: base64 }) {
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import('three/addons/loaders/GLTFLoader.js'),
    import('three/addons/libs/meshopt_decoder.module.js'),
  ]);
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes.buffer, '')).scene;
}
async function abrirTextura({ cor, relevo }) {
  const abrir = async (url) => {
    const textura = await new T.TextureLoader().loadAsync(url);
    textura.wrapS = textura.wrapT = T.RepeatWrapping;
    textura.anisotropy = 8;
    return textura;
  };
  const [map, normalMap] = await Promise.all([cor && abrir(cor), relevo && abrir(relevo)]);
  if (map) map.colorSpace = T.SRGBColorSpace;
  return { ...(map && { map }), ...(normalMap && { normalMap }) };
}
const ABRIR = {
  carro: () => import('./carro.js').then(abrirGlb),
  satelite: () => import('./satelite.js').then(abrirGlb),
  madeira: () => import('./madeira.js').then(abrirTextura),
  compensado: () => import('./compensado.js').then(abrirTextura),
  asfalto: () => import('./asfalto.js').then(abrirTextura),
  grama: () => import('./grama.js').then(abrirTextura),
  terra: () => import('./terra.js').then(abrirTextura),
};

/** Devolve null se o modelo já está aberto. Uma falha não fica guardada: a próxima chamada tenta de novo. */
function prepararModelo(nome) {
  if (prontos.has(nome)) return null;
  if (!pedidos.has(nome)) {
    const pedido = ABRIR[nome]()
      .then((modelo) => void prontos.set(nome, modelo))
      .finally(() => pedidos.delete(nome));
    pedidos.set(nome, pedido);
  }
  return pedidos.get(nome);
}
/** No Node (o harness confere medidas e parâmetros) não há como abrir texturas: um substituto basta. */
const semNavegador = typeof document === 'undefined' && typeof process !== 'undefined';
function substituto(nome) {
  if (nome !== 'carro' && nome !== 'satelite') return {};
  return new T.Group().add(new T.Mesh(new T.BoxGeometry(60, 26, 20), new T.MeshStandardMaterial()));
}
function modeloPronto(nome) {
  const modelo = prontos.get(nome) ?? (semNavegador ? substituto(nome) : undefined);
  if (!modelo) throw new Error(`cena 3D: o modelo "${nome}" não foi aberto antes da montagem`);
  return modelo;
}

/** Texturas de um material, repetidas `x` por `y` vezes. */
function texturasDe(nome, x = 1, y = 1) {
  const copias = Object.entries(modeloPronto(nome)).map(([mapa, textura]) => {
    const copia = textura.clone();
    copia.repeat.set(x, y);
    return [mapa, copia];
  });
  return Object.fromEntries(copias);
}

/** Cópia para uma peça: geometria e texturas são as mesmas; os materiais são próprios, porque o foco os esmaece. */
function copiaDoModelo(nome, ajustar) {
  const copia = modeloPronto(nome).clone(true);
  copia.traverse((parte) => {
    if (!parte.isMesh) return;
    parte.material = parte.material.clone();
    parte.castShadow = !parte.material.transparent;
    parte.receiveShadow = true;
    ajustar?.(parte.material, parte);
  });
  return copia;
}

export { copiaDoModelo, modeloPronto, prepararModelo, texturasDe };
