import { contrastRatio, contrastText, mix, parseColor, toHex, compositeOver } from '../../block-studio/cores.ts';
import { PALETA_GRUPOS, type ArestaGrafo, type VerticeGrafo } from '../../grafos/tipos.ts';

export function temaGrafo(fundo = '#ffffff', acento = '#2463c5', tinta = '#243c30') {
  const escuro = contrastText(fundo) === '#ffffff';
  const extremo = escuro ? '#ffffff' : '#000000';
  function ajustar(cor: string, minimo: number) {
    for (let i = 0; i <= 20; i++) {
      const tom = mix(cor, extremo, i / 20);
      if (contrastRatio(tom, fundo) >= minimo) return tom;
    }
    return extremo;
  }
  const vertice = ajustar(escuro ? mix(acento, extremo, 0.46) : acento, 4.5);
  const texto = ajustar(tinta, 4.5);
  return {
    fundo,
    vertice,
    texto,
    letra: contrastText(vertice),
    aresta: ajustar(mix(texto, fundo, 0.38), 3),
    ativo: ajustar(escuro ? '#ffbd6a' : '#b84c06', 3),
    // Na busca o contraste vem de apagar o resto: o visitado fica no destaque cheio.
    visitado: vertice,
    grupos: PALETA_GRUPOS.map((c) => ajustar(c, 3)),
  };
}

/** Durante a busca, o que ainda não foi visitado recua para perto do fundo. */
export const apagar = (cor: string, tema: { fundo: string }, quanto = 0.78) => mix(cor, tema.fundo, quanto);

export type TemaGrafo = ReturnType<typeof temaGrafo>;
export const temaClaro = temaGrafo();
export { contrastText };

export function corVertice(v: VerticeGrafo, tema: TemaGrafo) {
  return v.cor || (v.grupo ? tema.grupos[(v.grupo - 1) % tema.grupos.length]! : tema.vertice);
}

/** Cor própria da aresta, ou undefined para a comum. */
export function corAresta(a: ArestaGrafo, tema: TemaGrafo) {
  return a.cor || (a.destaque === 1 ? tema.vertice : a.destaque === 2 ? tema.ativo : undefined);
}

// O fundo do bloco prevalece sobre o do slide. Nunca persistir as cores calculadas no deck.
export function observarTemaGrafo(el: HTMLElement, aplicar: (tema: TemaGrafo) => void) {
  let anterior = '';
  function atualizar() {
    const css = getComputedStyle(el);
    const ler = (nome: string) => css.getPropertyValue(nome).trim();
    const cor = (...nomes: string[]) => {
      for (const nome of nomes) {
        const rgb = parseColor(ler(nome));
        if (rgb) return toHex(rgb);
      }
      return undefined;
    };
    const papel = compositeOver(ler('--slide-bg-papel'), cor('--panel') ?? '#ffffff');
    const fundo = compositeOver(ler('--blk-fundo'), papel);
    const acento = cor('--blk-secundaria', '--deck-accent', '--accent');
    const tinta = cor('--deck-ink', '--ink');
    const chave = [fundo, acento, tinta].join('/');
    if (chave === anterior) return;
    anterior = chave;
    aplicar(temaGrafo(fundo, acento, tinta));
  }
  const observer = new MutationObserver(atualizar);
  for (let pai: HTMLElement | null = el.parentElement; pai; pai = pai.parentElement) {
    observer.observe(pai, { attributes: true, attributeFilter: ['style', 'class', 'data-theme', 'data-accent'] });
  }
  atualizar();
  return { destroy: () => observer.disconnect() };
}
