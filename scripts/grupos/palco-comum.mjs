/**
 * Apoio do grupo "palco". Cada caso veio de um arquivo próprio, que subia Vite e Chrome e carregava o
 * app num navegador novo. Aqui o servidor, o Chrome e a aba são um só; o que se refaz por caso é o
 * armazenamento do navegador (zerado) e a cópia do deck (intacta), com UMA carga do app. Assim um caso
 * que falha no meio não passa preferências, janelas nem estado de módulo ao seguinte.
 */
export function carregador(grupo, cenarios) {
  return async (cenario, { viewport = { width: 1440, height: 960 }, tempoLimite = 30_000 } = {}) => {
    const indice = Object.keys(cenarios).indexOf(cenario);
    if (indice < 0) throw new Error(`cenário desconhecido: ${cenario}`);
    const { page } = grupo;
    // Aba deixada por um caso anterior (ex.: o HTML exportado).
    for (const outra of page.context().pages()) if (outra !== page) await outra.close();
    const url = grupo.url(await grupo.novaCopia());
    // Página da mesma origem sem o app: nada regrava preferências ao sair enquanto apagamos.
    await page.goto(new URL('/package.json', url).href);
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    await page.setViewportSize(viewport);
    page.setDefaultTimeout(tempoLimite);
    grupo.erros.length = 0;
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.locator('#main-preview [data-block]').first().waitFor();
    const irParaOSlide = async () => {
      await page.evaluate(async (indice) => {
        (await import('/src/lib/state/editor.svelte.ts')).editor.active = indice;
      }, indice);
      await page.locator(`#main-preview [data-block="${cenarios[cenario].blocos[0].i}"]`).waitFor();
    };
    await irParaOSlide();
    return {
      page,
      indice,
      irParaOSlide,
      /** id numérico do slide no editor (o que o estúdio pede). */
      slide: await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return editor.slides[editor.active].id;
      }),
    };
  };
}
