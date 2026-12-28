// Esperas condicionais para os testes de navegador (substituem `page.waitForTimeout`).
//
// Regra: espere o EFEITO que a pausa fixa estava cobrindo, não um tempo. Uma pausa fixa falha quando a
// máquina está lenta e desperdiça tempo quando está rápida.
//
//   import { aguardarAssentar, aguardarSalvo, aguardarCondicao, aguardarFontes } from './aguardar.mjs';
//
// ATENÇÃO: `page.waitForFunction(async () => ...)` avalia a função UMA vez e ignora o valor retornado
// (testado). Para condição assíncrona, use `aguardarCondicao`, que repete a verificação de verdade.

const PASSO_MS = 50;

const dormir = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Repete `funcao` (avaliada no navegador, pode ser async) até retornar verdadeiro ou estourar o prazo.
 * Substitui "dorme X ms até o valor mudar". Em caso de prazo estourado, o erro mostra a mensagem.
 *
 * @param {import('playwright').Page} page
 * @param {(argumento: any) => unknown | Promise<unknown>} funcao
 * @param {unknown} [argumento]
 * @param {{ timeout?: number, mensagem?: string }} [opcoes]
 */
export async function aguardarCondicao(page, funcao, argumento, { timeout = 8000, mensagem } = {}) {
  const limite = Date.now() + timeout;
  let ultimo;
  for (;;) {
    ultimo = await page.evaluate(funcao, argumento);
    if (ultimo) return ultimo;
    if (Date.now() >= limite) {
      throw new Error(
        `${mensagem ?? 'condição não atendida'} (esperou ${timeout} ms; último valor: ${JSON.stringify(ultimo)})`,
      );
    }
    await dormir(PASSO_MS);
  }
}

/**
 * Espera o layout assentar: nenhuma animação/transição em curso e a caixa do alvo (e a rolagem) sem
 * mudar por `quadros` quadros seguidos. Substitui "dorme 300 ms para o encaixe/animação terminar".
 *
 * @param {import('playwright').Page} page
 * @param {{ alvo?: string, quadros?: number, timeout?: number }} [opcoes] `alvo` é um seletor CSS
 *   (padrão: `.main-preview`).
 */
export async function aguardarAssentar(page, { alvo = '.main-preview', quadros = 3, timeout = 8000 } = {}) {
  const assentou = await page.evaluate(
    ({ alvo, quadros, timeout }) =>
      new Promise((resolve) => {
        const inicio = performance.now();
        const medir = () => {
          const el = document.querySelector(alvo);
          if (!el) return 'ausente';
          const r = el.getBoundingClientRect();
          return `${r.x}|${r.y}|${r.width}|${r.height}|${el.scrollHeight}|${el.scrollWidth}`;
        };
        let anterior = medir();
        let estaveis = 0;
        const quadro = () => {
          const atual = medir();
          // Animação com `fill: both` já terminada continua listada por getAnimations(): só conta a que ainda corre.
          const semAnimacao = document
            .getAnimations()
            .every(
              (a) =>
                a.playState === 'finished' || a.playState === 'idle' || a.effect?.getTiming().iterations === Infinity,
            );
          estaveis = atual !== 'ausente' && atual === anterior && semAnimacao ? estaveis + 1 : 0;
          anterior = atual;
          if (estaveis >= quadros) return resolve(true);
          if (performance.now() - inicio > timeout) return resolve(false);
          requestAnimationFrame(quadro);
        };
        requestAnimationFrame(quadro);
      }),
    { alvo, quadros, timeout },
  );
  if (!assentou) throw new Error(`o layout de "${alvo}" não assentou em ${timeout} ms`);
}

/**
 * Espera o autosave gravar tudo (estado "salvo" e nenhuma edição pendente). Substitui "dorme 800–1000 ms
 * para o autosave".
 */
export async function aguardarSalvo(page, { timeout = 10000 } = {}) {
  await aguardarCondicao(
    page,
    async () => {
      const { autossave } = await import('/src/lib/projetos/autossave.svelte.ts');
      return autossave.estado === 'salvo' && !autossave.pendente;
    },
    undefined,
    { timeout, mensagem: 'o autosave não terminou de gravar' },
  );
}

/** Espera as fontes carregarem (útil antes de medir texto). */
export async function aguardarFontes(page) {
  await page.evaluate(() => document.fonts.ready);
}

/**
 * Abre a mesa de slides, que começa recolhida no dock. Use quando o teste olha ou arrasta as miniaturas;
 * só para trocar de slide, `dispatchEvent('click')` na miniatura basta e não cobre o palco.
 */
export async function abrirMesaDeSlides(page) {
  await page.locator('.mesa-slides').waitFor();
  if (await page.locator('.mesa-slides.is-collapsed').count()) await page.locator('.mesa-title').click();
  await page.locator('#mesa-body').waitFor({ state: 'visible' });
  await aguardarAssentar(page, { alvo: '#mesa-body' });
}
