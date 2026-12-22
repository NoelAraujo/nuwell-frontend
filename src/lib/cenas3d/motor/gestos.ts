import type { AncoraMontagem } from '../tipos.ts';
import type { Alvo, ModoDoPalco, OpcoesMotorCena3d, Transformacoes } from './contrato.ts';
import { girarJuntas, moverJuntas, redimensionarJuntas } from './arrasto.ts';
import type { Camera } from './camera.ts';
import type { VistaMotor } from './enquadramento.ts';

const LIMIAR_DE_ARRASTE = 4;
/** Depois de tanto tempo sem girar a roda, o redimensionamento conta como terminado. */
const PAUSA_DA_RODA_MS = 250;

interface Ponto {
  x: number;
  y: number;
}
type Modo = 'nenhum' | 'orbita' | 'pan' | 'peca' | 'giro' | 'pinca';

/** O que o motor oferece aos gestos que só existem no estúdio. */
export interface Estudio extends Pick<OpcoesMotorCena3d, 'aoEscolher' | 'aoTransformar' | 'aoAncorar'> {
  aoAbrirMenu?: OpcoesMotorCena3d['aoAbrirMenu'];
  aoAbrirPeca?: OpcoesMotorCena3d['aoAbrirPeca'];
  modo: () => ModoDoPalco;
  /** Marcas e peças sob o ponto, da frente para trás. */
  alvosEm: (x: number, y: number) => Alvo[];
  pecaEm: (x: number, y: number) => string | null;
  pontoEm: (x: number, y: number) => AncoraMontagem | null;
  planoEm: (x: number, y: number, id: string) => [number, number] | null;
  bloqueada: (id: string) => boolean;
  pecasDoGesto: (id: string) => string[];
  /** Valores atuais das peças, nos campos da montagem. */
  valores: (ids: string[]) => Transformacoes;
  /** Mostra as mudanças já, antes de o dono da cena atualizar os dados. */
  aplicar: (mudancas: Transformacoes) => void;
}

export interface OpcoesGestos {
  canvas: HTMLCanvasElement;
  camera: Camera;
  vista: () => VistaMotor;
  girar: () => boolean;
  /** Tamanho do palco em pixels de layout (não afetado por `transform: scale`). */
  palco: () => { largura: number; altura: number };
  /** Um gesto passou a comandar a câmera. */
  aoAssumirCamera: () => void;
  /** Duplo clique: volta à vista da etapa. */
  restaurar: () => void;
  estudio?: Estudio;
}

