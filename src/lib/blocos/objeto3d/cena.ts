/** Módulo lazy. Compartilha o único contexto gráfico já usado pelo app. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  obterRenderizadorTikz,
  reiniciarRenderizadorTikz,
  estadoRenderizadorTikz,
} from '../../tikz/proprio/renderizador';
import { decodificarGlb, descartarModelo } from './carregador';
import { validarGlb } from './validarGlb';
import { avisosCapacidade, medirAparelho, type Capacidade3d } from './capacidade';
import { normalizacao, posicaoOrbital, projecaoNoQuadro, limitar } from './geometria';
import type { DadosObjeto3d, VetorObjeto3d } from './modelo';

export interface RotuloProjetado {
  id: string;
  x: number;
  y: number;
  visivel: boolean;
}
export interface PonteCena {
  decoders?: Record<string, string>;
  camera?: (camera: DadosObjeto3d['camera']) => boolean;
  invalidar: () => void;
  interagir: () => void;
  perda: (erro: Error) => void;
  progresso: (n: number) => void;
  aviso: (motivos: string[]) => Promise<boolean>;
}

let cenasAtivas = 0,
  quadros = 0;
export const estadoObjeto3d = () => ({ cenasAtivas, quadros });
export function tentarNovamente() {
  if (estadoRenderizadorTikz().perdido) reiniciarRenderizadorTikz();
}

/** Câmera em graus; o polo fica a 1° para o OrbitControls não travar de cabeça para baixo. */
const ANGULO_POLAR_MINIMO = Math.PI / 180;
const ANGULO_POLAR_MAXIMO = (Math.PI * 179) / 180;
const CAMPO_DE_VISAO = 35;
/** Resolução de desenho: começa em até 1,5x e cai 20% por vez se os quadros ficarem lentos (mais de 40 ms, 12 vezes). */
const RESOLUCAO_INICIAL_MAXIMA = 1.5;
const RESOLUCAO_MINIMA = 0.5;
const QUADRO_LENTO_EM_MS = 40;
const QUADROS_LENTOS_PARA_REDUZIR = 12;
const FATOR_DE_REDUCAO_DA_RESOLUCAO = 0.8;
/** Passo máximo de animação, para um quadro atrasado não dar um salto. */
const PASSO_MAXIMO_EM_SEGUNDOS = 0.1;
/** Folga do teste de oclusão do rótulo, relativa à escala do modelo. */
const FOLGA_DE_OCLUSAO = 0.015;
const LADO_DA_TEXTURA_DE_SOMBRA = 64;
const POSICAO_DO_CHAO = -0.51;

/** Intensidade de cada luz por predefinição (multiplicada pela intensidade escolhida). */
const LUZ_AMBIENTE = { estudio: 1, suave: 2, contraste: 0.35 } as const;
const LUZ_PRINCIPAL = { estudio: 3, suave: 3, contraste: 5 } as const;

async function baixar(url: string, signal: AbortSignal, progresso: (n: number) => void): Promise<Blob> {
  const resposta = await fetch(url, { signal });
  if (!resposta.ok || !resposta.body)
    throw new Error(`Modelo indisponível (${resposta.status}). Escolha outro arquivo ou tente novamente.`);
  const total = Number(resposta.headers.get('content-length')),
    leitor = resposta.body.getReader();
  const partes: BlobPart[] = [];
  let lido = 0;
  try {
    while (true) {
      const { done, value } = await leitor.read();
      if (done) break;
      signal.throwIfAborted();
      partes.push(value);
      lido += value.length;
      progresso(total ? lido / total : 0);
    }
  } finally {
    leitor.releaseLock();
  }
  return new Blob(partes, { type: 'model/gltf-binary' });
}

/** Baixa, inspeciona e decodifica o GLB; um modelo pesado só segue se a pessoa confirmar. */
async function lerModelo(url: string, signal: AbortSignal, ponte: PonteCena) {
  const blob = await baixar(url, signal, ponte.progresso),
    stats = await validarGlb(blob);
  signal.throwIfAborted();
  const renderer = obterRenderizadorTikz(),
    gl = renderer.getContext();
  const capacidade: Capacidade3d = {
    ...medirAparelho(),
    texturaMax: renderer.capabilities.maxTextureSize,
    renderizador: String(gl.getParameter(gl.RENDERER)),
  };
  const avisos = avisosCapacidade(stats, capacidade);
  if (avisos.length && !(await ponte.aviso(avisos))) throw new DOMException('Carregamento cancelado.', 'AbortError');
  signal.throwIfAborted();
  const gltf = await decodificarGlb(blob, stats, signal, renderer, ponte.decoders);
  return { gltf, stats, capacidade, renderer };
}

