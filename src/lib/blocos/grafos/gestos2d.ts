// Gestos do editor 2D pensados para touchpad: linha que segue o cursor sem segurar e alças ao passar o mouse.

export interface PontoTela {
  x: number;
  y: number;
}

export interface NoTela extends PontoTela {
  id: string;
  raio: number;
}

export interface Gestos2d {
  /** Nó com a ligação em aberto, esperando o destino. */
  origem: () => string | null;
  abrir: (id: string | null) => void;
  seguir: (p: PontoTela | null) => void;
  /** Liga ou desliga as alças e redesenha tudo sobre o quadro atual. */
  desenhar: (ativo: boolean) => void;
  destruir: () => void;
}

const SVG = 'http://www.w3.org/2000/svg';
const ALCANCE = 22;

export function criarGestos2d(opcoes: {
  canvas: HTMLCanvasElement;
  nos: () => NoTela[];
  cor: () => string;
  mover: (id: string, e: PointerEvent, fim: boolean) => void;
  apagar: (id: string) => void;
}): Gestos2d {
  const { canvas } = opcoes;
  const camada = document.createElementNS(SVG, 'svg');
  camada.setAttribute('class', 'grafos-gestos');
  camada.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none';
  canvas.parentElement?.append(camada);

  let ativo = false;
  let origem: string | null = null;
  let cursor: PontoTela | null = null;
  let sobre: string | null = null;
  let movendo: string | null = null;

  function no(tag: string, atributos: Record<string, string | number>, texto?: string) {
    const el = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(atributos)) el.setAttribute(k, String(v));
    if (texto) el.textContent = texto;
    camada.append(el);
    return el as SVGElement;
  }

  function alca(n: NoTela, tipo: 'mover' | 'apagar', simbolo: string) {
    const x = n.x + (tipo === 'mover' ? -1 : 1) * (n.raio + 6);
    const y = n.y - n.raio - 6;
    const bola = no('circle', { cx: x, cy: y, r: 11, fill: '#fff', stroke: opcoes.cor(), 'stroke-width': 2, 'data-alca': tipo });
    bola.style.cssText = `pointer-events:auto;cursor:${tipo === 'mover' ? 'move' : 'pointer'};touch-action:none`;
    no('text', { x, y, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': 14, fill: '#1b2130' }, simbolo);
    bola.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (tipo === 'apagar') {
        sobre = null;
        opcoes.apagar(n.id);
        return;
      }
      movendo = n.id;
      // A alça é recriada a cada quadro: o arraste é acompanhado pela janela.
      const andar = (ev: PointerEvent) => opcoes.mover(n.id, ev, false);
      const soltar = (ev: PointerEvent) => {
        window.removeEventListener('pointermove', andar);
        window.removeEventListener('pointerup', soltar);
        window.removeEventListener('pointercancel', soltar);
        movendo = null;
        opcoes.mover(n.id, ev, true);
      };
      window.addEventListener('pointermove', andar);
      window.addEventListener('pointerup', soltar);
      window.addEventListener('pointercancel', soltar);
    });
  }

  function desenhar() {
    camada.replaceChildren();
    if (!ativo) return;
    const nos = opcoes.nos();
    const anel = (n: NoTela) =>
      no('circle', { cx: n.x, cy: n.y, r: n.raio + 6, fill: 'none', stroke: opcoes.cor(), 'stroke-width': 3, 'stroke-dasharray': '5 4' });
    const de = nos.find((n) => n.id === origem);
    if (de) {
      anel(de);
      if (cursor) {
        const alvo = nos.find((n) => n !== de && Math.hypot(n.x - cursor!.x, n.y - cursor!.y) <= n.raio + 10);
        const fim = alvo ?? cursor;
        no('line', { x1: de.x, y1: de.y, x2: fim.x, y2: fim.y, stroke: opcoes.cor(), 'stroke-width': 3, opacity: 0.7 });
        if (alvo) anel(alvo);
      }
    }
    const h = movendo ? undefined : nos.find((n) => n.id === sobre);
    if (h) {
      anel(h);
      alca(h, 'mover', '✥');
      alca(h, 'apagar', '×');
    }
  }

  function passar(e: PointerEvent) {
    if (!ativo || movendo) return;
    const r = canvas.getBoundingClientRect();
    const p = { x: e.clientX - r.left, y: e.clientY - r.top };
    const perto = opcoes.nos().find((n) => Math.hypot(n.x - p.x, n.y - p.y) <= n.raio + ALCANCE)?.id ?? null;
    if (perto === sobre && !origem) return;
    sobre = perto;
    if (origem) cursor = p;
    desenhar();
  }
  canvas.addEventListener('pointermove', passar);

  return {
    origem: () => origem,
    abrir(id) {
      origem = id;
      cursor = null;
      desenhar();
    },
    seguir(p) {
      cursor = p;
      desenhar();
    },
    desenhar(novoAtivo) {
      ativo = novoAtivo;
      desenhar();
    },
    destruir() {
      canvas.removeEventListener('pointermove', passar);
      camada.remove();
    },
  };
}
