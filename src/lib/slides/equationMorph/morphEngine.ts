/**
 * Mathematical Morph Transition Engine (FLIP Pipeline)
 *
 * Orchestrates seamless FLIP (First, Last, Invert, Play) transitions between
 * two consecutive LaTeX mathematical expressions.
 *
 * Pipeline:
 *   1. Render destination `toLatex` into an invisible offscreen wrapper to
 *      determine target layout.
 *   2. Annotate atoms of both source and target KaTeX trees via
 *      `annotateTokens()`.
 *   3. Match tokens into surviving pairs, exiting atoms, and entering atoms
 *      via `matchTokens()`.
 *   4. Measure FIRST positions of matched and exiting tokens no frame de
 *      origem, relative to the active container.
 *   5. Clone exiting tokens as absolutely positioned "ghost" overlays.
 *   6. Swap destination tree into visible container alongside ghosts.
 *   7. Measure LAST positions of matched tokens in their new layout.
 *   8. Apply INVERT transforms (negative offsets) to place matched tokens
 *      back at their starting positions.
 *   9. Force paint and trigger PLAY phase: remove transforms with CSS
 *      transitions, fade-in entering, fade-out ghosts, fade-in chrome.
 *  10. Await completion and cleanup transition artifacts.
 *  11. Re-annotate final DOM state ready for subsequent transitions.
 *
 * ---------------------------------------------------------------------------
 * DIVERGÊNCIA DELIBERADA em relação ao mockup `slides_transitions`
 * ---------------------------------------------------------------------------
 * Quem voa aqui é SEMPRE o nó do frame de DESTINO, nunca o de origem.
 *
 * O mockup transferia o `<span>` de origem para dentro da árvore nova
 * (`toEl.parentNode.replaceChild(fromToken.el, toEl)`) para "preservar a
 * identidade do DOM". Isso não é requisito: o FLIP precisa de dois
 * retângulos — o FIRST vem do token casado no frame antigo, medido antes da
 * troca — e não do mesmo elemento.
 *
 * A troca foi feita porque a versão com transferência deixa na árvore final
 * spans que o KaTeX construiu para OUTRO contexto tipográfico. Nas equações
 * testadas o markup da folha era idêntico nos dois contextos e nada
 * quebrava, mas o risco é real quando o span em si carrega o contexto (por
 * exemplo `mord` vs `mord text`, ou mudança de estilo de script).
 *
 * ATENÇÃO ao histórico, para não se enganar de novo: esta mudança **não**
 * foi o que corrigiu o bug de "símbolo no lugar errado" reportado em
 * 2026-09-06. Ela entrou por uma hipótese que a medição depois derrubou —
 * frames capturados no navegador antes e depois são visualmente idênticos.
 * O artefato vinha de a ESTRUTURA do KaTeX (barra de fração, delimitadores)
 * aparecer instantânea e opaca na posição final enquanto os átomos ainda
 * voavam, fazendo o quadro intermediário ler como uma equação pronta e
 * errada; a correção está no CSS (`tm-flight-dim` e `tm-chrome-in` em
 * `morphStyles.css`).
 *
 * Se algum dia valer reaproximar do mockup, reverter isto é seguro desde
 * que `morphEngine.test.ts` continue passando — ele trava a árvore final
 * como sendo exatamente o render limpo do destino.
 * ---------------------------------------------------------------------------
 *
 * Portado de `mockup/slides_transitions/src/morph/morphEngine.ts` para o V2
 * do nuwell-frontend.
 */

import { coresDoTemaNoDom, coresDoTemaNoLatex } from '../../math/coresFormula.ts';
import katex from 'katex';
import { annotateTokens, type Token } from './tokenAnnotator';
import { matchTokens, type MatchedPair, type MatchResult } from './tokenMatcher';
import { measurePositions } from './flipAnimator';

export type MorphStyle = 'fade' | 'box' | 'slide' | 'zoom';

