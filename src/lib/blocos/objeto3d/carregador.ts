/** Importado sob demanda. Nenhum acesso de recursos do modelo à rede externa. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { EstatisticasGlb } from './validarGlb';

const caminhoDeDecodificadores = (subpasta = '') => `${import.meta.env.BASE_URL}decoders/${subpasta}`;

function materiaisDe(objeto: THREE.Object3D): THREE.Material[] {
  const { material } = objeto as THREE.Mesh;
  return Array.isArray(material) ? material : material ? [material] : [];
}

function texturasDe(material: THREE.Material): THREE.Texture[] {
  return Object.values(material).filter((valor): valor is THREE.Texture => valor instanceof THREE.Texture);
}

export function descartarModelo(raiz: THREE.Object3D) {
  const geometrias = new Set<THREE.BufferGeometry>(),
    materiais = new Set<THREE.Material>(),
    texturas = new Set<THREE.Texture>();
  raiz.traverse((objeto) => {
    const { geometry } = objeto as THREE.Mesh;
    if (geometry) geometrias.add(geometry);
    for (const material of materiaisDe(objeto)) {
      materiais.add(material);
      texturasDe(material).forEach((textura) => texturas.add(textura));
    }
    if (objeto instanceof THREE.SkinnedMesh) objeto.skeleton.dispose();
  });
  geometrias.forEach((geometria) => geometria.dispose());
  materiais.forEach((material) => material.dispose());
  texturas.forEach((textura) => {
    textura.dispose();
    if (typeof ImageBitmap !== 'undefined' && textura.image instanceof ImageBitmap) textura.image.close();
  });
  raiz.clear();
}

/** Só `blob:`, `data:` e os decodificadores locais fixos; o JSON já validado não contém URIs externas. */
function restringirARecursosLocais(manager: THREE.LoadingManager, decoders?: Record<string, string>) {
  manager.setURLModifier((url) => {
    if (url.startsWith('blob:') || url.startsWith('data:')) return url;
    const base = new URL(caminhoDeDecodificadores(), location.href).href;
    const absoluto = new URL(url, location.href).href;
    if (absoluto.startsWith(base)) {
      if (!decoders) return url;
      const local = decoders[absoluto.slice(base.length)];
      if (local) return local;
    }
    throw new Error('O modelo tentou acessar um recurso externo.');
  });
}

/** Cada configuração devolve como se desfaz (ou nada, quando não há o que liberar). */
async function configurarDraco(loader: GLTFLoader, manager: THREE.LoadingManager): Promise<() => void> {
  const { DRACOLoader } = await import('three/addons/loaders/DRACOLoader.js');
  const draco = new DRACOLoader(manager).setDecoderPath(caminhoDeDecodificadores('draco/')).setWorkerLimit(1);
  loader.setDRACOLoader(draco);
  return () => draco.dispose();
}

async function configurarMeshopt(loader: GLTFLoader) {
  const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
  loader.setMeshoptDecoder(MeshoptDecoder);
}

async function configurarKtx2(
  loader: GLTFLoader,
  manager: THREE.LoadingManager,
  stats: EstatisticasGlb,
  renderer?: THREE.WebGLRenderer,
): Promise<() => void> {
  if (!renderer) throw new Error('WebGL necessário para decodificar as texturas KTX2.');
  const { KTX2Loader } = await import('three/addons/loaders/KTX2Loader.js');
  const basis = new KTX2Loader(manager)
    .setTranscoderPath(caminhoDeDecodificadores('basis/'))
    .setWorkerLimit(1)
    .detectSupport(renderer);
  // Texturas acima do máximo são transcodificadas em RGBA para permitir redução.
  if ((stats.texturaMaior ?? 0) > renderer.capabilities.maxTextureSize) desligarFormatosComprimidos(basis);
  loader.setKTX2Loader(basis);
  return () => basis.dispose();
}

function desligarFormatosComprimidos(basis: object) {
  const { workerConfig } = basis as { workerConfig: Record<string, boolean> };
  for (const formato of Object.keys(workerConfig)) workerConfig[formato] = false;
}

