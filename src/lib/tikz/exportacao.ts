const preparacoesPendentes = new Set<Promise<unknown>>();
let exportacoesEmAndamento = 0;

/** Indica que renderizadores montados durante a captura devem ignorar o carregamento lazy. */
export function exportacaoEmAndamento(): boolean {
  return exportacoesEmAndamento > 0;
}

function aguardarFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

/** Registra a compilação/renderização atual para que uma captura aguarde o resultado. */
export function registrarPreparacaoFigura<T>(tarefa: Promise<T>): Promise<T> {
  preparacoesPendentes.add(tarefa);
  void tarefa.then(
    () => preparacoesPendentes.delete(tarefa),
    () => preparacoesPendentes.delete(tarefa),
  );
  return tarefa;
}

function esperarFigurasProntas(raiz: ParentNode, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const node = raiz as Node;
    const SELETOR_PENDENTE = '[data-tikz-pendente], [data-mermaid-pendente]';
    const SELETOR_FIGURA = '.tikz-figure, .mermaid-figure';
    const descrever = () =>
      [...raiz.querySelectorAll<HTMLElement>(SELETOR_PENDENTE)]
        .map((wrapper) => {
          const figura = wrapper.querySelector<HTMLElement>(SELETOR_FIGURA);
          const nome = figura?.classList.contains('mermaid-figure') ? 'Mermaid' : 'TikZ';
          return figura
            ? `${figura.getAttribute('aria-label') ?? nome}:${figura.dataset.state ?? 'montando'}`
            : `${nome}:componente ainda não montado`;
        })
        .join(', ');
    const prontas = () => {
      const wrappers = [...raiz.querySelectorAll<HTMLElement>(SELETOR_PENDENTE)];
      const figuras = wrappers.map((wrapper) => wrapper.querySelector<HTMLElement>(SELETOR_FIGURA));
      return figuras.every((figura) => figura && ['ready', 'error'].includes(figura.dataset.state ?? ''));
    };

    let encerrada = false;
    const observer = new MutationObserver(checar);
    const timer = setTimeout(() => {
      finalizar(
        new Error(
          `Tempo esgotado aguardando figuras TikZ/Mermaid (${timeoutMs} ms): ${descrever() || 'nenhuma figura terminou de renderizar'}.`,
        ),
      );
    }, timeoutMs);
    function finalizar(erro?: Error) {
      if (encerrada) return;
      encerrada = true;
      clearTimeout(timer);
      observer.disconnect();
      if (erro) reject(erro);
      else resolve();
    }
    function checar() {
      if (prontas()) finalizar();
    }
    observer.observe(node, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-state'] });
    checar();
  });
}

async function aguardarPreparacoesPendentes(timeoutMs: number, erros: unknown[]): Promise<void> {
  const prazo = Date.now() + timeoutMs;
  while (preparacoesPendentes.size) {
    const lote = [...preparacoesPendentes];
    const restante = prazo - Date.now();
    if (restante <= 0) throw new Error(`Tempo esgotado aguardando ${lote.length} preparação(ões) TikZ.`);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const resultado = await Promise.race([
      Promise.allSettled(lote),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`Tempo esgotado aguardando ${lote.length} preparação(ões) TikZ.`)),
          restante,
        );
      }),
    ]);
    if (timer) clearTimeout(timer);
    for (const item of resultado) {
      if (item.status === 'rejected' && !(item.reason instanceof DOMException && item.reason.name === 'AbortError'))
        erros.push(item.reason);
    }
  }
}

/** Espera TikZ e imagens raster dentro da raiz antes de captura/impressão/exportação. */
export async function prepararFigurasParaExportacao(raiz: ParentNode = document, timeoutMs = 60_000): Promise<void> {
  exportacoesEmAndamento += 1;
  const erros: unknown[] = [];
  try {
    raiz.dispatchEvent(new CustomEvent('nuwell:preparar-figuras', { bubbles: true }));
    await aguardarFrame();
    await esperarFigurasProntas(raiz, timeoutMs);

    // Uma mudança de configuração pode substituir uma tarefa enquanto outra termina.
    await aguardarPreparacoesPendentes(timeoutMs, erros);

    const imagens = [...raiz.querySelectorAll('img')];
    await Promise.all(
      imagens.map(async (imagem) => {
        if (!imagem.getAttribute('src') && !imagem.currentSrc) return;
        // Fora da tela, uma imagem preguiçosa nunca carregaria e a espera não acabaria.
        imagem.loading = 'eager';
        if (!imagem.complete) {
          await new Promise<void>((resolve) => {
            imagem.addEventListener('load', () => resolve(), { once: true });
            imagem.addEventListener('error', () => resolve(), { once: true });
          });
        }
        if (imagem.complete && imagem.naturalWidth === 0) {
          erros.push(new Error(`Imagem não carregou: ${imagem.currentSrc || imagem.src}`));
        } else if (imagem.complete && typeof imagem.decode === 'function') {
          try {
            await imagem.decode();
          } catch (erro) {
            erros.push(erro);
          }
        }
      }),
    );

    for (const figura of raiz.querySelectorAll<HTMLElement>(
      '.tikz-figure[data-state="error"], .mermaid-figure[data-state="error"]',
    )) {
      const mensagem = figura.querySelector('.tikz-figure__error, .mermaid-figure__error')?.textContent?.trim();
      erros.push(new Error(mensagem || 'Uma figura TikZ/Mermaid não pôde ser renderizada.'));
    }

    if (erros.length) throw new AggregateError(erros, 'Falha ao preparar figuras para exportação.');
  } finally {
    exportacoesEmAndamento -= 1;
    raiz.dispatchEvent(new CustomEvent('nuwell:finalizar-exportacao', { bubbles: true }));
  }
}

// O navegador não aguarda Promises em beforeprint; ainda assim, o evento força o
// renderer lazy e inicia a preparação para a captura nativa da impressão.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeprint', () => {
    void prepararFigurasParaExportacao().catch((erro) =>
      console.warn('[nuwell:tikz] Falha ao preparar figuras para impressão:', erro),
    );
  });
}