/** Disco macio sob o modelo, desenhado num canvas pequeno. */
function criarSombraDeContato() {
  const textura = document.createElement('canvas');
  textura.width = textura.height = LADO_DA_TEXTURA_DE_SOMBRA;
  const ctx = textura.getContext('2d')!,
    meio = LADO_DA_TEXTURA_DE_SOMBRA / 2;
  const degrade = ctx.createRadialGradient(meio, meio, 0, meio, meio, meio);
  degrade.addColorStop(0, 'rgba(0,0,0,.28)');
  degrade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = degrade;
  ctx.fillRect(0, 0, LADO_DA_TEXTURA_DE_SOMBRA, LADO_DA_TEXTURA_DE_SOMBRA);
  const sombra = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, 1.4),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(textura), transparent: true, depthWrite: false }),
  );
  sombra.rotation.x = -Math.PI / 2;
  sombra.position.y = POSICAO_DO_CHAO;
  return sombra;
}

function descartarSombra(sombra: ReturnType<typeof criarSombraDeContato>) {
  sombra.geometry.dispose();
  sombra.material.map?.dispose();
  sombra.material.dispose();
}

/** Hierarquia do modelo: `pivot` gira/escala, `normalizado` leva o maior lado a 1, `centrado` põe o centro na origem. */
function montarHierarquia(raiz: THREE.Object3D) {
  const pivot = new THREE.Group(),
    normalizado = new THREE.Group(),
    centrado = new THREE.Group();
  raiz.updateMatrixWorld(true);
  const caixa = new THREE.Box3().setFromObject(raiz),
    n = normalizacao(caixa.min, caixa.max);
  normalizado.scale.setScalar(n.fator);
  centrado.position.set(-n.centro.x, -n.centro.y, -n.centro.z);
  centrado.add(raiz);
  normalizado.add(centrado);
  pivot.add(normalizado);
  return { pivot, normalizado };
}

/** Three reduz automaticamente imagens raster ao máximo da GPU ao criar a textura. */
function criarAmbiente(renderer: THREE.WebGLRenderer, cena: THREE.Scene): THREE.WebGLRenderTarget {
  const sala = new RoomEnvironment(),
    pmrem = new THREE.PMREMGenerator(renderer);
  try {
    const mapa = pmrem.fromScene(sala, 0.04);
    cena.environment = mapa.texture;
    return mapa;
  } finally {
    sala.dispose();
    pmrem.dispose();
  }
}

function criarLuzes(cena: THREE.Scene) {
  const ambiente = new THREE.AmbientLight(0xffffff, 1),
    principal = new THREE.DirectionalLight(0xffffff, 3),
    recorte = new THREE.DirectionalLight(0xd5e6ff, 1);
  principal.position.set(-3, 4, 5);
  recorte.position.set(3, 1, -3);
  cena.add(ambiente, principal, recorte);
  return { ambiente, principal, recorte };
}

function aplicarLuz(
  luzes: ReturnType<typeof criarLuzes>,
  cena: THREE.Scene,
  sombra: THREE.Object3D,
  atual: DadosObjeto3d,
) {
  const { predefinicao, intensidade, sombraContato } = atual.luz;
  luzes.ambiente.intensity = LUZ_AMBIENTE[predefinicao] * intensidade;
  luzes.principal.intensity = LUZ_PRINCIPAL[predefinicao] * intensidade;
  luzes.recorte.intensity = intensidade;
  cena.environmentIntensity = intensidade;
  sombra.visible = sombraContato;
  sombra.scale.setScalar(atual.modelo.escala);
}

const emRadianos = (graus: number) => (graus * Math.PI) / 180;

/** Pose do modelo: orientação salva mais a rotação automática no eixo escolhido, escala e pivô. */
function aplicarPose(
  pivot: THREE.Object3D,
  normalizado: THREE.Object3D,
  atual: DadosObjeto3d,
  rotacaoAutomatica: number,
) {
  const { orientacao, pivo, escala } = atual.modelo;
  const angulo = (eixo: 'x' | 'y' | 'z') =>
    emRadianos(orientacao[eixo]) + (eixo === atual.rotacao.eixo ? rotacaoAutomatica : 0);
  pivot.rotation.set(angulo('x'), angulo('y'), angulo('z'));
  pivot.scale.setScalar(escala);
  normalizado.position.set(-pivo.x, -pivo.y, -pivo.z);
  pivot.position.set(pivo.x, pivo.y, pivo.z);
}

