import { nomeVertice, textoAresta } from './nomes';
import { criarGestos2d } from './gestos2d';
/**
 * Motor Three.js sob demanda para o bloco Grafos.
 * Compartilha o único WebGLRenderer do app (via obterRenderizadorTikz) copiando
 * para um canvas 2D local, evitando contextos WebGL extras em slides ocultos ou múltiplos blocos.
 * Também exporta `construirGrupoGrafo` para composição futura com Formas 3D (Etapa 10).
 */
import { contornos } from './contornos';
import { apagar, corAresta, corVertice, contrastText, temaClaro, temaGrafo, type TemaGrafo } from './tema';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { obterRenderizadorTikz } from '../../tikz/proprio/renderizador';
import { abrirAssetObjeto3d } from '../objeto3d/arquivos';
import { descartarModelo } from '../objeto3d/carregador';
import {

  type CameraGrafo,
  type DadosGrafos,
  type Posicao3D,
  type QuadroGrafo,
  type VisualGrafo,
} from '../../grafos/tipos';

export type FerramentaCena = 'select' | 'add' | 'connect';

export interface RotuloCena {
  chave: string;
  texto: string;
  tipo: 'vertice' | 'peso';
  p: THREE.Vector3;
  offset: number;
  opacidade: number;
  destaque?: boolean;
  preenchimento?: string;
  raio?: number;
}

export interface OpcoesGrupoGrafo {
  plano: '2d' | '3d';
  selecionados?: ReadonlySet<number>;
  arestaSelecionada?: number;
  quadro?: QuadroGrafo | null;
  visual?: VisualGrafo;
  temaEscuro?: boolean;
  tema?: TemaGrafo;
  modelos?: ReadonlyMap<string, THREE.Object3D>;
}

export interface GrupoGrafoConstruido {
  group: THREE.Group;
  meshes: THREE.Object3D[];
  lines: THREE.Line[];
  rotulos: RotuloCena[];
  descartar: () => void;
}

function criarTexturaIcone(icone: string): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);
  ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  ctx.font = '84px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#152443';
  ctx.fillText(icone, size / 2, size / 2 + 4);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Constrói o grafo como um `THREE.Group` em coordenadas locais.
 * Pode ser usado tanto pelo bloco Grafos quanto composto dentro de uma cena Formas 3D.
 */
