// Casos sintéticos de dispositivo-zoom-pisca-browser, sobre o deck do grupo.
import { assert, aguardarCondicao } from './grupo.mjs';
import { preparar } from './fundos-comum.mjs';

// `aguardarAssentar` nunca veria zero animações no editor: a entrada da estrutura
// (`fill: both`) e os esqueletos das miniaturas ficam em document.getAnimations().
// Esperamos só a caixa do alvo ficar parada por alguns quadros.
async function aguardarLayout(page, seletor, timeout = 8000) {
  // Zera a medição anterior: chamadas seguidas com o mesmo seletor precisam
  // esperar quadros novos, não reaproveitar a estabilidade da chamada passada.
  await page.evaluate(() => {
    window.__assentarLayout = null;
  });
  await page.waitForFunction(
    (sel) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      const r = el.getBoundingClientRect();
      const atual = `${r.x}|${r.y}|${r.width}|${r.height}|${el.scrollHeight}|${el.scrollWidth}|${el.scrollTop}`;
      const estado = (window.__assentarLayout ??= { sel, anterior: null, estaveis: 0 });
      if (estado.sel !== sel) Object.assign(estado, { sel, anterior: null, estaveis: 0 });
      estado.estaveis = atual === estado.anterior ? estado.estaveis + 1 : 0;
      estado.anterior = atual;
      return estado.estaveis >= 3;
    },
    seletor,
    { polling: 'raf', timeout },
  );
}