/** Liga os gestos do ponteiro ao canvas. Devolve a função que os desliga. */
export function ligarGestos(opcoes: OpcoesGestos): () => void {
  const { canvas, camera, estudio } = opcoes;
  const ponteiros = new Map<number, Ponto>();
  let modo: Modo = 'nenhum';
  let inicio: Ponto = { x: 0, y: 0 };
  let movido = false;
  let direito = false;
  let alvoPeca: string | null = null;
  let vistaInicial: VistaMotor = [];
  let distanciaInicial = 0;
  let ancora: AncoraMontagem | null = null;
  let agarre: [number, number] | null = null;
  let inicial: Transformacoes = {};
  let ultimas: Transformacoes | null = null;
  let esperaDaRoda: ReturnType<typeof setTimeout> | undefined;
  let roda: Transformacoes | null = null;

  /** Pixels de layout: o palco pode estar com `transform: scale` ou zoom. */
  function layout(e: { clientX: number; clientY: number }): Ponto {
    const caixa = canvas.getBoundingClientRect();
    const k = caixa.width ? canvas.clientWidth / caixa.width : 1;
    return { x: (e.clientX - caixa.left) * k, y: (e.clientY - caixa.top) * k };
  }

  /** Peças que o gesto move: as do dono da cena, sem as travadas. Vazio se a agarrada não pode se mover. */
  function pecasLivres(id: string): string[] {
    if (!estudio || estudio.bloqueada(id)) return [];
    const ids = estudio.pecasDoGesto(id);
    return ids.includes(id) ? ids.filter((outra) => !estudio.bloqueada(outra)) : [];
  }
  function transformar(mudancas: Transformacoes, fim: boolean) {
    estudio?.aplicar(mudancas);
    ultimas = fim ? null : mudancas;
    estudio?.aoTransformar?.(mudancas, fim);
  }
  function terminarTransformacao() {
    if (ultimas) transformar(ultimas, true);
  }

  function comecarComPeca(e: PointerEvent, p: Ponto) {
    if (!estudio || direito || !alvoPeca) return;
    if (estudio.modo() === 'ancorar') {
      ancora = estudio.pontoEm(p.x, p.y);
      return;
    }
    const ids = pecasLivres(alvoPeca);
    if (!ids.length) return;
    inicial = estudio.valores(ids);
    agarre = estudio.planoEm(p.x, p.y, alvoPeca);
    modo = e.ctrlKey || e.metaKey ? 'giro' : agarre ? 'peca' : 'nenhum';
  }

  function aoPressionar(e: PointerEvent) {
    const botaoDireito = e.pointerType === 'mouse' && e.button === 2 && !!estudio;
    if (e.pointerType === 'mouse' && e.button !== 0 && !botaoDireito) return;
    const p = layout(e);
    ponteiros.set(e.pointerId, p);
    if (ponteiros.size === 2 && opcoes.girar()) {
      terminarTransformacao();
      const [a, b] = [...ponteiros.values()] as [Ponto, Ponto];
      modo = 'pinca';
      opcoes.aoAssumirCamera();
      distanciaInicial = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      vistaInicial = opcoes.vista().slice();
      canvas.setPointerCapture(e.pointerId);
      return;
    }
    if (ponteiros.size > 1) return;
    inicio = p;
    movido = false;
    direito = botaoDireito;
    ancora = null;
    agarre = null;
    modo = 'nenhum';
    vistaInicial = opcoes.vista().slice();
    alvoPeca = estudio?.pecaEm(p.x, p.y) ?? null;
    comecarComPeca(e, p);
    if (modo === 'nenhum' && opcoes.girar()) modo = e.shiftKey && !direito ? 'pan' : 'orbita';
    // Sem gesto próprio, o clique segue para o slide.
    if (modo !== 'nenhum' || estudio) canvas.setPointerCapture(e.pointerId);
    if (modo === 'nenhum' && !estudio) ponteiros.delete(e.pointerId);
  }

  function moverPeca(p: Ponto) {
    const agora = alvoPeca && estudio?.planoEm(p.x, p.y, alvoPeca);
    if (agora && agarre) transformar(moverJuntas(inicial, agarre, agora), false);
  }
  function aoMover(e: PointerEvent) {
    if (!ponteiros.has(e.pointerId)) return;
    const p = layout(e);
    ponteiros.set(e.pointerId, p);
    if (modo === 'pinca') {
      const [a, b] = [...ponteiros.values()] as [Ponto, Ponto];
      camera.aproximar((vistaInicial[3]! * Math.hypot(a.x - b.x, a.y - b.y)) / distanciaInicial);
      return;
    }
    const dx = p.x - inicio.x;
    const dy = p.y - inicio.y;
    if (!movido && Math.hypot(dx, dy) < LIMIAR_DE_ARRASTE) return;
    if (!movido && (modo === 'orbita' || modo === 'pan')) {
      // A vista pode ter andado desde o toque, se uma transição estava em curso.
      opcoes.aoAssumirCamera();
      vistaInicial = opcoes.vista().slice();
    }
    movido = true;
    if (modo === 'orbita') camera.orbitar(vistaInicial, dx, dy);
    else if (modo === 'pan') camera.deslocar(vistaInicial, dx, dy);
    else if (modo === 'giro' && alvoPeca) transformar(girarJuntas(inicial, alvoPeca, dx, e.shiftKey), false);
    else if (modo === 'peca') moverPeca(p);
  }

  function clicar(e: PointerEvent) {
    if (!estudio) return;
    if (direito) {
      estudio.aoAbrirMenu?.(estudio.alvosEm(inicio.x, inicio.y), e.clientX, e.clientY);
    } else if (estudio.modo() === 'ancorar') {
      if (ancora) estudio.aoAncorar?.(ancora);
    } else estudio.aoEscolher?.(estudio.alvosEm(inicio.x, inicio.y)[0] ?? null, e.shiftKey);
  }
  function aoSoltar(e: PointerEvent) {
    if (!ponteiros.delete(e.pointerId)) return;
    if (!ponteiros.size) {
      if (movido && (modo === 'peca' || modo === 'giro')) terminarTransformacao();
      else if (!movido && e.type === 'pointerup') clicar(e);
    }
    // Com um dedo só não há mais pinça; o próximo toque recomeça o gesto.
    if (!ponteiros.size || modo === 'pinca') modo = 'nenhum';
  }

  function fecharRoda() {
    clearTimeout(esperaDaRoda);
    if (roda) estudio?.aoTransformar?.(roda, true);
    roda = null;
  }
  function redimensionar(ids: string[], delta: number) {
    if (!estudio) return;
    if (roda && ids.some((id) => !(id in roda!))) fecharRoda();
    const novas = redimensionarJuntas(estudio.valores(ids), delta);
    roda = novas;
    estudio.aplicar(novas);
    estudio.aoTransformar?.(novas, false);
    clearTimeout(esperaDaRoda);
    esperaDaRoda = setTimeout(fecharRoda, PAUSA_DA_RODA_MS);
  }
  function aoRolar(e: WheelEvent) {
    const unidade = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? opcoes.palco().altura : 1;
    const quantidade = (e.deltaY || e.deltaX) * unidade;
    if (estudio && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      const p = layout(e);
      const id = estudio.pecaEm(p.x, p.y);
      const ids = id ? pecasLivres(id) : [];
      if (ids.length) return redimensionar(ids, quantidade);
    }
    if (!opcoes.girar()) return;
    e.preventDefault();
    opcoes.aoAssumirCamera();
    camera.aproximar(opcoes.vista()[3]! - quantidade * (e.shiftKey ? 0.016 : 0.08));
  }
  function aoDuploClique(e: MouseEvent) {
    const p = layout(e);
    const id = estudio && estudio.modo() !== 'ancorar' ? estudio.pecaEm(p.x, p.y) : null;
    if (id && estudio?.aoAbrirPeca) estudio.aoAbrirPeca(id);
    else if (opcoes.girar()) opcoes.restaurar();
  }
  const aoAbrirMenuDoNavegador = (e: Event) => e.preventDefault();

  canvas.addEventListener('pointerdown', aoPressionar);
  canvas.addEventListener('pointermove', aoMover);
  canvas.addEventListener('pointerup', aoSoltar);
  canvas.addEventListener('pointercancel', aoSoltar);
  canvas.addEventListener('wheel', aoRolar, { passive: false });
  canvas.addEventListener('dblclick', aoDuploClique);
  if (estudio) canvas.addEventListener('contextmenu', aoAbrirMenuDoNavegador);
  return () => {
    clearTimeout(esperaDaRoda);
    canvas.removeEventListener('pointerdown', aoPressionar);
    canvas.removeEventListener('pointermove', aoMover);
    canvas.removeEventListener('pointerup', aoSoltar);
    canvas.removeEventListener('pointercancel', aoSoltar);
    canvas.removeEventListener('wheel', aoRolar);
    canvas.removeEventListener('dblclick', aoDuploClique);
    canvas.removeEventListener('contextmenu', aoAbrirMenuDoNavegador);
  };
}