export function construirGrupoGrafo(dados: DadosGrafos, opcoes: OpcoesGrupoGrafo): GrupoGrafoConstruido {
  const group = new THREE.Group();
  const meshes: THREE.Object3D[] = [];
  const lines: THREE.Line[] = [];
  const rotulos: RotuloCena[] = [];
  const recursos: Array<{ dispose(): void }> = [];

  const flat = opcoes.plano === '2d';
  const selecionados = opcoes.selecionados ?? new Set<number>();
  const ativos = new Set(opcoes.quadro?.active ?? []);
  const percorridas = new Set(opcoes.quadro?.percorridas ?? []);
  const visitados = new Set(opcoes.quadro?.visited ?? []);
  const hidden = new Set(opcoes.visual?.hidden ?? []);
  const dim = new Set(opcoes.visual?.dim ?? []);
  const pares = new Set(dados.arestas.map((a) => JSON.stringify([a.de, a.para])));

  const idxPorId = new Map(dados.vertices.map((v, i) => [v.id, i]));
  const pontos = dados.vertices.map((v) => new THREE.Vector3(v.x, v.y, flat ? 0 : v.z));

  const tema = opcoes.tema ?? (opcoes.temaEscuro ? temaGrafo('#171b20') : temaClaro);
  const corArestaPadrao = tema.aresta;
  const corDestaque = tema.ativo;
  const corVisitado = tema.visitado;

  function construirArestas() {
    // Arestas
    dados.arestas.forEach((e, i) => {
      const aIdx = idxPorId.get(e.de);
      const bIdx = idxPorId.get(e.para);
      if (aIdx === undefined || bIdx === undefined) return;
      if (hidden.has(aIdx) || hidden.has(bIdx)) return;

      const aBase = pontos[aIdx];
      const bBase = pontos[bIdx];
      const dir = bBase.clone().sub(aBase);
      const dist = dir.length();
      if (dist < 1e-4) return;
      dir.divideScalar(dist);

      // Deslocamento lateral para arestas dirigidas em sentidos opostos
      const temOposta = dados.dirigido && pares.has(JSON.stringify([e.para, e.de]));
      const desloc = new THREE.Vector3();
      if (temOposta) {
        const up = Math.abs(dir.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
        desloc.crossVectors(dir, up).normalize().multiplyScalar(0.24);
      }
      const a = aBase.clone().add(desloc);
      const b = bBase.clone().add(desloc);

      const ehAtiva = ativos.has(i) || opcoes.arestaSelecionada === i || Boolean(opcoes.visual?.edges?.[i]);
      const cor =
        opcoes.visual?.edges?.[i] ||
        (ativos.has(i) || opcoes.arestaSelecionada === i
          ? corDestaque
          : percorridas.has(i)
            ? corVisitado
            : opcoes.quadro
              ? apagar(corAresta(e, tema) || corArestaPadrao, tema, 0.3)
              : corAresta(e, tema) || corArestaPadrao);
      const forte = ehAtiva || percorridas.has(i) || Boolean(e.destaque && !opcoes.quadro);
      const opacidade = dim.has(aIdx) || dim.has(bIdx) ? 0.18 : 1;

      const geoLinha = new THREE.BufferGeometry().setFromPoints([a, b]);
      const matLinha = new THREE.LineBasicMaterial({
        color: cor,
        transparent: opacidade < 1,
        opacity: opacidade,
      });
      const linha = new THREE.Line(geoLinha, matLinha);
      linha.userData.edge = i;
      group.add(linha);
      lines.push(linha);
      recursos.push(geoLinha, matLinha);

      if (forte) {
        const grossura = opcoes.quadro ? 0.11 : 0.06;
        const geoTubo = new THREE.CylinderGeometry(grossura, grossura, a.distanceTo(b), 8);
        const matTubo = new THREE.MeshBasicMaterial({ color: cor, transparent: opacidade < 1, opacity: opacidade });
        const tubo = new THREE.Mesh(geoTubo, matTubo);
        tubo.position.copy(a).lerp(b, 0.5);
        tubo.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
        group.add(tubo);
        recursos.push(geoTubo, matTubo);
      }

      if (dados.dirigido) {
        const tamAlvo = dados.vertices[bIdx].tamanho ?? 1;
        const ponta = b.clone().addScaledVector(dir, -0.58 * tamAlvo);
        const seta = new THREE.ArrowHelper(dir, ponta, 0.08, cor, 0.44, 0.3);
        // O bico cresce para o lado: para a frente entraria no vértice.
        seta.setLength(0.08, 0.44, forte && opcoes.quadro ? 0.74 : 0.3);
        (seta.cone.material as THREE.Material).transparent = true;
        (seta.cone.material as THREE.Material).opacity = opacidade;
        group.add(seta);
        recursos.push(seta.line.geometry, seta.line.material as THREE.Material, seta.cone.geometry, seta.cone.material as THREE.Material);
      }

      const legenda = textoAresta(dados, e);
      if (legenda && ((dados.pesos && (dados.arestas.length < 100 || ehAtiva)) || e.rotulo)) {
        const meio = a.clone().lerp(b, 0.44);
        if (temOposta) meio.addScaledVector(desloc, 0.9);
        rotulos.push({
          chave: `e:${i}`,
          texto: legenda,
          tipo: 'peso',
          p: meio,
          offset: 0,
          opacidade,
          destaque: ehAtiva,
        });
      }
    });
  }
  construirArestas();

  // Seta de volta, ao lado do caminho por onde a busca tinha ido
  const volta = opcoes.quadro?.volta;
  const saida = volta && pontos[volta.de];
  const chegada = volta && pontos[volta.para];
  if (volta && saida && chegada && !hidden.has(volta.de) && !hidden.has(volta.para)) {
    const dir = chegada.clone().sub(saida);
    const dist = dir.length();
    dir.normalize();
    const lado = new THREE.Vector3(dir.y, -dir.x, 0);
    if (lado.lengthSq() < 1e-6) lado.set(1, 0, 0);
    lado.normalize().multiplyScalar(0.42);
    const bico = 0.5;
    const inicio = 0.5 * (dados.vertices[volta.de]!.tamanho ?? 1);
    const fim = dist - 0.62 * (dados.vertices[volta.para]!.tamanho ?? 1);
    if (fim - inicio > bico) {
      const mat = new THREE.MeshBasicMaterial({ color: corDestaque });
      const peca = (geo: THREE.BufferGeometry, onde: number) => {
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.copy(saida).addScaledVector(dir, onde).add(lado);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        group.add(mesh);
        recursos.push(geo);
      };
      const haste = fim - inicio - bico;
      peca(new THREE.CylinderGeometry(0.07, 0.07, haste, 8), inicio + haste / 2);
      peca(new THREE.ConeGeometry(0.27, bico, 20), fim - bico / 2);
      recursos.push(mat);
    }
  }

  function construirVertices() {
    // Vértices
    dados.vertices.forEach((n, i) => {
      if (hidden.has(i)) return;
      const p = pontos[i];
      const cor =
        opcoes.visual?.nodes?.[i] ||
        (visitados.has(i) ? corVisitado : opcoes.quadro ? apagar(corVertice(n, tema), tema) : corVertice(n, tema));
      const forma = n.forma || 'sphere';
      const tam = n.tamanho ?? 1;

      const escala = 0.44 * tam * (selecionados.has(i) ? 1.14 : 1);
      const modeloBase = n.modelo ? opcoes.modelos?.get(n.modelo) : undefined;

      if (modeloBase) {
        const clone = modeloBase.clone(true);
        const box = new THREE.Box3().setFromObject(clone);
        const tamanhoBox = box.getSize(new THREE.Vector3());
        const centroBox = box.getCenter(new THREE.Vector3());
        const maior = Math.max(1e-4, tamanhoBox.x, tamanhoBox.y, tamanhoBox.z);
        const fator = (escala * 2.9) / maior;
        clone.scale.multiplyScalar(fator);
        clone.position.set(
          p.x - centroBox.x * fator,
          p.y - centroBox.y * fator,
          (flat ? 0.25 : p.z) - centroBox.z * fator,
        );
        clone.traverse((obj) => {
          obj.userData.index = i;
          if ((obj as THREE.Mesh).isMesh) {
            meshes.push(obj);
          }
        });
        group.add(clone);
      } else if (n.icone) {
        const tex = criarTexturaIcone(n.icone);
        const matSprite = new THREE.SpriteMaterial({
          map: tex,
          transparent: true,
          opacity: dim.has(i) ? 0.28 : 1,
          depthTest: !flat,
        });
        const sprite = new THREE.Sprite(matSprite);
        sprite.position.copy(p);
        if (flat) sprite.position.z = 0.2;
        const lado = escala * 2.55;
        sprite.scale.set(lado, lado, 1);
        sprite.userData.index = i;
        group.add(sprite);
        meshes.push(sprite);
        recursos.push(tex, matSprite);
      } else {
        let geo: THREE.BufferGeometry;
        if (flat) {
          geo =
            forma === 'cube'
              ? new THREE.PlaneGeometry(1.75, 1.75)
              : new THREE.CircleGeometry(1, forma === 'cylinder' ? 6 : 40);
        } else if (forma === 'cube') {
          geo = new THREE.BoxGeometry(1.5, 1.5, 1.5);
        } else if (forma === 'cylinder') {
          geo = new THREE.CylinderGeometry(0.75, 0.75, 1.5, 28);
        } else if (forma === 'disc') {
          geo = new THREE.CylinderGeometry(0.85, 0.85, 0.2, 36);
        } else {
          geo = new THREE.SphereGeometry(1, 28, 20);
        }
        recursos.push(geo);

        const mat = flat
          ? new THREE.MeshBasicMaterial({ color: cor })
          : new THREE.MeshStandardMaterial({ color: cor, roughness: 0.34, metalness: 0.06 });
        if (dim.has(i)) {
          mat.transparent = true;
          mat.opacity = 0.22;
        }
        recursos.push(mat);

        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.copy(p);
        if (flat) mesh.position.z = 0.15;
        mesh.scale.setScalar(escala);
        mesh.userData.index = i;
        group.add(mesh);
        meshes.push(mesh);
      }

      // Anel visual apenas para formas geométricas nativas (ícones e modelos 3D ficam limpos, sem borda circular)
      const ehOrigem = n.id === dados.origem;
      const ehDestino = n.id === dados.destino && dados.destino !== dados.origem;
      const semBolha = Boolean(modeloBase || n.icone);
      const ehAtual = opcoes.quadro?.atual === i;
      const recuado = Boolean(opcoes.quadro) && !visitados.has(i);
      if (!semBolha && (selecionados.has(i) || ehOrigem || ehDestino || ehAtual || recuado)) {
        const corAnel = ehAtual
          ? tema.ativo
          : selecionados.has(i) || ehOrigem
            ? tema.vertice
            : ehDestino
              ? tema.ativo
              : corArestaPadrao;
        // O contorno do não visitado encosta no vértice; os demais anéis ficam em volta.
        const raio = (ehAtual ? 0.55 : selecionados.has(i) ? 0.56 : ehOrigem || ehDestino ? 0.52 : 0.44) * tam;
        const geoAnel = flat
          ? new THREE.RingGeometry(raio - (ehAtual ? 0.1 : 0.06), raio + (ehAtual ? 0.06 : 0.02), 40)
          : new THREE.TorusGeometry(raio, 0.045, 12, 36);
        const matAnel = new THREE.MeshBasicMaterial({
          color: corAnel,
          transparent: true,
          opacity: dim.has(i) ? 0.25 : 0.88,
        });
        const anel = new THREE.Mesh(geoAnel, matAnel);
        anel.position.copy(p);
        if (flat) anel.position.z = 0.18;
        group.add(anel);
        recursos.push(geoAnel, matAnel);
      }

      const texto = opcoes.visual?.labels?.[i] || nomeVertice(dados, n, i);
      const interno = flat && !semBolha && texto.length <= 2;
      if (texto) rotulos.push({
        chave: `v:${n.id}`,
        texto,
        ...(interno ? {preenchimento: cor, raio: escala} : {}),
        tipo: 'vertice',
        p: p.clone(),
        offset: interno ? 0 : modeloBase ? escala * 1.45 : escala,
        opacidade: dim.has(i) ? 0.32 : 1,
        destaque: selecionados.has(i) || visitados.has(i),
      });
    });
  }
  construirVertices();

  if (flat) {
    const circulos = dados.vertices.map((v, i) => ({ x: pontos[i]!.x, y: pontos[i]!.y, r: 0.44 * (v.tamanho ?? 1) + 0.3 }));
    for (const c of contornos(dados, circulos, hidden)) {
      const geo = new THREE.BufferGeometry().setFromPoints(c.pontos.map(([x, y]) => new THREE.Vector3(x, y, -0.1)));
      const mat = new THREE.LineBasicMaterial({ color: corVertice(dados.vertices[c.primeiro]!, tema) });
      group.add(new THREE.LineLoop(geo, mat));
      recursos.push(geo, mat);
      rotulos.push({
        chave: `c:${c.nome}`,
        texto: c.nome,
        tipo: 'peso',
        p: new THREE.Vector3(c.ancora[0] + 0.45 * c.lado, c.ancora[1], 0),
        offset: 0,
        opacidade: 1,
        destaque: false,
      });
    }
  }

  return {
    group,
    meshes,
    lines,
    rotulos,
    descartar() {
      for (const r of recursos) r.dispose();
      recursos.length = 0;
    },
  };
}

export interface CallbacksMotorGrafo {
  onSelecionar?: (indice: number, shift: boolean) => void;
  onSelecionarCaixa?: (indices: number[]) => void;
  onSelecionarAresta?: (indice: number) => void;
  onLimparSelecao?: () => void;
  onAdicionar?: (pos: Posicao3D) => void;
  onConectar?: (de: number, para: number) => void;
  onMoverVertice?: (indice: number, pos: Posicao3D, finalizado: boolean) => void;
  onEditarVertice?: (indice: number) => void;
  onEditarAresta?: (indice: number) => void;
  onMenuContexto?: (indice: number, x: number, y: number) => void;
  /** Clique numa ligação no editor 2D; x e y relativos ao quadro. */
  onTextoAresta?: (indice: number, x: number, y: number) => void;
  onApagarVertice?: (indice: number) => void;
  onCamera?: (camera: CameraGrafo) => void;
  onErroWebGL?: (erro: Error) => void;
}

export interface OpcoesMotorGrafo {
  canvas: HTMLCanvasElement;
  camadaRotulos: HTMLDivElement;
  caixaSelecao?: HTMLDivElement | null;
  projeto?: string;
  editavel?: boolean;
  interativo?: boolean;
  callbacks?: CallbacksMotorGrafo;
}

export interface MotorGrafo3D {
  atualizar: (
    dados: DadosGrafos,
    extras?: {
      quadro?: QuadroGrafo | null;
      visual?: VisualGrafo;
      selecionados?: ReadonlySet<number>;
      arestaSelecionada?: number;
      ferramenta?: FerramentaCena;
      temaEscuro?: boolean;
  tema?: TemaGrafo;
      sincronizarCamera?: boolean;
    },
  ) => void;
  definirPlano: (plano: '2d' | '3d') => CameraGrafo;
  enquadrar: () => CameraGrafo;
  focar: (indices: readonly number[]) => CameraGrafo;
  iniciarConexao: (indice: number) => void;
  cancelarConexao: () => void;
  animarPosicoes: (destinos: readonly Posicao3D[], onFim: () => void) => void;
  lerCamera: () => CameraGrafo;
  /** Posição de um ponto do grafo em pixels do quadro. */
  paraTela: (p: Posicao3D) => { x: number; y: number };
  desenhar: () => void;
  destruir: () => void;
}

export function criarMotorGrafo3D(opcoes: OpcoesMotorGrafo): MotorGrafo3D {
  const { canvas, camadaRotulos, caixaSelecao, projeto = '', callbacks = {} } = opcoes;
  const editavel = Boolean(opcoes.editavel);
  const interativo = opcoes.interativo ?? true;
  const loaderGltf = new GLTFLoader();
  const cacheModelos = new Map<string, THREE.Object3D>();
  const carregandoModelos = new Set<string>();

  async function garantirModelos(dados: DadosGrafos) {
    if (!projeto) return;
    const refs = [...new Set(dados.vertices.map((v) => v.modelo).filter((m): m is string => Boolean(m)))];
    for (const ref of refs) {
      if (cacheModelos.has(ref) || carregandoModelos.has(ref)) continue;
      carregandoModelos.add(ref);
      try {
        const { url, liberar } = await abrirAssetObjeto3d(ref, projeto);
        try {
          const gltf = await loaderGltf.loadAsync(url);
          if (destruido) {
            descartarModelo(gltf.scene);
            return;
          }
          cacheModelos.set(ref, gltf.scene);
          reconstruir();
        } finally {
          liberar();
        }
      } catch {
        /* Mantém a forma geométrica padrão se o modelo não estiver disponível */
      } finally {
        carregandoModelos.delete(ref);
      }
    }
  }

  const scene = new THREE.Scene();
  const root = new THREE.Group();
  scene.add(root);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xc7cede, 2));
  const dirLight = new THREE.DirectionalLight(0xffffff, 2.2);
  dirLight.position.set(7, 10, 12);
  scene.add(dirLight);

  const perspective = new THREE.PerspectiveCamera(42, 1, 0.1, 1000);
  const orthographic = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000);
  let camera: THREE.PerspectiveCamera | THREE.OrthographicCamera = perspective;
  let flat = false;
  let scale = 1;
  let salvo3D: { scale: number; position: THREE.Vector3; rotation: THREE.Euler } | null = null;

  let dadosAtuais: DadosGrafos | null = null;
  let extrasAtuais: Parameters<MotorGrafo3D['atualizar']>[1] = {};
  let grupoAtual: GrupoGrafoConstruido | null = null;
  let ferramenta: FerramentaCena = 'select';

  const ray = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
  let destruido = false;
  let anim = 0;
  let grabbed = -1;
  let connectFrom = -1;
  let down: { x: number; y: number; moved: boolean; z?: number; offset?: THREE.Vector3; ligar?: boolean } | null = null;
  let box: { x: number; y: number } | null = null;

  const elementosRotulos = new Map<string, HTMLSpanElement>();

  function lerCamera(): CameraGrafo {
    const deg = THREE.MathUtils.radToDeg;
    return {
      dx: Number(root.position.x.toFixed(3)),
      dy: Number(root.position.y.toFixed(3)),
      dz: Number(root.position.z.toFixed(3)),
      zoom: Number(Math.max(0.1, Math.min(5, 1 / scale)).toFixed(3)),
      giro: Number(deg(root.rotation.y).toFixed(2)),
      inclinacao: Number(deg(root.rotation.x).toFixed(2)),
      rolagem: Number(deg(root.rotation.z).toFixed(2)),
    };
  }

  function aplicarCamera(d: DadosGrafos) {
    flat = d.plano === '2d';
    camera = flat ? orthographic : perspective;
    scale = 1 / Math.max(0.1, Math.min(5, d.zoom || 1));
    root.position.set(d.dx ?? 0, d.dy ?? 0, flat ? 0 : (d.dz ?? 0));
    const rad = THREE.MathUtils.degToRad;
    root.rotation.set(
      flat ? 0 : rad(d.inclinacao ?? 0),
      flat ? 0 : rad(d.giro ?? 0),
      flat ? 0 : rad(d.rolagem ?? 0),
    );
  }

  // No 2D, com a ferramenta de seleção, vale o editor por clique; o 3D mantém as ferramentas.
  const porClique = () => editavel && flat && ferramenta === 'select';
  const indiceDe = (id: string) => dadosAtuais?.vertices.findIndex((v) => v.id === id) ?? -1;
  const naTela = (e: { clientX: number; clientY: number }) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  function nosNaTela() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    return (dadosAtuais?.vertices ?? []).map((v) => {
      const p = new THREE.Vector3(v.x, v.y, 0).applyMatrix4(root.matrixWorld).project(camera);
      const raio = (0.44 * (v.tamanho ?? 1) * h) / (orthographic.top - orthographic.bottom);
      return { id: v.id, x: ((p.x + 1) * w) / 2, y: ((1 - p.y) * h) / 2, raio };
    });
  }
  const gestos = editavel
    ? criarGestos2d({
        canvas,
        nos: nosNaTela,
        cor: () => (extrasAtuais?.tema ?? temaClaro).vertice,
        mover(id, e, fim) {
          const i = indiceDe(id);
          const v = dadosAtuais?.vertices[i];
          if (!v) return;
          pick(e);
          const p = localPoint(0);
          callbacks.onMoverVertice?.(i, fim ? { x: v.x, y: v.y, z: v.z } : { x: Number(p.x.toFixed(3)), y: Number(p.y.toFixed(3)), z: v.z }, fim);
        },
        apagar: (id) => callbacks.onApagarVertice?.(indiceDe(id)),
      })
    : null;

  /** Liga a origem em aberto ao destino e encerra a linha. */
  function concluirLigacao(de: string, para: number) {
    gestos?.abrir(null);
    callbacks.onConectar?.(indiceDe(de), para);
  }

  function atualizarProjecao() {
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    const aspect = w / h;
    if (flat) {
      let half = (10.5 * scale) / Math.min(aspect, 1);
      let cx = 0, cy = 0;
      // O TikZ usa coordenadas de página. Enquadre a rede até o autor personalizar a câmera.
      const d = dadosAtuais;
      if (!editavel && d?.figuraTikz && d.vertices.length && !d.dx && !d.dy && d.zoom === 1) {
        const xs = d.vertices.map(v => v.x);
        const ys = d.vertices.map(v => v.y);
        cx = (Math.min(...xs) + Math.max(...xs)) / 2;
        cy = (Math.min(...ys) + Math.max(...ys)) / 2;
        const margem = 0.85 * Math.max(1, ...d.vertices.map(v => v.tamanho ?? 1));
        half = scale * Math.max(Math.max(...ys) - cy + margem, (Math.max(...xs) - cx + margem) / aspect);
      }
      orthographic.top = half;
      orthographic.bottom = -half;
      orthographic.right = half * aspect;
      orthographic.left = -orthographic.right;
      orthographic.position.set(cx, cy, 50);
      orthographic.updateProjectionMatrix();
    } else {
      perspective.aspect = aspect;
      perspective.position.set(0, 0, (27 / Math.min(aspect, 1)) * scale);
      perspective.updateProjectionMatrix();
    }
  }

  function reconstruir() {
    if (destruido || !dadosAtuais) return;
    if (grupoAtual) {
      root.remove(grupoAtual.group);
      grupoAtual.descartar();
      grupoAtual = null;
    }
    grupoAtual = construirGrupoGrafo(dadosAtuais, {
      plano: flat ? '2d' : '3d',
      selecionados: extrasAtuais?.selecionados,
      arestaSelecionada: extrasAtuais?.arestaSelecionada,
      quadro: extrasAtuais?.quadro,
      visual: extrasAtuais?.visual,
      temaEscuro: extrasAtuais?.temaEscuro,
      tema: extrasAtuais?.tema,
      modelos: cacheModelos,
    });
    root.add(grupoAtual.group);

    camadaRotulos.replaceChildren();
    elementosRotulos.clear();
    for (const r of grupoAtual.rotulos) {
      const span = document.createElement('span');
      span.textContent = r.texto;
      span.className = r.tipo === 'vertice' ? 'grafo-rotulo-v' : 'grafo-rotulo-p';
      if (r.destaque) span.classList.add('ativo');
      span.style.opacity = String(r.opacidade);
      const tema = extrasAtuais?.tema ?? temaClaro;
      span.style.color = r.preenchimento ? contrastText(r.preenchimento) : tema.texto;
      span.style.background = r.preenchimento ? 'transparent' : tema.fundo;
      if (r.preenchimento) {
        span.style.boxShadow = 'none';
        span.style.outline = 'none';
        span.style.padding = '0';
        span.style.setProperty('text-box', 'trim-both cap alphabetic');
      }
      camadaRotulos.append(span);
      elementosRotulos.set(r.chave, span);
    }
    desenhar();
  }

  function desenhar() {
    if (destruido) return;
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    atualizarProjecao();
    root.updateMatrixWorld(true);

    try {
      const renderer = obterRenderizadorTikz();
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      renderer.render(scene, camera);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, pw, ph);
        ctx.drawImage(renderer.domElement, 0, 0, pw, ph);
      }
    } catch (err) {
      callbacks.onErroWebGL?.(err instanceof Error ? err : new Error(String(err)));
      return;
    }

    gestos?.desenhar(porClique());
    if (!grupoAtual) return;
    for (const r of grupoAtual.rotulos) {
      const el = elementosRotulos.get(r.chave);
      if (!el) continue;
      const world = r.p.clone().applyMatrix4(root.matrixWorld);
      const shift = r.offset
        ? 11 +
          (r.offset * h) /
            (flat
              ? orthographic.top * 2
              : 2 * Math.tan((perspective.fov * Math.PI) / 360) * Math.max(1, perspective.position.z - world.z))
        : 0;
      if (r.raio) {
        const raio = r.raio * h * root.scale.x / (2 * orthographic.top);
        el.style.fontSize = (raio * (r.texto.length === 1 ? 1.05 : 0.78)) + 'px';
      }
      const pt = world.project(camera);
      el.hidden = pt.z > 1 || pt.z < -1;
      el.style.left = `${(1 + pt.x) * w * 0.5}px`;
      el.style.top = `${(1 - pt.y) * h * 0.5 - shift}px`;
    }
  }

  function pick(e: PointerEvent | MouseEvent): number {
    if (!grupoAtual) return -1;
    const r = canvas.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1, (-(e.clientY - r.top) / Math.max(1, r.height)) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const direto = ray.intersectObjects(grupoAtual.meshes)[0]?.object.userData.index as number | undefined;
    if (direto !== undefined || !porClique()) return direto ?? -1;
    // No touchpad o nó é um alvo pequeno: aceita o clique perto dele.
    const p = naTela(e);
    let melhor = -1;
    let folga = 10;
    nosNaTela().forEach((n, i) => {
      const sobra = Math.hypot(n.x - p.x, n.y - p.y) - n.raio;
      if (sobra <= folga) [melhor, folga] = [i, sobra];
    });
    return melhor;
  }

  function edgeHit(): number {
    if (!grupoAtual) return -1;
    ray.params.Line.threshold = 0.2 * scale;
    return (ray.intersectObjects(grupoAtual.lines, false)[0]?.object.userData.edge as number | undefined) ?? -1;
  }

  function localPoint(z = 0): THREE.Vector3 {
    const out = new THREE.Vector3();
    ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -z), out);
    return root.worldToLocal(out);
  }

  const eventosCanvas = registrarEventosDoCanvas();

  function registrarEventosDoCanvas() {
    function onDown(e: PointerEvent) {
      if (!interativo || e.button !== 0) return;
      e.stopPropagation();
      cancelAnimationFrame(anim);
      grabbed = editavel ? pick(e) : -1;
      down = { x: e.clientX, y: e.clientY, moved: false };
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic events em testes podem não ter pointerId ativo */
      }
      if (editavel && grabbed < 0 && e.shiftKey) {
        box = { x: e.clientX, y: e.clientY };
        if (caixaSelecao) caixaSelecao.hidden = false;
        return;
      }
      if (!editavel || grabbed < 0 || !dadosAtuais) return;

      if (porClique() && !e.shiftKey && !e.altKey) {
        down.ligar = true;
        return;
      }

      if (ferramenta === 'connect') {
        if (connectFrom === -1) {
          connectFrom = grabbed;
          callbacks.onSelecionar?.(grabbed, false);
        } else {
          callbacks.onConectar?.(connectFrom, grabbed);
          connectFrom = -1;
        }
        return;
      }

      callbacks.onSelecionar?.(grabbed, e.shiftKey);
      const v = dadosAtuais.vertices[grabbed];
      if (v) {
        const p = new THREE.Vector3(v.x, v.y, flat ? 0 : v.z);
        down.z = root.localToWorld(p.clone()).z;
        down.offset = p.clone().sub(localPoint(down.z));
      }
    }

    function onMove(e: PointerEvent) {
      if (!down) return;
      e.stopPropagation();
      const dx = e.clientX - down.x;
      const dy = e.clientY - down.y;
      if (!down.moved && Math.hypot(dx, dy) < 3) return;
      down.moved = true;

      if (down.ligar && dadosAtuais) {
        const v = dadosAtuais.vertices[grabbed];
        if (v && gestos) {
          if (gestos.origem() !== v.id) gestos.abrir(v.id);
          gestos.seguir(naTela(e));
        }
        return;
      }

      if (box && caixaSelecao) {
        const rect = canvas.getBoundingClientRect();
        caixaSelecao.style.left = `${Math.min(box.x, e.clientX) - rect.left}px`;
        caixaSelecao.style.top = `${Math.min(box.y, e.clientY) - rect.top}px`;
        caixaSelecao.style.width = `${Math.abs(e.clientX - box.x)}px`;
        caixaSelecao.style.height = `${Math.abs(e.clientY - box.y)}px`;
        return;
      }

      if (editavel && grabbed >= 0 && down.offset && dadosAtuais) {
        pick(e);
        const novo = localPoint(down.z ?? 0).add(down.offset);
        const v = dadosAtuais.vertices[grabbed];
        if (v) {
          const pos: Posicao3D = {
            x: Number(novo.x.toFixed(3)),
            y: Number(novo.y.toFixed(3)),
            z: flat ? v.z : Number(novo.z.toFixed(3)),
          };
          callbacks.onMoverVertice?.(grabbed, pos, false);
        }
        return;
      }

      if (grabbed < 0) {
        if (flat) {
          const fator = (2 * orthographic.top) / Math.max(1, canvas.clientHeight);
          root.position.x += dx * fator;
          root.position.y -= dy * fator;
        } else {
          root.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), dx * 0.008);
          root.rotateOnWorldAxis(new THREE.Vector3(1, 0, 0), dy * 0.008);
        }
        down.x = e.clientX;
        down.y = e.clientY;
        desenhar();
      }
    }

    function onUp(e: PointerEvent) {
      if (!down) return;
      e.stopPropagation();
      if (down.ligar) {
        const v = dadosAtuais?.vertices[grabbed];
        const alvo = down.moved ? pick(e) : grabbed;
        const origem = gestos?.origem() ?? null;
        if (origem && alvo >= 0 && origem !== dadosAtuais?.vertices[alvo]?.id) {
          concluirLigacao(origem, alvo);
        } else {
          const abrir = !down.moved && v && origem !== v.id;
          gestos?.abrir(abrir ? v.id : null);
          if (abrir) callbacks.onSelecionar?.(grabbed, false);
          else callbacks.onLimparSelecao?.();
        }
      } else if (box) {
        if (caixaSelecao) caixaSelecao.hidden = true;
        if (grupoAtual) {
          const r = canvas.getBoundingClientRect();
          const ids: number[] = [];
          for (const mesh of grupoAtual.meshes) {
            const p = mesh.getWorldPosition(new THREE.Vector3()).project(camera);
            const x = r.left + ((p.x + 1) * r.width) / 2;
            const y = r.top + ((1 - p.y) * r.height) / 2;
            if ((x - box.x) * (x - e.clientX) <= 0 && (y - box.y) * (y - e.clientY) <= 0) {
              ids.push(mesh.userData.index as number);
            }
          }
          callbacks.onSelecionarCaixa?.(ids);
        }
        box = null;
      } else if (down.moved) {
        if (editavel && grabbed >= 0 && down.offset && dadosAtuais) {
          const v = dadosAtuais.vertices[grabbed];
          if (v) callbacks.onMoverVertice?.(grabbed, { x: v.x, y: v.y, z: v.z }, true);
        } else if (grabbed < 0) {
          callbacks.onCamera?.(lerCamera());
        }
      } else if (editavel && grabbed < 0) {
        pick(e);
        const k = edgeHit();
        if (porClique()) {
          const p = localPoint(0);
          if (gestos?.origem()) {
            gestos.abrir(null);
            callbacks.onLimparSelecao?.();
          } else if (k >= 0) {
            const t = naTela(e);
            callbacks.onSelecionarAresta?.(k);
            callbacks.onTextoAresta?.(k, t.x, t.y);
          } else {
            callbacks.onLimparSelecao?.();
            callbacks.onAdicionar?.({ x: Number(p.x.toFixed(3)), y: Number(p.y.toFixed(3)), z: 0 });
          }
        } else if (ferramenta === 'add') {
          const p = localPoint(0);
          callbacks.onAdicionar?.({ x: Number(p.x.toFixed(3)), y: Number(p.y.toFixed(3)), z: flat ? 0 : Number(p.z.toFixed(3)) });
        } else if (k >= 0) {
          callbacks.onSelecionarAresta?.(k);
        } else {
          connectFrom = -1;
          callbacks.onLimparSelecao?.();
        }
      }
      down = null;
      grabbed = -1;
    }

    function onCancel() {
      down = null;
      box = null;
      grabbed = -1;
      if (caixaSelecao) caixaSelecao.hidden = true;
    }

    function onDblClick(e: MouseEvent) {
      if (!editavel || ferramenta !== 'select') return;
      e.stopPropagation();
      const i = pick(e);
      const k = edgeHit();
      if (i >= 0) callbacks.onEditarVertice?.(i);
      else if (porClique()) return;
      else if (k >= 0) callbacks.onEditarAresta?.(k);
      else {
        const p = localPoint(0);
        callbacks.onAdicionar?.({ x: Number(p.x.toFixed(3)), y: Number(p.y.toFixed(3)), z: flat ? 0 : Number(p.z.toFixed(3)) });
      }
    }

    function onContextMenu(e: MouseEvent) {
      if (!editavel) return;
      e.preventDefault();
      e.stopPropagation();
      const i = pick(e);
      callbacks.onMenuContexto?.(i, e.clientX, e.clientY);
    }

    function onWheel(e: WheelEvent) {
      if (!interativo) return;
      e.preventDefault();
      e.stopPropagation();
      scale = Math.max(0.2, Math.min(4, scale + e.deltaY * 0.001));
      desenhar();
      callbacks.onCamera?.(lerCamera());
    }

    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onCancel);
    canvas.addEventListener('dblclick', onDblClick);
    canvas.addEventListener('contextmenu', onContextMenu);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    const resizeObserver = new ResizeObserver(() => desenhar());
    resizeObserver.observe(canvas);
    return {
      desconectarRedimensionamento: () => resizeObserver.disconnect(),
      removerListeners() {
        canvas.removeEventListener('pointerdown', onDown);
        canvas.removeEventListener('pointermove', onMove);
        canvas.removeEventListener('pointerup', onUp);
        canvas.removeEventListener('pointercancel', onCancel);
        canvas.removeEventListener('dblclick', onDblClick);
        canvas.removeEventListener('contextmenu', onContextMenu);
        canvas.removeEventListener('wheel', onWheel);
      },
    };

  }

  return {
    atualizar(dados, extras = {}) {
      const primeiraVez = dadosAtuais === null;
      dadosAtuais = dados;
      extrasAtuais = extras;
      if (extras.ferramenta) ferramenta = extras.ferramenta;
      if (primeiraVez || extras.sincronizarCamera) {
        aplicarCamera(dados);
      } else if ((dados.plano === '2d') !== flat) {
        this.definirPlano(dados.plano);
      }
      reconstruir();
      void garantirModelos(dados);
    },
    definirPlano(plano) {
      const novoFlat = plano === '2d';
      if (flat !== novoFlat) {
        flat = novoFlat;
        if (flat) {
          salvo3D = { scale, position: root.position.clone(), rotation: root.rotation.clone() };
          camera = orthographic;
          root.position.set(0, 0, 0);
          root.rotation.set(0, 0, 0);
          scale = 1;
        } else {
          camera = perspective;
          if (salvo3D) {
            scale = salvo3D.scale;
            root.position.copy(salvo3D.position);
            root.rotation.copy(salvo3D.rotation);
          }
        }
        reconstruir();
      }
      return lerCamera();
    },
    enquadrar() {
      cancelAnimationFrame(anim);
      root.position.set(0, 0, 0);
      if (flat) root.rotation.set(0, 0, 0);
      else root.rotation.set(THREE.MathUtils.degToRad(20), THREE.MathUtils.degToRad(25), 0);
      scale = 1;
      desenhar();
      return lerCamera();
    },
    focar(indices) {
      if (!dadosAtuais || !indices.length) return lerCamera();
      const centro = new THREE.Vector3();
      let count = 0;
      for (const i of indices) {
        const v = dadosAtuais.vertices[i];
        if (!v) continue;
        centro.add(new THREE.Vector3(v.x, v.y, flat ? 0 : v.z));
        count++;
      }
      if (count > 0) {
        centro.multiplyScalar(1 / count);
        root.position.copy(centro.applyEuler(root.rotation)).negate();
        desenhar();
      }
      return lerCamera();
    },
    iniciarConexao(indice) {
      connectFrom = indice;
    },
    cancelarConexao() {
      connectFrom = -1;
      gestos?.abrir(null);
    },
    animarPosicoes(destinos, onFim) {
      cancelAnimationFrame(anim);
      if (!dadosAtuais) return onFim();
      const inicio = dadosAtuais.vertices.map((v) => ({ x: v.x, y: v.y, z: v.z }));
      const reduzido =
        typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (reduzido || destinos.length !== inicio.length) {
        onFim();
        return;
      }
      const t0 = performance.now();
      const duracao = 360;
      const passo = (agora: number) => {
        if (destruido || !dadosAtuais) return;
        const t = Math.max(0, Math.min(1, (agora - t0) / duracao));
        const u = t * t * (3 - 2 * t);
        dadosAtuais = {
          ...dadosAtuais,
          vertices: dadosAtuais.vertices.map((v, i) => ({
            ...v,
            x: inicio[i].x + (destinos[i].x - inicio[i].x) * u,
            y: inicio[i].y + (destinos[i].y - inicio[i].y) * u,
            z: inicio[i].z + (destinos[i].z - inicio[i].z) * u,
          })),
        };
        reconstruir();
        if (t < 1) anim = requestAnimationFrame(passo);
        else onFim();
      };
      anim = requestAnimationFrame(passo);
    },
    lerCamera,
    paraTela(p) {
      const v = new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(root.matrixWorld).project(camera);
      return { x: ((v.x + 1) * canvas.clientWidth) / 2, y: ((1 - v.y) * canvas.clientHeight) / 2 };
    },
    desenhar,
    destruir() {
      destruido = true;
      cancelAnimationFrame(anim);
      eventosCanvas.desconectarRedimensionamento();
      gestos?.destruir();
      eventosCanvas.removerListeners();
      if (grupoAtual) {
        root.remove(grupoAtual.group);
        grupoAtual.descartar();
        grupoAtual = null;
      }
      for (const cena of cacheModelos.values()) descartarModelo(cena);
      cacheModelos.clear();
      carregandoModelos.clear();
      camadaRotulos.replaceChildren();
      elementosRotulos.clear();
    },
  };
}
