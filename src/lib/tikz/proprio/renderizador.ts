import * as THREE from 'three';

let renderer: THREE.WebGLRenderer | undefined;
let perdido = false;
let criacoes = 0;
let quadros = 0;
const aoPerder = (evento: Event) => {
  evento.preventDefault();
  perdido = true;
};
const aoRestaurar = () => {
  perdido = false;
};

/** Único contexto WebGL do subsistema TikZ; canvas nunca é anexado a cada bloco. */
export function obterRenderizadorTikz(): THREE.WebGLRenderer {
  if (!renderer) {
    const novo = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false });
    novo.setClearColor(0x000000, 0);
    novo.domElement.addEventListener('webglcontextlost', aoPerder);
    novo.domElement.addEventListener('webglcontextrestored', aoRestaurar);
    renderer = novo;
    criacoes += 1;
  }
  if (perdido || renderer.getContext().isContextLost())
    throw new Error('O contexto gráfico da figura foi perdido. Tente atualizar a figura.');
  return renderer;
}

/** Copia imediatamente, antes de outro cliente reutilizar o renderizador. */
export function desenharCanvasGeometria(
  cena: THREE.Scene,
  camera: THREE.Camera,
  largura: number,
  altura: number,
  resolucao: number,
): HTMLCanvasElement {
  const atual = obterRenderizadorTikz();
  atual.setPixelRatio(resolucao);
  atual.setSize(largura, altura, false);
  atual.render(cena, camera);
  quadros += 1;
  const copia = document.createElement('canvas');
  copia.width = atual.domElement.width;
  copia.height = atual.domElement.height;
  const ctx = copia.getContext('2d');
  if (!ctx) throw new Error('Não foi possível preparar a imagem da figura.');
  ctx.drawImage(atual.domElement, 0, 0);
  return copia;
}

export function estadoRenderizadorTikz() {
  return {
    criacoes,
    quadros,
    perdido,
    ativo: Boolean(renderer),
    geometrias: renderer?.info.memory.geometries ?? 0,
    texturas: renderer?.info.memory.textures ?? 0,
  };
}

export function destruirRenderizadorTikz(): void {
  if (!renderer) return;
  renderer.domElement.removeEventListener('webglcontextlost', aoPerder);
  renderer.domElement.removeEventListener('webglcontextrestored', aoRestaurar);
  renderer.dispose();
  renderer.forceContextLoss();
  renderer = undefined;
  perdido = false;
}

/** Nova tentativa quando o navegador não consegue restaurar o contexto perdido. */
export function reiniciarRenderizadorTikz(): void {
  destruirRenderizadorTikz();
  obterRenderizadorTikz();
}
