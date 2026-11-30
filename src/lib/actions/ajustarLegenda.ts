/** Legendas começam no papel secundário do slide e só diminuem se não couberem.
 * A medição usa pixels de layout, independentes da escala visual do palco.
 */
const TETO_SOBREPOSTA = 0.22;
const TETO_ABAIXO = 0.35;
export function ajustarLegenda(legenda: HTMLElement, inicial: { ativo: boolean; chave: string }) {
  let opcoes = inicial;
  let quadro = 0;
  let encerrado = false;
  const figura = legenda.parentElement;
  let midiaObservada: HTMLElement | null = null;

  function limpar() {
    legenda.style.removeProperty('max-height');
    legenda.style.removeProperty('--legenda-linhas');
    delete legenda.dataset.legendaCortada;
  }

  function agendar() {
    if (!encerrado && !quadro) quadro = requestAnimationFrame(ajustar);
  }

  function ajustar() {
    quadro = 0;
    limpar();
    try {
      medir();
    } finally {
      delete legenda.dataset.legendaMedindo;
    }
  }

  function medir() {
    if (!opcoes.ativo) legenda.style.removeProperty('font-size');
    if (!opcoes.ativo || legenda.hidden || !figura) return;
    const midia = figura.querySelector<HTMLElement>(':scope > .figure-media');
    const slide = legenda.closest<HTMLElement>('.deck-slide');
    if (!midia || !slide?.offsetWidth) return;
    const estilo = getComputedStyle(legenda);
    const abaixo = estilo.position !== 'absolute';
    const canto = figura.dataset.posicaoLegenda && figura.dataset.posicaoLegenda !== 'faixa';
    const teto = abaixo ? TETO_ABAIXO : canto ? 0.4 : TETO_SOBREPOSTA;
    if (midia !== midiaObservada) {
      if (midiaObservada) tamanho.unobserve(midiaObservada);
      tamanho.observe(midia);
      midiaObservada = midia;
    }
    // Nunca mais alta que o bloco: enquanto a imagem carrega, a área dela chega a
    // medir várias vezes a altura da figura por um quadro.
    const altura = () => Math.min(midia.offsetHeight, figura.clientHeight);
    const desejada = parseFloat(estilo.getPropertyValue('--deck-font-secundario'));
    if (!Number.isFinite(desejada) || desejada <= 0) return;
    const minima = desejada * 0.35;
    const aplicar = (letra: number) => legenda.style.setProperty('font-size', `${letra.toFixed(2)}px`);
    // Abaixo da imagem a legenda divide a altura com ela: a imagem cresce quando a
    // letra encolhe, por isso a medida é refeita a cada tentativa.
    const cabe = () =>
      !altura() || (legenda.offsetHeight <= altura() * teto + 0.5 && legenda.scrollWidth <= legenda.clientWidth + 1);
    aplicar(desejada);
    if (cabe()) return;
    aplicar(minima);
    if (!cabe()) {
      // Quantas linhas do texto cabem no teto, descontado o resto da legenda (fonte, rótulo, margens).
      const limite = altura() * teto;
      const corpo = legenda.querySelector<HTMLElement>('.figure-caption-text');
      const linha = parseFloat(getComputedStyle(legenda).lineHeight) || minima * 1.4;
      const resto = legenda.offsetHeight - (corpo?.offsetHeight ?? 0);
      legenda.style.setProperty('--legenda-linhas', String(Math.max(1, Math.floor((limite - resto) / linha))));
      legenda.style.setProperty('max-height', `${Math.floor(limite)}px`);
      legenda.dataset.legendaCortada = '';
      return;
    }
    let menor = minima,
      maior = desejada;
    for (let i = 0; i < 10; i++) {
      const meio = (menor + maior) / 2;
      aplicar(meio);
      if (cabe()) menor = meio;
      else maior = meio;
    }
    aplicar(menor);
  }

  legenda.dataset.legendaMedindo = '';
  // Observa a figura, e não a legenda: mudar a letra muda a legenda e faria um laço.
  const tamanho = new ResizeObserver(agendar);
  if (figura) tamanho.observe(figura);
  const texto = new MutationObserver(agendar);
  texto.observe(legenda, { childList: true, characterData: true, subtree: true });
  figura?.addEventListener('load', agendar, true);
  void document.fonts.ready.then(agendar);
  agendar();
  return {
    update(proximo: typeof inicial) {
      opcoes = proximo;
      agendar();
    },
    destroy() {
      encerrado = true;
      cancelAnimationFrame(quadro);
      tamanho.disconnect();
      texto.disconnect();
      figura?.removeEventListener('load', agendar, true);
      limpar();
      legenda.style.removeProperty('font-size');
      delete legenda.dataset.legendaMedindo;
    },
  };
}