/** Clipe do arquivo e rotação automática: guarda qual clipe está tocando e quanto o modelo já girou sozinho. */
function criarAnimador(raiz: THREE.Object3D, clipes: THREE.AnimationClip[]) {
  const mixer = new THREE.AnimationMixer(raiz);
  let chaveDoClipe = '',
    rotacaoAutomatica = 0;
  return {
    get rotacaoAutomatica() {
      return rotacaoAutomatica;
    },
    /** Troca o clipe quando a escolha mudou. */
    sincronizar(animacao: DadosObjeto3d['animacao']) {
      const chave = JSON.stringify(animacao);
      if (chaveDoClipe !== chave) {
        mixer.stopAllAction();
        const clipe = clipes.find((c) => c.name === animacao.clipe);
        if (clipe) {
          const acao = mixer.clipAction(clipe);
          acao.setLoop(animacao.laco ? THREE.LoopRepeat : THREE.LoopOnce, animacao.laco ? Infinity : 1);
          acao.clampWhenFinished = true;
          acao.play();
        }
        chaveDoClipe = chave;
      }
      mixer.timeScale = animacao.velocidade;
    },
    avancar(segundos: number, rotacao: DadosObjeto3d['rotacao']) {
      const passo = Math.min(segundos, PASSO_MAXIMO_EM_SEGUNDOS);
      mixer.update(passo);
      if (rotacao.modo === 'automatica') rotacaoAutomatica += emRadianos(passo * rotacao.velocidade);
    },
    reiniciar() {
      rotacaoAutomatica = 0;
      mixer.setTime(0);
    },
    descartar() {
      mixer.stopAllAction();
      mixer.uncacheRoot(raiz);
    },
  };
}

/** Câmera perspectiva com controles de órbita; o enquadramento salvo é aplicado por `aplicar`. */
function criarCamera(canvas: HTMLCanvasElement, ponte: PonteCena, dadosAtuais: () => DadosObjeto3d) {
  const camera = new THREE.PerspectiveCamera(CAMPO_DE_VISAO, 1, 0.001, 1000);
  const orbita = new OrbitControls(camera, canvas);
  orbita.enablePan = false;
  orbita.enableDamping = false;
  orbita.minPolarAngle = ANGULO_POLAR_MINIMO;
  orbita.maxPolarAngle = ANGULO_POLAR_MAXIMO;
  orbita.addEventListener('start', ponte.interagir);
  let chaveSalva = '',
    aplicando = false;
  const arredondar = (n: number) => Number(n.toFixed(6));
  function atual(): DadosObjeto3d['camera'] {
    const esferica = new THREE.Spherical().setFromVector3(camera.position.clone().sub(orbita.target));
    return {
      ...dadosAtuais().camera,
      azimute: arredondar(THREE.MathUtils.radToDeg(esferica.theta)),
      elevacao: arredondar(limitar(90 - THREE.MathUtils.radToDeg(esferica.phi), -89, 89)),
      distancia: limitar(arredondar(esferica.radius), orbita.minDistance, orbita.maxDistance),
      alvo: { x: orbita.target.x, y: orbita.target.y, z: orbita.target.z },
    };
  }
  function publicar() {
    const enquadramento = atual();
    // O rascunho recebe o gesto; a próxima renderização não reaplica a câmera no meio do arraste.
    if (ponte.camera?.(enquadramento)) chaveSalva = JSON.stringify(enquadramento);
  }
  orbita.addEventListener('change', () => {
    ponte.invalidar();
    if (!aplicando) publicar();
  });
  const aplicar = (c: DadosObjeto3d['camera']) => {
    aplicando = true;
    try {
      const p = posicaoOrbital(c);
      camera.position.set(p.x, p.y, p.z);
      orbita.target.set(c.alvo.x, c.alvo.y, c.alvo.z);
      orbita.minDistance = c.zoomMin;
      orbita.maxDistance = c.zoomMax;
      orbita.update();
    } finally {
      aplicando = false;
    }
  };
  return {
    camera,
    orbita,
    aplicar,
    atual,
    publicar,
    sincronizar(c: DadosObjeto3d['camera'], manual: boolean) {
      const chave = JSON.stringify(c);
      if (chave !== chaveSalva) {
        chaveSalva = chave;
        aplicar(c);
      }
      orbita.enabled = manual;
      orbita.enableRotate = orbita.enableZoom = manual;
      orbita.minDistance = c.zoomMin;
      orbita.maxDistance = c.zoomMax;
    },
  };
}