export interface MorphEngineOpts {
  /** Visible presentation container where rendered equations appear. */
  current: HTMLElement;
  /** Hidden offscreen scratch container used for destination layout pre-rendering. */
  hidden: HTMLElement;
}

export interface FlightDelta {
  text: string;
  dx: number;
  dy: number;
}

/**
 * Elementos que o KaTeX desenha como ESTRUTURA, não como átomo: barras de
 * fração, radicais, sublinhados e delimitadores esticados. Não têm
 * `data-tok`, então não entram no casamento nem voam — apareceriam de uma
 * vez na posição final enquanto os átomos ainda estão em trânsito. São
 * marcados com `tm-chrome-in` para surgir junto com os tokens que entram.
 */
const CHROME_SELECTOR = [
  '.frac-line',
  '.overline-line',
  '.underline-line',
  '.delimsizing',
  '.delimsizinginner',
  '.stretchy',
  '.sqrt .hide-tail',
].join(', ');

const DEFAULT_FADE_DURATION_MS = 400;
const DEFAULT_FLIP_DURATION_MS = 650;
const CLEANUP_MARGIN_MS = 60;
const MIN_FLIGHT_DELTA_PX = 0.5;

function durationMs(el: HTMLElement, varName: string, fallback: number): number {
  const raw = getComputedStyle(el).getPropertyValue(varName).trim();
  const ms = parseFloat(raw);
  return Number.isFinite(ms) && ms > 0 ? ms : fallback;
}

/** O `.katex` renderizado dentro de `container` (ou o próprio container). */
function katexRootOf(container: HTMLElement): HTMLElement {
  return container.querySelector<HTMLElement>('.katex') ?? container;
}

/** Adiciona `tm-<fase>-<estilo>` quando o estilo tem variante própria (`fade` não tem). */
function addStyleClass(el: HTMLElement, phase: 'enter' | 'exit', style: MorphStyle): void {
  if (style !== 'fade') el.classList.add(`tm-${phase}-${style}`);
}

/**
 * `data-style` é uma string livre no DOM — não vale `as MorphStyle`. Valor
 * desconhecido cai em `fade`, que é o estilo sem classe extra.
 */
function morphStyleOf(value: string | undefined): MorphStyle {
  return value === 'box' || value === 'slide' || value === 'zoom' ? value : 'fade';
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => resolve());
    });
  });
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * High-performance KaTeX mathematical morphing coordinator. Holds a single
 * pair of containers (visible + hidden scratch) and tracks the most recent
 * frame's LaTeX + annotated tokens.
 */
export class MorphEngine {
  private readonly current: HTMLElement;
  private readonly hidden: HTMLElement;
  private lastLatex: string | null = null;
  private lastTokens: Token[] | null = null;
  /** Geração da morphTo mais recente; uma morphTo superada não grava estado ao terminar. */
  private generation = 0;

  /** Flight trajectory deltas from the most recent morphTo operation. */
  public lastFlight: FlightDelta[] = [];

  constructor(opts: MorphEngineOpts) {
    this.current = opts.current;
    this.hidden = opts.hidden;
  }

  /**
   * Renders a static equation into the visible container without animation.
   *
   * @param latex - Mathematical LaTeX string to render.
   * @param displayMode - Whether to render in KaTeX display (block) mode.
   */
  renderInitial(latex: string, displayMode = true): void {
    this.generation++;
    this.current.innerHTML = '';
    katex.render(coresDoTemaNoLatex(latex), this.current, {
      displayMode,
      throwOnError: false,
    });
    coresDoTemaNoDom(this.current);

    try {
      this.lastTokens = annotateTokens(katexRootOf(this.current));
    } catch {
      this.lastTokens = [];
    }
    this.lastLatex = latex;
  }

