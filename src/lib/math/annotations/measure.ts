import type { CaixaAnotacao, MedidaAnotacao } from './layout.ts';
import type { ComentarioEquacao } from './types.ts';

export interface PreviaNota {
  titulo: string;
  texto?: string;
  resumida: boolean;
}
const cachePrevias = new WeakMap<HTMLElement, { chave: string; previa: PreviaNota }>();

/** Encurta somente a projeção quando o texto não cabe; o documento permanece integral. */
export function prepararPreviasNotas(
  root: HTMLElement,
  comentarios: readonly ComentarioEquacao[],
): Record<string, PreviaNota> {
  const context = document.createElement('canvas').getContext('2d');
  if (!context) return {};
  const linhas = (text: string, width: number, font: string) => {
    context.font = font;
    const rows: string[] = [''];
    for (const token of text.match(/\n|[^\S\n]+|[^\s]+/gu) ?? []) {
      if (token === '\n') {
        rows.push('');
        continue;
      }
      if (token.trim() && rows.at(-1) && context.measureText(rows.at(-1) + token).width > width) rows.push('');
      for (const character of token) {
        const last = rows.length - 1;
        if (rows[last] && context.measureText(rows[last] + character).width > width) rows.push(character);
        else rows[last] += character;
      }
    }
    return rows;
  };
  const result: Record<string, PreviaNota> = {};
  for (const note of root.querySelectorAll<HTMLElement>('.eq-note[data-annotation-comment]')) {
    const comentario = comentarios.find((item) => item.id === note.dataset.annotationComment);
    const title = note.querySelector<HTMLElement>('b');
    if (!comentario || !title) continue;
    const style = getComputedStyle(note),
      titleStyle = getComputedStyle(title);
    const bodyStyle = getComputedStyle(note.querySelector('.eq-note-body') ?? note);
    const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom) + 2;
    const width = Math.max(1, note.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 2);
    const titleHeight = parseFloat(titleStyle.lineHeight) || parseFloat(titleStyle.fontSize) * 1.35;
    const bodyHeight = parseFloat(bodyStyle.lineHeight) || parseFloat(bodyStyle.fontSize) * 1.35;
    // Canvas accepts a font shorthand without the computed line-height/stretch fields.
    const font = (css: CSSStyleDeclaration) => `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
    const titleFont = font(titleStyle),
      bodyFont = font(bodyStyle);
    const available = root.clientHeight * 0.4 - padding;
    const key = JSON.stringify([
      comentario.titulo,
      comentario.texto,
      width,
      available,
      titleFont,
      bodyFont,
      titleHeight,
      bodyHeight,
    ]);
    const cached = cachePrevias.get(note);
    if (cached?.chave === key) {
      result[comentario.id] = cached.previa;
      continue;
    }
    const guardar = (previa: PreviaNota) => {
      cachePrevias.set(note, { chave: key, previa });
      result[comentario.id] = previa;
    };
    const titleRows = linhas(comentario.titulo, width, titleFont);
    const bodyRows = comentario.texto ? linhas(comentario.texto, width, bodyFont) : [];
    if (titleRows.length * titleHeight + bodyRows.length * bodyHeight + 3 <= available) {
      guardar({ titulo: comentario.titulo, texto: comentario.texto, resumida: false });
      continue;
    }
    if (available < titleHeight + bodyHeight + 18) {
      guardar({ titulo: '…', texto: '', resumida: true });
      continue;
    }
    const titleCount = Math.max(
      1,
      Math.min(3, titleRows.length, Math.floor((available - bodyHeight * 2 - 18) / titleHeight)),
    );
    const bodyCount = Math.max(1, Math.floor((available - titleCount * titleHeight - 18) / bodyHeight));
    const excerpt = (text: string, rows: string[], count: number) =>
      rows.length <= count ? text : rows.slice(0, count).join('').trimEnd().replace(/.$/u, '…');
    guardar({
      titulo: excerpt(comentario.titulo, titleRows, titleCount),
      ...(comentario.texto && { texto: excerpt(comentario.texto, bodyRows, bodyCount) }),
      resumida: true,
    });
  }
  return result;
}

/** Mede a projeção atual. As dimensões nunca são acrescentadas ao documento. */
export function medirNotas(root: HTMLElement): Record<string, MedidaAnotacao> {
  return Object.fromEntries(
    Array.from(root.querySelectorAll<HTMLElement>('.eq-note[data-annotation-comment]')).map((element) => {
      return [element.dataset.annotationComment!, { largura: element.offsetWidth, altura: element.offsetHeight }];
    }),
  );
}

const reservasNotas = new WeakMap<HTMLElement, number>();
const cacheAlternativas = new WeakMap<HTMLElement, { chave: string; medidas: Record<string, MedidaAnotacao[]> }>();

/** Mede larguras possíveis fora do slide; a reserva da fórmula independe da escolha final. */
export function medirAlternativasNotas(
  root: HTMLElement,
  comentarios: readonly ComentarioEquacao[],
): Record<string, MedidaAnotacao[]> {
  const notes = [...root.querySelectorAll<HTMLElement>('.eq-note[data-annotation-comment]')];
  const chave = JSON.stringify([
    root.clientWidth,
    root.clientHeight,
    comentarios,
    notes.map((note) => {
      const css = getComputedStyle(note);
      return [css.fontSize, css.fontFamily, css.padding, css.borderWidth];
    }),
  ]);
  const cached = cacheAlternativas.get(root);
  if (cached?.chave === chave) return cached.medidas;
  const sandbox = document.createElement('div');
  sandbox.style.cssText = `position:fixed;left:-100000px;top:0;visibility:hidden;pointer-events:none;width:${root.clientWidth}px;height:${root.clientHeight}px;`;
  sandbox.inert = true;
  sandbox.setAttribute('aria-hidden', 'true');
  document.body.append(sandbox);
  const medidas: Record<string, MedidaAnotacao[]> = {};
  let reserva = 0;
  try {
    for (const original of notes) {
      const comentario = comentarios.find((item) => item.id === original.dataset.annotationComment);
      if (!comentario) continue;
      const clone = original.cloneNode(true) as HTMLElement;
      const originals = [original, ...original.querySelectorAll<HTMLElement>('*')];
      const clones = [clone, ...clone.querySelectorAll<HTMLElement>('*')];
      originals.forEach((element, index) => {
        const css = getComputedStyle(element);
        for (const property of css) clones[index]!.style.setProperty(property, css.getPropertyValue(property));
      });
      clones.forEach((element) => {
        element.style.height = 'auto';
        element.style.width = 'auto';
      });
      clone.querySelector('b')!.style.width = '100%';
      clone.style.position = 'absolute';
      clone.style.inset = 'auto';
      clone.style.left = '0';
      clone.style.top = '0';
      clone.style.maxWidth = 'none';
      clone.querySelectorAll('small').forEach((element) => {
        if (element.textContent?.includes('Prévia resumida')) element.remove();
      });
      clone.querySelector('b')!.textContent = comentario.titulo;
      let body = clone.querySelector<HTMLElement>('.eq-note-body');
      if (!body && comentario.texto) {
        body = document.createElement('span');
        body.className = 'eq-note-body';
        body.style.fontSize = '.85em';
        clone.querySelector('b')!.after(body);
      }
      if (body) body.textContent = comentario.texto ?? '';
      sandbox.append(clone);
      const fontSize = parseFloat(getComputedStyle(original).fontSize);
      const nominal = Math.min(root.clientWidth * 0.3, fontSize * 14);
      const minimum = Math.min(nominal, Math.max(root.clientWidth * 0.14, fontSize * 6));
      const maximum = Math.min(root.clientWidth * 0.46, fontSize * 24);
      const widths = [...new Set([nominal, minimum, (nominal + maximum) / 2, maximum].map(Math.round))];
      medidas[comentario.id] = widths.map((width) => {
        clone.style.width = `${width}px`;
        return { largura: clone.offsetWidth, altura: clone.offsetHeight };
      });
      reserva = Math.max(reserva, medidas[comentario.id]![0]!.altura);
      clone.remove();
    }
  } finally {
    sandbox.remove();
  }
  reservasNotas.set(root, reserva);
  cacheAlternativas.set(root, { chave, medidas });
  return medidas;
}

export interface OpcoesAlturaAnotada {
  alturaFormula: number;
  alturaNota: number;
  temMarcas: boolean;
}

/** Calcula a altura vertical enxuta necessária para exibir a fórmula + anotações sem sobra excessiva. */
export function calcularAlturaAnotada({ alturaFormula, alturaNota, temMarcas }: OpcoesAlturaAnotada): number {
  const baseFormula = Math.max(32, alturaFormula);
  const margemVertical = alturaNota > 0 ? 2 * (alturaNota + 18) + 16 : temMarcas ? 52 : 24;
  return Math.ceil(Math.max(96, baseFormula + margemVertical));
}

function prepararCanvas(root: HTMLElement): void {
  if (!root.classList.contains('eq-annotations-readonly') || !root.parentElement) return;
  const parent = root.parentElement;
  const style = getComputedStyle(parent);
  const px = (value: string) => parseFloat(value) || 0;
  const width = parent.clientWidth - px(style.paddingLeft) - px(style.paddingRight);
  if (width > 0) root.style.setProperty('--eq-largura-base', `${width}px`);

  const formula = root.querySelector<HTMLElement>('.eq-formula-fit > .katex-display');
  const alturaFormula = formula?.offsetHeight ?? 0;
  const alturaNota =
    reservasNotas.get(root) ??
    Math.max(0, ...Array.from(root.querySelectorAll<HTMLElement>('.eq-note'), (note) => note.offsetHeight));
  const temMarcas = Boolean(root.querySelector('svg g'));
  const alturaNecessaria = calcularAlturaAnotada({ alturaFormula, alturaNota, temMarcas });

  root.style.setProperty('--eq-altura-base', `${alturaNecessaria}px`);

  if (!parent.matches('[data-block]') || parent.closest('[data-rolagem]')) {
    return;
  }

  // Se o bloco está numa célula de grade com altura fixa menor do que o conteúdo,
  // recorta para caber exatamente na célula sem transbordar.
  if (parent.scrollHeight > parent.clientHeight + 2) {
    const siblings = [...parent.children].filter(
      (element): element is HTMLElement => element instanceof HTMLElement && element !== root && !element.hidden,
    );
    const reserved =
      siblings.reduce((sum, element) => {
        const css = getComputedStyle(element);
        return sum + element.offsetHeight + px(css.marginTop) + px(css.marginBottom);
      }, 0) +
      siblings.length * px(style.rowGap);
    const height = Math.max(72, parent.clientHeight - px(style.paddingTop) - px(style.paddingBottom) - reserved);
    root.style.setProperty('--eq-altura-base', `${Math.min(alturaNecessaria, height)}px`);
  }
}

function ajustarFormula(root: HTMLElement): void {
  const host = root.querySelector<HTMLElement>('.eq-annotations-equation');
  const frame = host?.querySelector<HTMLElement>('.eq-formula-fit');
  const formula = frame?.querySelector<HTMLElement>('.katex-display');
  if (!host || !frame || !formula || !formula.offsetWidth || !formula.offsetHeight) return;
  const style = getComputedStyle(host);
  const width = host.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
  const height = host.clientHeight - (parseFloat(style.paddingTop) || 0) - (parseFloat(style.paddingBottom) || 0);
  const noteHeight =
    reservasNotas.get(root) ??
    Math.max(0, ...Array.from(root.querySelectorAll<HTMLElement>('.eq-note'), (note) => note.offsetHeight));
  const hasMarks = Boolean(root.querySelector('svg g'));
  const formulaHeight = Math.max(
    height * 0.38,
    Math.min(height * (hasMarks ? 0.75 : 1), height - (noteHeight ? 2 * (noteHeight + 12) : 0)),
  );
  const scale = Math.min(
    1,
    Math.max(0.001, width / formula.offsetWidth),
    Math.max(0.001, formulaHeight / formula.offsetHeight),
  );
  frame.style.width = `${formula.offsetWidth * scale}px`;
  frame.style.height = `${formula.offsetHeight * scale}px`;
  formula.style.scale = String(scale);
}

/** Observa dimensões lógicas; zoom e transformações não podem realimentar o layout. */
export function observarGeometria(root: HTMLElement, atualizar: () => void): () => void {
  let frame = 0;
  const observados = new Set<Element>();
  const agendar = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const reservaAntes = reservasNotas.get(root);
      prepararCanvas(root);
      ajustarFormula(root);
      atualizar();
      if (reservasNotas.get(root) !== reservaAntes) {
        prepararCanvas(root);
        ajustarFormula(root);
        atualizar();
      }
      // O limitador externo deve medir a projeção pronta, após o flush do Svelte.
      queueMicrotask(() => {
        if (root.isConnected) root.dispatchEvent(new Event('contentgeometrychange', { bubbles: true }));
      });
      for (const element of [
        ...root.querySelectorAll('.katex-html, .eq-note'),
        ...(root.parentElement?.children ?? []),
      ]) {
        if (observados.has(element)) continue;
        observados.add(element);
        observer.observe(element);
      }
    });
  };
  const observer = new ResizeObserver(agendar);
  const siblings = new MutationObserver(agendar);
  const fontesCarregadas = () => {
    for (const note of root.querySelectorAll<HTMLElement>('.eq-note')) cachePrevias.delete(note);
    agendar();
  };
  let fullscreenTimer: ReturnType<typeof setTimeout> | undefined;
  const aoMudarTelaCheia = () => {
    agendar();
    if (fullscreenTimer) clearTimeout(fullscreenTimer);
    fullscreenTimer = setTimeout(agendar, 150);
  };
  observer.observe(root);
  if (root.parentElement) {
    observer.observe(root.parentElement);
    siblings.observe(root.parentElement, { childList: true });
  }
  document.fonts?.addEventListener('loadingdone', fontesCarregadas);
  window.addEventListener('resize', agendar);
  document.addEventListener('fullscreenchange', aoMudarTelaCheia);
  agendar();
  return () => {
    cancelAnimationFrame(frame);
    if (fullscreenTimer) clearTimeout(fullscreenTimer);
    observer.disconnect();
    siblings.disconnect();
    document.fonts?.removeEventListener('loadingdone', fontesCarregadas);
    window.removeEventListener('resize', agendar);
    document.removeEventListener('fullscreenchange', aoMudarTelaCheia);
  };
}

/** Inclui a caixa tipográfica inteira, inclusive o espaço de frações e matrizes. */
export function medirCaixaFormula(root: HTMLElement): CaixaAnotacao | undefined {
  const formula = root.querySelector<HTMLElement>('.katex-html');
  if (!formula) return undefined;
  const area = root.getBoundingClientRect(),
    box = formula.getBoundingClientRect();
  if (!area.width || !area.height) return undefined;
  return {
    x: (box.left - area.left) / area.width,
    y: (box.top - area.top) / area.height,
    largura: box.width / area.width,
    altura: box.height / area.height,
  };
}