export async function zoomSemPiscar(grupo, cenarios, selecionar) {
  const { page } = await preparar(grupo, cenarios, 'zoom', { viewport: { width: 1440, height: 1000 } });
  await aguardarLayout(page, '.main-preview .deck-slide');
  const estilo = await page.addStyleTag({ content: '.estrutura-flutuante { display: none !important; }' });
  if (selecionar)
    await page
      .locator('.main-preview [data-block=zd]')
      .first()
      .click({ position: { x: 30, y: 30 } });
  // A cena (viva ou estática) precisa estar desenhada: é o que deixa o canvas visível.
  await aguardarCondicao(
    page,
    () => {
      const dispositivo = document.querySelector('.main-preview .dispositivo');
      const canvas = dispositivo?.querySelector('canvas');
      return (
        dispositivo?.dataset.pronto === 'true' && Boolean(canvas) && getComputedStyle(canvas).visibility === 'visible'
      );
    },
    undefined,
    { timeout: 30000, mensagem: 'a cena do dispositivo não ficou pronta' },
  );

  await page.evaluate(() => {
    const slide = document.querySelector('.main-preview .deck-slide');
    const amostras = (window.__amostras = []);
    const mutacoes = (window.__mutacoes = { zoom: 0, canvas: 0, attrs: [] });
    const h1 = () => slide.querySelector('[data-block=zt] h1');
    const host = () => slide.querySelector('.dispositivo');
    new MutationObserver((lista) => {
      for (const m of lista) {
        if (m.target.matches?.('canvas')) mutacoes.canvas += 1;
        else if (m.attributeName === 'style' && m.target.closest?.('[data-block=zt]')) mutacoes.zoom += 1;
        else if (m.target.matches?.('.dispositivo'))
          mutacoes.attrs.push(`${m.attributeName}=${m.target.getAttribute(m.attributeName)}`);
      }
    }).observe(slide, {
      attributes: true,
      subtree: true,
      attributeFilter: ['style', 'width', 'height', 'data-pronto', 'data-live'],
    });
    // Amostra no ResizeObserver: ele roda depois do layout e ANTES da pintura do quadro, então só vê estados que chegam à
    // tela (um setTimeout/rAF próprio podia cair entre a mudança do slider e o `fit` e contar um estado nunca pintado).
    const laco = () => amostrar();
    const amostrar = () => {
      const t = h1(),
        d = host(),
        c = d?.querySelector('canvas');
      if (t && d) {
        const r = d.getBoundingClientRect();
        amostras.push({
          t: performance.now(),
          fonte: parseFloat(getComputedStyle(t).fontSize),
          altura: Math.round(t.getBoundingClientRect().height),
          zoom: Number(getComputedStyle(t).zoom) || 1,
          transbordo: Math.max(0, t.parentElement.scrollHeight - t.parentElement.clientHeight),
          larg: Math.round(r.width),
          alt: Math.round(r.height),
          canvasVisivel: c ? getComputedStyle(c).visibility === 'visible' : null,
          pronto: d.dataset.pronto,
          live: d.dataset.live,
          secW: Math.round(t.parentElement.getBoundingClientRect().width),
          secH: Math.round(t.parentElement.getBoundingClientRect().height),
          colunas: getComputedStyle(slide.querySelector('.deck-content')).gridTemplateColumns,
          escala: getComputedStyle(slide).getPropertyValue('--deck-content-scale'),
          blocoD:
            Math.round(d.parentElement.getBoundingClientRect().width) +
            'x' +
            Math.round(d.parentElement.getBoundingClientRect().height),
        });
      }
    };
    const alvo = h1();
    const observador = new ResizeObserver(laco);
    observador.observe(alvo);
    observador.observe(alvo.parentElement);
    observador.observe(slide.querySelector('.dispositivo'));
    laco();
  });

  // Varredura como o slider arrastado de verdade: um passo a cada 16 ms, em tarefa de timer como um evento de ponteiro (mudar dentro de um rAF atrasaria o encaixe em 1 quadro só por causa do teste), 100% → 200% → 100% em passos de 2,5%.
  await page.evaluate(async () => {
    const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
    const passos = [
      ...Array.from({ length: 41 }, (_, k) => 1 + k * 0.025),
      ...Array.from({ length: 40 }, (_, k) => 2 - (k + 1) * 0.025),
    ];
    for (const v of passos) {
      contentScale.set(v);
      await new Promise((r) => setTimeout(r, 16));
    }
  });
  await aguardarLayout(page, '.main-preview .deck-slide');
  // O ResizeObserver amostra antes da pintura; espera o número de amostras parar de crescer.
  await aguardarCondicao(
    page,
    () => {
      const total = window.__amostras.length;
      const estado = (window.__amostrasEstaveis ??= { total: -1, iguais: 0 });
      estado.iguais = total === estado.total ? estado.iguais + 1 : 0;
      estado.total = total;
      return estado.iguais >= 3;
    },
    undefined,
    { timeout: 8000, mensagem: 'as amostras do zoom não estabilizaram' },
  );
  const { amostras, mutacoes } = await page.evaluate(() => ({
    amostras: window.__amostras,
    mutacoes: window.__mutacoes,
  }));

  // Inversão = a altura do título muda de sentido DENTRO de uma mesma subida/descida do zoom (valores iguais não contam).
  const alturas = amostras.map((a) => a.altura);
  let inversoes = 0,
    ultimaDir = 0;
  for (let i = 1; i < alturas.length; i += 1) {
    const dif = alturas[i] - alturas[i - 1];
    if (!dif) continue;
    const dir = Math.sign(dif);
    if (ultimaDir && dir !== ultimaDir && Math.abs(dif) > 6) inversoes += 1;
    ultimaDir = dir;
  }
  const semCanvas = amostras.filter((a) => a.canvasVisivel === false).length;
  const tamanhosDispositivo = new Set(amostras.map((a) => `${a.larg}x${a.alt}`));
  console.log(
    `\n[${selecionar ? 'selecionado' : 'sem seleção'}] quadros=${amostras.length} inversões do título=${inversoes} quadros sem canvas visível=${semCanvas} tamanhos distintos do dispositivo=${tamanhosDispositivo.size} mutações(zoom título=${mutacoes.zoom}, canvas=${mutacoes.canvas}) attrs=${JSON.stringify(mutacoes.attrs.slice(0, 12))}`,
  );
  console.log(alturas.join(','));
  const transbordos = amostras.filter((a) => a.transbordo > 1);
  assert.equal(
    transbordos.length,
    0,
    `o título transbordou o bloco em ${transbordos.length} quadros (até ${Math.max(0, ...transbordos.map((a) => a.transbordo))}px)`,
  );
  assert.ok(inversoes <= 2, `o título alternou de tamanho ${inversoes}x durante o zoom`);
  assert.equal(semCanvas, 0, `o canvas do dispositivo sumiu em ${semCanvas} quadros`);
  await estilo.evaluate((el) => el.remove());
}