  /**
   * Animates a fluid transition from the currently displayed equation frame
   * to `toLatex`.
   *
   * @param toLatex - Destination mathematical LaTeX string.
   * @param displayMode - Whether to render in KaTeX display mode.
   */
  async morphTo(toLatex: string, displayMode = true): Promise<void> {
    const generation = ++this.generation;
    if (this.lastLatex === null) {
      this.renderInitial(toLatex, displayMode);
      return;
    }
    if (this.lastLatex === toLatex) {
      return;
    }

    // Em movimento reduzido, mantém o mesmo passo sem animar os termos.
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      this.renderInitial(toLatex, displayMode);
      return;
    }

    const style = morphStyleOf(this.current.dataset.style);

    // Step 1: Render destination offscreen to compute natural typography layout
    const wrap = document.createElement('div');
    const width = this.current.clientWidth || this.current.offsetWidth || 800;
    wrap.style.width = `${width}px`;
    wrap.style.position = 'absolute';
    wrap.style.left = '-10000px';
    wrap.style.top = '0';
    wrap.style.pointerEvents = 'none';
    this.hidden.appendChild(wrap);

    katex.render(coresDoTemaNoLatex(toLatex), wrap, {
      displayMode,
      throwOnError: false,
    });
    coresDoTemaNoDom(wrap);
    const toRoot = katexRootOf(wrap);

    // Step 2: Annotate tokens of the destination AST
    let toTokens: Token[];
    try {
      toTokens = annotateTokens(toRoot);
    } catch {
      this.current.innerHTML = wrap.innerHTML;
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
      this.lastLatex = toLatex;
      this.lastTokens = [];
      return;
    }

    // Step 3: Match tokens between frames
    const fromTokens = this.lastTokens ?? [];
    const matchResult: MatchResult = matchTokens(fromTokens, toTokens);
    const { matched, exiting, entering } = matchResult;

    // Reset leftover styles and animation classes on source elements
    for (const t of fromTokens) {
      t.el.style.transform = '';
      t.el.style.opacity = '';
      t.el.classList.remove(
        'tm-flying',
        'tm-exiting',
        'tm-entering',
        'tm-enter-box',
        'tm-enter-slide',
        'tm-enter-zoom',
        'tm-exit-box',
        'tm-exit-slide',
        'tm-exit-zoom',
      );
    }

    // Step 4: Measure FIRST positions of surviving and exiting tokens
    const firstRectsMatched = measurePositions(
      matched.map((m) => m.fromToken),
      this.current,
    );
    const firstRectsExiting = measurePositions(exiting, this.current);

    // Prepare entering tokens for entry transition
    for (const t of entering) {
      t.el.style.opacity = '0';
      t.el.classList.add('tm-entering');
      addStyleClass(t.el, 'enter', style);
    }

    // Step 5: Clone exiting tokens as ghost overlays at their initial coordinates
    const ghosts = exiting.map((t) => {
      const rect = firstRectsExiting.get(t.id);
      const ghost = t.el.cloneNode(true) as HTMLElement;
      ghost.classList.add('tm-ghost');
      ghost.classList.remove('tm-flying', 'tm-entering');
      addStyleClass(ghost, 'exit', style);
      ghost.style.position = 'absolute';
      ghost.style.margin = '0';
      ghost.style.transform = '';
      ghost.style.left = `${rect ? rect.left : 0}px`;
      ghost.style.top = `${rect ? rect.top : 0}px`;
      return ghost;
    });

    // Step 6: SWAP destination tree into the visible container
    // Preserva a altura já ocupada pelas linhas vistas. No fim do slide, trocar
    // uma fração alta por uma linha curta não pode reduzir o scrollTop nativo
    // antes de a animação terminar. A unidade em acompanha a escala do texto.
    const fontSize = parseFloat(getComputedStyle(this.current).fontSize);
    if (fontSize > 0) this.current.style.minHeight = `${this.current.offsetHeight / fontSize}em`;
    this.current.innerHTML = '';
    while (wrap.firstChild) {
      this.current.appendChild(wrap.firstChild);
    }
    if (wrap.parentNode) {
      wrap.parentNode.removeChild(wrap);
    }
    for (const ghost of ghosts) {
      this.current.appendChild(ghost);
    }
    // Depois da troca o DOM visível JÁ É o destino: registra o estado agora, para
    // uma morphTo reentrante partir dos tokens vivos (e não de um quadro antigo) e
    // para getLastLatex() nunca regredir enquanto o voo termina.
    this.lastLatex = toLatex;
    this.lastTokens = toTokens;