export async function decodificarGlb(
  blob: Blob,
  stats: EstatisticasGlb,
  signal: AbortSignal,
  renderer?: THREE.WebGLRenderer,
  decoders?: Record<string, string>,
) {
  signal.throwIfAborted();
  const manager = new THREE.LoadingManager();
  restringirARecursosLocais(manager, decoders);
  const loader = new GLTFLoader(manager);
  const descartes: (() => void)[] = [];
  let aoAbortar: (() => void) | undefined;
  try {
    if (stats.extensoes.includes('KHR_draco_mesh_compression')) descartes.push(await configurarDraco(loader, manager));
    if (stats.extensoes.includes('EXT_meshopt_compression')) await configurarMeshopt(loader);
    if (stats.extensoes.includes('KHR_texture_basisu'))
      descartes.push(await configurarKtx2(loader, manager, stats, renderer));
    signal.throwIfAborted();
    const bytes = await blob.arrayBuffer();
    signal.throwIfAborted();
    const leitura = loader.parseAsync(bytes, '').then((resultado) => {
      if (signal.aborted) {
        descartarModelo(resultado.scene);
        signal.throwIfAborted();
      }
      return resultado;
    });
    const cancelado = new Promise<never>((_resolve, rejeitar) => {
      aoAbortar = () => {
        descartes.forEach((descartar) => descartar());
        rejeitar(signal.reason ?? new DOMException('Cancelado', 'AbortError'));
      };
      signal.addEventListener('abort', aoAbortar, { once: true });
    });
    const resultado = await Promise.race([leitura, cancelado]);
    if (renderer) reduzirTexturas(resultado.scene, renderer.capabilities.maxTextureSize);
    if (signal.aborted) {
      descartarModelo(resultado.scene);
      signal.throwIfAborted();
    }
    // Clipe sem trilha não move nada (o FBX do Unity/Mixamo traz um "Take 001" vazio). Sai do player,
    // e os nomes vêm da lista do validador: o GLTFLoader chama clipe sem nome de `animation_N`, e a
    // pessoa escolhe pelo nome que vê no estúdio.
    const filtrados = resultado.animations.filter((clipe) => clipe.tracks.length > 0);
    resultado.animations = filtrados.map((clipe, indice) => {
      clipe.name =
        stats.clipes.length === filtrados.length ? stats.clipes[indice]! : clipe.name || `Clipe ${indice + 1}`;
      return clipe;
    });
    return resultado;
  } finally {
    if (aoAbortar) signal.removeEventListener('abort', aoAbortar);
    descartes.forEach((descartar) => descartar());
  }
}

/** Texturas KTX2 do modelo, cada uma uma só vez (várias malhas compartilham material e textura). */
function texturasComprimidas(raiz: THREE.Object3D): THREE.CompressedTexture[] {
  const vistas = new Set<THREE.CompressedTexture>();
  raiz.traverse((objeto) => {
    for (const material of materiaisDe(objeto)) {
      for (const textura of texturasDe(material)) if (textura instanceof THREE.CompressedTexture) vistas.add(textura);
    }
  });
  return [...vistas];
}

/** Mantém KTX2 comprimida quando há mip adequado; RGBA permite reduzir sem recusar. */
function reduzirTexturas(raiz: THREE.Object3D, maximo: number) {
  const cabe = (mip: { width: number; height: number }) => mip.width <= maximo && mip.height <= maximo;
  for (const textura of texturasComprimidas(raiz)) {
    const maior = textura.mipmaps[0];
    if (!maior || cabe(maior)) continue;
    const adequado = textura.mipmaps.findIndex(cabe);
    if (adequado >= 0) usarMipmaps(textura, textura.mipmaps.slice(adequado));
    else if (
      Number(textura.format) === THREE.RGBAFormat &&
      textura.type === THREE.UnsignedByteType &&
      maior.data instanceof Uint8Array
    ) {
      reduzirPixelsRgba(textura, maior, maximo);
    }
  }
}

function usarMipmaps(textura: THREE.CompressedTexture, mipmaps: THREE.CompressedTexture['mipmaps']) {
  textura.mipmaps = mipmaps;
  textura.image.width = mipmaps[0]!.width;
  textura.image.height = mipmaps[0]!.height;
  textura.needsUpdate = true;
}

/** Vizinho mais próximo: basta para reduzir uma textura que nenhuma GPU aceitaria no tamanho original. */
function reduzirPixelsRgba(
  textura: THREE.CompressedTexture,
  origem: { data: Uint8Array | ArrayBufferView; width: number; height: number },
  maximo: number,
) {
  const pixelsDeOrigem = origem.data as Uint8Array;
  const fator = Math.min(maximo / origem.width, maximo / origem.height);
  const largura = Math.max(1, Math.floor(origem.width * fator)),
    altura = Math.max(1, Math.floor(origem.height * fator));
  const pixels = new Uint8Array(largura * altura * 4);
  for (let y = 0; y < altura; y++) {
    for (let x = 0; x < largura; x++) {
      const deOrigem = (Math.floor(y / fator) * origem.width + Math.floor(x / fator)) * 4,
        destino = (y * largura + x) * 4;
      for (let canal = 0; canal < 4; canal++) pixels[destino + canal] = pixelsDeOrigem[deOrigem + canal]!;
    }
  }
  usarMipmaps(textura, [{ data: pixels, width: largura, height: altura }]);
  textura.minFilter = THREE.LinearFilter;
}