/** Desenha a cena no renderizador compartilhado e copia o quadro; o estado do renderizador volta ao que era. */
function desenharNoCanvas(
  renderer: THREE.WebGLRenderer,
  cena: THREE.Scene,
  camera: THREE.Camera,
  canvas: HTMLCanvasElement,
  largura: number,
  altura: number,
  resolucao: number,
) {
  const w = Math.max(1, Math.round(largura)),
    h = Math.max(1, Math.round(altura));
  const tamanho = renderer.getSize(new THREE.Vector2()),
    pixelRatio = renderer.getPixelRatio();
  const cor = renderer.getClearColor(new THREE.Color()).clone(),
    alfa = renderer.getClearAlpha();
  const mapeamento = renderer.toneMapping,
    exposicao = renderer.toneMappingExposure,
    espacoDeCor = renderer.outputColorSpace;
  try {
    renderer.setPixelRatio(resolucao);
    renderer.setSize(w, h, false);
    renderer.setClearColor(0, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.render(cena, camera);
    quadros++;
    if (canvas.width !== renderer.domElement.width || canvas.height !== renderer.domElement.height) {
      canvas.width = renderer.domElement.width;
      canvas.height = renderer.domElement.height;
    }
    const contexto = canvas.getContext('2d');
    if (!contexto) throw new Error('Canvas indisponível.');
    contexto.clearRect(0, 0, canvas.width, canvas.height);
    contexto.drawImage(renderer.domElement, 0, 0);
  } finally {
    renderer.setClearColor(cor, alfa);
    renderer.toneMapping = mapeamento;
    renderer.toneMappingExposure = exposicao;
    renderer.outputColorSpace = espacoDeCor;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(tamanho.x, tamanho.y, false);
  }
}

/** Reduz a resolução quando os quadros ficam lentos de forma repetida. */
function criarMonitorDeDesempenho() {
  let resolucao = Math.min(devicePixelRatio || 1, RESOLUCAO_INICIAL_MAXIMA),
    quadrosLentos = 0;
  return {
    get resolucao() {
      return resolucao;
    },
    registrar(duracaoEmMs: number) {
      if (duracaoEmMs <= QUADRO_LENTO_EM_MS) {
        quadrosLentos = Math.max(0, quadrosLentos - 1);
        return;
      }
      if (++quadrosLentos > QUADROS_LENTOS_PARA_REDUZIR) {
        resolucao = Math.max(RESOLUCAO_MINIMA, resolucao * FATOR_DE_REDUCAO_DA_RESOLUCAO);
        quadrosLentos = 0;
      }
    },
  };
}

export async function criarCena(
  canvas: HTMLCanvasElement,
  url: string,
  dados: DadosObjeto3d,
  signal: AbortSignal,
  ponte: PonteCena,
) {
  const { gltf, stats, capacidade, renderer } = await lerModelo(url, signal, ponte);
  const raiz = gltf.scene,
    cena = new THREE.Scene(),
    sombra = criarSombraDeContato(),
    animador = criarAnimador(raiz, gltf.animations);
  let dadosAtuais = dados,
    mapa: THREE.WebGLRenderTarget | undefined,
    camera: ReturnType<typeof criarCamera> | undefined,
    morto = false;
  const aoPerderContexto = () => ponte.perda(new Error('O contexto gráfico foi perdido. O poster foi preservado.'));

  function descartar() {
    if (morto) return;
    morto = true;
    camera?.orbita.dispose();
    renderer.domElement.removeEventListener('webglcontextlost', aoPerderContexto);
    descartarModelo(raiz);
    mapa?.dispose();
    descartarSombra(sombra);
    animador.descartar();
    cena.clear();
    cenasAtivas--;
  }

  cenasAtivas++;
  try {
    const { pivot, normalizado } = montarHierarquia(raiz);
    cena.add(pivot, sombra);
    mapa = criarAmbiente(renderer, cena);
    const luzes = criarLuzes(cena);
    camera = criarCamera(canvas, ponte, () => dadosAtuais);
    renderer.domElement.addEventListener('webglcontextlost', aoPerderContexto);
    const { orbita } = camera,
      raio = new THREE.Raycaster(),
      monitor = criarMonitorDeDesempenho();
    const cameraDaCena = camera;

    /** Rótulos na tela; um rótulo atrás da geometria do modelo fica invisível. */
    function projetarRotulos(atual: DadosObjeto3d): RotuloProjetado[] {
      const { pivo, escala } = atual.modelo;
      return atual.rotulos.map((rotulo) => {
        const ponto = new THREE.Vector3(
          rotulo.ponto.x - pivo.x,
          rotulo.ponto.y - pivo.y,
          rotulo.ponto.z - pivo.z,
        ).applyMatrix4(pivot.matrixWorld);
        const mundo = ponto.clone(),
          projetado = projecaoNoQuadro(ponto.project(cameraDaCena.camera));
        let visivel = projetado.visivel;
        if (visivel) {
          const distancia = cameraDaCena.camera.position.distanceTo(mundo);
          raio.set(cameraDaCena.camera.position, mundo.sub(cameraDaCena.camera.position).normalize());
          const impacto = raio.intersectObject(pivot, true)[0];
          visivel = !impacto || impacto.distance >= distancia - FOLGA_DE_OCLUSAO * escala;
        }
        return { id: rotulo.id, ...projetado, visivel };
      });
    }

    function desenhar(
      atual: DadosObjeto3d,
      largura: number,
      altura: number,
      dt: number,
      animar: boolean,
      manual: boolean,
    ): RotuloProjetado[] {
      if (morto || signal.aborted) return [];
      dadosAtuais = atual;
      const inicio = performance.now();
      obterRenderizadorTikz(); // Detecta contexto perdido antes de copiar um quadro vazio.
      cameraDaCena.sincronizar(atual.camera, manual);
      animador.sincronizar(atual.animacao);
      if (animar) animador.avancar(dt, atual.rotacao);
      aplicarPose(pivot, normalizado, atual, animador.rotacaoAutomatica);
      aplicarLuz(luzes, cena, sombra, atual);
      cameraDaCena.camera.aspect = largura / Math.max(1, altura);
      cameraDaCena.camera.updateProjectionMatrix();
      cameraDaCena.camera.updateMatrixWorld(true);
      pivot.updateMatrixWorld(true);
      desenharNoCanvas(renderer, cena, cameraDaCena.camera, canvas, largura, altura, monitor.resolucao);
      const rotulos = projetarRotulos(atual);
      monitor.registrar(performance.now() - inicio);
      return rotulos;
    }

    /** Ponto do modelo sob a posição (0 a 1) do quadro, em coordenadas locais do bloco; `null` se não houver modelo ali. */
    function escolher(x: number, y: number): VetorObjeto3d | null {
      raio.setFromCamera(new THREE.Vector2(x * 2 - 1, 1 - y * 2), cameraDaCena.camera);
      const impacto = raio.intersectObject(pivot, true)[0];
      if (!impacto) return null;
      const local = pivot.worldToLocal(impacto.point),
        { pivo } = dadosAtuais.modelo;
      const coordenada = (n: number) => Math.round(limitar(n, -0.5, 0.5) * 1e6) / 1e6;
      return { x: coordenada(local.x + pivo.x), y: coordenada(local.y + pivo.y), z: coordenada(local.z + pivo.z) };
    }

    function moverCamera(azimute: number, elevacao: number, zoom: number) {
      const c = cameraDaCena.atual();
      cameraDaCena.aplicar({
        ...c,
        azimute: ((c.azimute + azimute + 540) % 360) - 180,
        elevacao: limitar(c.elevacao + elevacao, -89, 89),
        distancia: limitar(c.distancia * zoom, orbita.minDistance, orbita.maxDistance),
      });
      cameraDaCena.publicar();
      ponte.interagir();
      ponte.invalidar();
    }

    function restaurar() {
      cameraDaCena.aplicar(dadosAtuais.camera);
      animador.reiniciar();
      ponte.invalidar();
    }

    signal.addEventListener('abort', descartar, { once: true });
    signal.throwIfAborted();
    return {
      desenhar,
      descartar,
      escolher,
      cameraAtual: cameraDaCena.atual,
      moverCamera,
      restaurar,
      stats,
      capacidade,
    };
  } catch (erro) {
    descartar();
    throw erro;
  }
}