    // Step 7: Measure LAST positions — nos nós de DESTINO, que são os que
    // ficam na árvore final e portanto os que vão voar.
    const lastRectsMatched = measurePositions(
      matched.map((m) => m.toToken),
      this.current,
    );

    // Step 8: INVERT phase: apply offsets so elements appear at their previous positions
    this.lastFlight = [];
    const flying: HTMLElement[] = [];

    for (const m of matched) {
      // FIRST vem do frame antigo, LAST do novo: é o par de retângulos que
      // define o voo, sem precisar mover nenhum span entre as árvores.
      const first = firstRectsMatched.get(m.fromToken.id);
      const last = lastRectsMatched.get(m.toToken.id);
      if (!first || !last) continue;

      const dx = first.left - last.left;
      const dy = first.top - last.top;
      this.lastFlight.push({ text: m.toToken.text, dx, dy });

      if (Math.abs(dx) >= MIN_FLIGHT_DELTA_PX || Math.abs(dy) >= MIN_FLIGHT_DELTA_PX) {
        m.toToken.el.style.transform = `translate(${dx}px, ${dy}px)`;
        flying.push(m.toToken.el);
      }
    }

    // Force style recalc to ensure initial inverted positions are committed
    if (flying.length > 0) {
      flying[0].getBoundingClientRect();
    }
    await nextFrame();

    // Step 9: PLAY phase: activate transition classes and clear offsets
    const chrome = Array.from(this.current.querySelectorAll<HTMLElement>(CHROME_SELECTOR));
    for (const el of chrome) {
      el.classList.add('tm-chrome-in');
    }
    for (const el of flying) {
      el.classList.add('tm-flying');
    }
    for (const m of matched) {
      m.toToken.el.style.transform = '';
    }
    for (const t of entering) {
      t.el.classList.remove('tm-entering');
      t.el.style.opacity = '';
    }
    for (const ghost of ghosts) {
      ghost.classList.add('tm-exiting');
    }

    // Await transition completion
    const fadeMs = durationMs(this.current, '--tm-morph-duration', DEFAULT_FADE_DURATION_MS);
    const flipMs = durationMs(this.current, '--tm-flip-duration', DEFAULT_FLIP_DURATION_MS);
    await wait(Math.max(fadeMs, flipMs) + CLEANUP_MARGIN_MS);

    // Uma morphTo posterior já limpou a árvore (innerHTML = '') e é dona do estado.
    if (generation !== this.generation) return;

    // Step 10: Cleanup transition classes and ghost overlays
    for (const m of matched) {
      m.toToken.el.classList.remove('tm-flying');
    }
    for (const el of chrome) {
      el.classList.remove('tm-chrome-in');
    }
    for (const ghost of ghosts) {
      if (ghost.parentNode) {
        ghost.parentNode.removeChild(ghost);
      }
    }

    // Step 11: Re-annotate final DOM tree for the next morph transition
    try {
      this.lastTokens = annotateTokens(katexRootOf(this.current));
    } catch {
      this.lastTokens = matched.map((m) => m.toToken).concat(entering);
    }
    this.lastLatex = toLatex;
  }

  /**
   * Resets internal engine state when switching to an entirely new slide or
   * equation block.
   */
  reset(): void {
    this.generation++;
    this.lastLatex = null;
    this.lastTokens = null;
    this.lastFlight = [];
  }

  /** Returns the LaTeX string of the currently rendered frame. */
  getLastLatex(): string | null {
    return this.lastLatex;
  }

  /** Returns a read-only list of annotated tokens from the active frame. */
  getLastTokens(): readonly Token[] {
    return this.lastTokens ?? [];
  }
}

export type { MatchedPair, MatchResult };
