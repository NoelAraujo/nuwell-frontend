// Caso do grupo blocos (veio de scripts/timeline-render-browser.test.mjs).
// MEMÓRIA: não remover este import. Execute via npm test -- scripts/timeline-render-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { aguardarAssentar, aguardarCondicao, aguardarFontes } from '../lib/aguardar.mjs';
import { subirEditor, abrirNavegador, raizDaSessao } from '../lib/sessao-de-teste.mjs';

const eventos = [
  { quando: '1957', titulo: '\\textbf{Primeiro satélite}', texto: 'A órbita satisfaz $v^2 = GM/r$.' },
  { quando: '1961', titulo: 'Primeiro humano no espaço', texto: 'Yuri Gagarin completa uma órbita da Terra.' },
  { quando: '1965', titulo: 'Primeira caminhada espacial', texto: 'Alexei Leonov sai da cápsula.' },
  { quando: '1969', titulo: 'Pouso na Lua', texto: 'A Apollo 11 pousa na Lua.' },
  { quando: '1971', titulo: 'Estação espacial', texto: 'Uma nova etapa da exploração.' },
  { quando: '1998', titulo: 'Estação internacional', texto: 'Cooperação entre países.' },
];
const dados = { eventos, destaque: 0, cor: '#1676c8' };
const registros = [
  { f: 'nuwell/deck/1', v: 3, t: 'Timeline renderizador', sw: 960, sh: 720 },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'HISTÓRIA' },
    g: {
      base: 'coluna',
      colunas: [1, 1],
      linhas: [1, 4],
      areas: [
        ['faixa', 'faixa'],
        ['horizontal', 'vertical'],
      ],
    },
  },
  { i: 'faixa', T: 'timeline', d: dados },
  {
    i: 'horizontal',
    T: 'timeline',
    d: { ...dados, eventos: eventos.slice(0, 3), destaque: 1, escala: 'proporcional' },
  },
  { i: 'vertical', T: 'timeline', d: { ...dados, eventos: eventos.slice(0, 3), destaque: 1, orientacao: 'vertical' } },
];

test('timeline: célula real, escalas, densidade, MathText e integração ao DeckSlide', { timeout: 120000 }, async () => {
  const root = await raizDaSessao();
  const previous = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
  try {
    await mkdir(join(root, 'projetos/demo'), { recursive: true });
    await writeFile(join(root, 'projetos/demo/deck.ndjson'), registros.map((x) => JSON.stringify(x)).join('\n') + '\n');
    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Timeline fixture temporária</title>
      ${['fonts', 'tokens', 'layers', 'base', 'composition', 'content-scale', 'skeleton'].map((x) => `<link rel="stylesheet" href="/src/styles/${x}.css">`).join('')}
      <style>body{padding:16px}#integration{width:min(960px,100%);aspect-ratio:4/3}#integration>.deck-slide{height:100%}
      #sandbox{width:960px;height:600px;max-width:none;margin-top:20px}#sandbox>.deck-board{padding:0}
      #cell{width:900px;height:340px;position:relative;flex:none;overflow:hidden}
      html[data-fixture-dark] #integration,html[data-fixture-dark] #sandbox{--panel:#17232d;--deck-ink:#edf4f8;--deck-text:#d6e2ea;--deck-muted:#a7bdcd;--deck-faint:#7a94a6;background:var(--panel)}
      </style></head><body><div id="integration"></div><div class="deck-slide" id="sandbox"><div class="deck-board"><div id="cell"></div></div></div>
      <script type="module">
      import {mount,unmount,tick} from 'svelte';
      import Timeline from '/src/lib/blocos/timeline/Timeline.svelte';
      import DeckSlide from '/src/lib/components/DeckSlide.svelte';
      import {abrir} from '/src/lib/deck/ndjson.ts';
      const projeto=new URLSearchParams(location.search).get('projeto');
      const result=await fetch('/api/projetos/'+projeto).then(r=>r.json());
      const parsed=abrir(result.texto);if(!parsed.ok)throw Error(parsed.erro);
      const slide=parsed.deck.slides[0];
      mount(DeckSlide,{target:document.querySelector('#integration'),props:{slide,projeto,skeleton:false,showLabels:false}});
      let instancia;
      window.mostrar=async(dados,opcoes={})=>{if(instancia)await unmount(instancia);instancia=mount(Timeline,{target:document.querySelector('#cell'),props:{dados,estatico:false,...opcoes}});await tick();};
      window.redimensionar=async(w,h)=>{const cell=document.querySelector('#cell');cell.style.width=w+'px';cell.style.height=h+'px';await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));};
      window.mostrarTrechos=(orientacao, inteira=false)=>{
        const slides=Array.from({length:3},(_,i)=>({...slide,id:i+10,
          grid:{colunas:[1],linhas:[1],areas:[['trecho']]},
          blocks:[{id:'trecho',type:'timeline',data:{linha:'demo',orientacao,detalhe:false,
            visaoLinha:inteira?'inteira':'trechos',eventos:[{quando:String(2000+i),titulo:'Evento '+i}]}}]}));
        const faixa=document.createElement('div');
        faixa.id='trechos';
        faixa.style.cssText='display:grid;grid-template-columns:repeat(3,minmax(0,1fr));width:720px';
        document.body.append(faixa);
        const instancias=slides.map(item=>{
          const target=document.createElement('div');faixa.append(target);
          return mount(DeckSlide,{target,props:{slide:item,slidesDaTimeline:slides,skeleton:false,ariaHidden:true}});
        });
        return async()=>{for(const instancia of instancias)await unmount(instancia);faixa.remove();};
      };
      window.pronto=true;
      </script></body></html>`;
    server = await subirEditor({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, host: '127.0.0.1', port: 0 },
      plugins: [
        {
          name: 'timeline-browser-fixture',
          configureServer(vite) {
            vite.middlewares.use('/timeline-fixture.html', async (_req, res, next) => {
              try {
                res.setHeader('Content-Type', 'text/html');
                res.end(await vite.transformIndexHtml('/timeline-fixture.html', html));
              } catch (erro) {
                next(erro);
              }
            });
          },
        },
      ],
    });
    await server.listen();
    browser = await abrirNavegador({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1120, height: 1050 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', (erro) => errors.push(erro.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/timeline-fixture.html?projeto=demo`, {
      waitUntil: 'networkidle',
    });
    await page.waitForFunction(() => window.pronto);
    const current = page.locator('#cell .timeline');
    const mostrar = async (patch = {}, opcoes = {}) => {
      await page.evaluate(async ({ dados, opcoes }) => window.mostrar(dados, opcoes), {
        dados: { ...dados, ...patch },
        opcoes,
      });
      await current.waitFor();
      await aguardarFontes(page);
      await aguardarAssentar(page, { alvo: '#cell .timeline' });
    };
    const redimensionar = async (w, h) => {
      await page.evaluate(async ([w, h]) => window.redimensionar(w, h), [w, h]);
      await aguardarAssentar(page, { alvo: '#cell .timeline' });
    };
    const medir = async () =>
      current.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const labels = [...el.querySelectorAll('.rotulo')]
          .filter((n) => n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden')
          .map((n) => {
            const b = n.getBoundingClientRect();
            return {
              x: b.x - r.x,
              y: b.y - r.y,
              w: b.width,
              h: b.height,
              lado: n.dataset.timelineLado,
              densidade: n.dataset.timelineDensidade,
            };
          });
        const painel = el.querySelector('[data-timeline-painel]');
        const b = painel?.getBoundingClientRect();
        const trilho = el.querySelector('svg.trilho'),
          eixo = el.querySelector('.eixo');
        const s = trilho?.getBoundingClientRect();
        return {
          w: r.width,
          h: r.height,
          localW: el.clientWidth,
          localH: el.clientHeight,
          labels,
          trilho: trilho
            ? {
                w: s.width,
                h: s.height,
                localW: trilho.clientWidth,
                x2: eixo.x2.baseVal.value,
                stroke: getComputedStyle(eixo).stroke,
                strokeWidth: parseFloat(getComputedStyle(eixo).strokeWidth),
              }
            : null,
          font: parseFloat(getComputedStyle(el).fontSize),
          painel:
            painel && getComputedStyle(painel).visibility !== 'hidden'
              ? {
                  x: b.x - r.x,
                  y: b.y - r.y,
                  w: b.width,
                  h: b.height,
                  scroll: painel.scrollHeight,
                  client: painel.clientHeight,
                }
              : null,
        };
      });
    const verificarLimites = (m) => {
      assert.ok(m.w > 0 && m.h > 0);
      if (m.trilho) {
        assert.ok(
          Math.abs(m.trilho.w - m.w) <= 1 && Math.abs(m.trilho.h - m.h) <= 1,
          'SVG ocupa a célula inteira, sem herdar dimensão global dos ícones',
        );
        assert.notEqual(m.trilho.stroke, 'none', 'linha tem cor de traço visível');
        assert.ok(m.trilho.strokeWidth > 0, 'traço da linha tem espessura positiva');
        assert.ok(m.trilho.x2 <= m.trilho.localW + 1, 'extremidade da linha fica dentro do viewport SVG');
      }
      for (const l of m.labels)
        assert.ok(l.x >= -1 && l.y >= -1 && l.x + l.w <= m.w + 1 && l.y + l.h <= m.h + 1, 'rótulo cabe na célula');
      if (m.painel) {
        assert.ok(m.painel.y >= -1 && m.painel.y + m.painel.h <= m.h + 1, 'painel cabe na célula');
        for (const l of m.labels)
          assert.ok(l.y + l.h <= m.painel.y + 1 || l.x + l.w <= m.painel.x + 1, 'painel não cobre os rótulos');
      }
      for (let i = 0; i < m.labels.length; i++)
        for (let j = i + 1; j < m.labels.length; j++) {
          const a = m.labels[i],
            b = m.labels[j];
          if (a.lado !== b.lado) continue;
          assert.ok(
            a.x + a.w <= b.x + 1 || b.x + b.w <= a.x + 1 || a.y + a.h <= b.y + 1 || b.y + b.h <= a.y + 1,
            'rótulos do mesmo lado não se sobrepõem',
          );
        }
    };
    await page.locator('#integration .timeline').nth(2).waitFor();
    assert.equal(await page.locator('#integration .d-timeline').count(), 3, 'os três blocos são renderizados na grade');
    await page.locator('#integration [data-timeline-densidade="titulo"]').first().waitFor();
    for (const orientacao of ['horizontal', 'vertical'])
      for (const escala of ['uniforme', 'proporcional']) {
        await mostrar({ orientacao, escala });
        for (const [w, h] of [
          [900, 340],
          [450, 300],
          [900, 85],
          [170, 380],
          [100, 50],
        ]) {
          await redimensionar(w, h);
          verificarLimites(await medir());
        }
      }
    await redimensionar(900, 340);
    await mostrar();
    assert.ok((await current.locator('.rotulo').count()) > 0, 'a medição de sobreposição cobre rótulos reais');
    await current.locator('strong').first().waitFor();
    await current.locator('[data-equacao-latex]').first().waitFor();
    const base = await medir();
    assert.ok(base.labels.length > 0, 'há rótulos DOM medidos na célula ampla');
    assert.ok(
      base.painel && base.painel.scroll <= base.painel.client + 1,
      'painel tem altura natural, sem rolagem interna',
    );
    await redimensionar(900, 85);
    assert.equal((await medir()).painel, null, 'faixa fina dispensa painel de detalhe');
    await redimensionar(900, 340);
    await redimensionar(450, 340);
    assert.ok(Math.abs((await medir()).font - base.font) < 0.1, 'fonte usa papel do slide, não largura da célula');
    await redimensionar(900, 340);
    await page.locator('#sandbox').evaluate((el) => {
      el.style.setProperty('--deck-content-scale', '1.25');
      el.style.setProperty('--deck-slide-content-scale', '1.2');
    });
    await aguardarCondicao(
      page,
      (base) => {
        const el = document.querySelector('#cell .timeline');
        return el !== null && Math.abs(parseFloat(getComputedStyle(el).fontSize) / base - 1.5) < 0.03;
      },
      base.font,
      { mensagem: 'as duas escalas não multiplicaram a fonte' },
    );
    assert.ok(
      Math.abs((await medir()).font / base.font - 1.5) < 0.03,
      'as duas escalas multiplicam a fonte exatamente uma vez',
    );
    await page.locator('#sandbox').evaluate((el) => {
      el.style.removeProperty('--deck-content-scale');
      el.style.removeProperty('--deck-slide-content-scale');
      el.style.zoom = '.75';
    });
    await aguardarAssentar(page, { alvo: '#cell .timeline' });
    const zoom = await medir();
    verificarLimites(zoom);
    assert.ok(Math.abs(zoom.localW - base.localW) < 1, 'zoom visual não altera medidas locais da célula');
    await page.locator('#sandbox').evaluate((el) => el.style.removeProperty('zoom'));
    for (const quantidade of [0, 1, 2]) {
      await mostrar({ eventos: eventos.slice(0, quantidade) });
      verificarLimites(await medir());
      if (!quantidade) await current.getByText('Adicionar eventos').waitFor();
    }
    await mostrar({
      eventos: [
        { quando: 'Origem', titulo: 'Sem ano' },
        { quando: 'Fim', titulo: 'Sem número' },
      ],
      escala: 'proporcional',
    });
    assert.equal(
      await current.getAttribute('data-timeline-escala'),
      'uniforme',
      'sem ano nem valor a escala proporcional cai no espaçamento igual',
    );
    await current
      .getByRole('status')
      .getByText(/Sem datas numéricas/)
      .waitFor();
    verificarLimites(await medir());
    await mostrar({ destaque: 2 }, { estatico: true });
    const staticText = await current.innerText();
    assert.match(staticText, /caminhada espacial/);
    await page.emulateMedia({ media: 'print' });
    assert.match(await current.innerText(), /caminhada espacial/);
    await page.emulateMedia({ media: 'screen' });
    await mostrar();
    await current.locator('[data-timeline-evento="4"]').click();
    assert.equal(await current.getAttribute('data-timeline-selecionado'), '4');
    await page.emulateMedia({ media: 'print' });
    await page.waitForFunction(() => document.querySelector('#cell .timeline')?.dataset.timelineSelecionado === '0');
    assert.equal(await current.getAttribute('data-timeline-selecionado'), '0', 'impressão restaura destaque inicial');
    await page.emulateMedia({ media: 'screen' });
    await page.waitForFunction(() => document.querySelector('#cell .timeline')?.dataset.timelineSelecionado === '4');
    assert.equal(
      await current.getAttribute('data-timeline-selecionado'),
      '4',
      'fim da impressão restaura seleção temporária',
    );
    await mostrar({ revelacao: 'foco' }, { etapa: 2, animar: true });
    assert.equal(await current.getAttribute('data-timeline-selecionado'), '2');
    assert.equal(await current.locator('[data-timeline-evento]').count(), eventos.length);
    const marco = current.getByRole('button', { name: '1965 · Primeira caminhada espacial' });
    await marco.press('ArrowRight');
    const proximo = current.getByRole('button', { name: '1969 · Pouso na Lua' });
    assert.equal(await proximo.evaluate((el) => el.matches(':focus-visible')), true);
    assert.match(await current.locator('[aria-live="polite"]').textContent(), /1969 · Pouso na Lua/);
    assert.equal(await current.getAttribute('data-timeline-selecionado'), '3');
    assert.equal(await current.locator('.progresso').evaluate((el) => getComputedStyle(el).transitionDuration), '0s');
    await mostrar({ revelacao: 'um-a-um' }, { etapa: 2 });
    assert.equal(await current.locator('[data-timeline-evento]').count(), 3);
    await current.locator('[data-timeline-evento="2"]').press('End');
    assert.equal(await current.getAttribute('data-timeline-selecionado'), '2');
    await mostrar({ revelacao: 'um-a-um', destaque: 1 }, { estatico: true });
    assert.equal(await current.getAttribute('data-timeline-selecionado'), '1');
    assert.equal(await current.locator('.evento').count(), eventos.length);
    await mostrar({ marcador: 'losango', cor: '#1676c8' });
    assert.equal(
      await current.locator('.progresso').evaluate((el) => getComputedStyle(el).stroke),
      'rgb(22, 118, 200)',
    );
    assert.notEqual(
      await current
        .locator('.marcador')
        .first()
        .evaluate((el) => getComputedStyle(el).transform),
      'none',
    );
    assert.ok(await current.locator('.detalhe [data-equacao-latex]').count());
    assert.match(await current.locator('.detalhe h3 strong').textContent(), /Primeiro satélite/);
    const evidence = 'docs/evidencias/timeline';
    await mkdir(evidence, { recursive: true });
    await page.locator('#integration').screenshot({ path: join(evidence, 'fase02-desktop.png') });
    await page.locator('html').evaluate((el) => (el.dataset.fixtureDark = 'true'));
    assert.equal(
      await page
        .locator('#integration .timeline')
        .first()
        .evaluate((el) => getComputedStyle(el).color),
      'rgb(237, 244, 248)',
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await aguardarAssentar(page, { alvo: '#integration' });
    await page.locator('#integration').screenshot({ path: join(evidence, 'fase02-mobile.png') });
    for (const orientacao of ['horizontal', 'vertical']) {
      await page.evaluate((orientacao) => {
        window.removerTrechos = window.mostrarTrechos(orientacao);
      }, orientacao);
      const trechos = page.locator('#trechos [data-timeline-trecho]');
      await trechos.nth(2).waitFor();
      await page.waitForFunction(() =>
        [...document.querySelectorAll('#trechos .timeline')].every(
          (el) => Number(el.querySelector('.eixo').getAttribute('x2')) > 0,
        ),
      );
      assert.equal(
        await trechos
          .nth(1)
          .locator('.vizinho.anterior')
          .textContent()
          .then((s) => s.trim()),
        `${orientacao === 'horizontal' ? '◀' : '▲'} 2000`,
      );
      assert.match(await trechos.nth(1).locator('.vizinho.seguinte').textContent(), /2002/);
      assert.equal(await trechos.nth(1).locator('.ponta').count(), 0);
      const eixos = await trechos.evaluateAll(
        (els, orientacao) =>
          els.map((el) => {
            const eixo = el.querySelector('.eixo');
            return {
              inicio: orientacao === 'horizontal' ? eixo.x1.baseVal.value : eixo.y1.baseVal.value,
              fim: orientacao === 'horizontal' ? eixo.x2.baseVal.value : eixo.y2.baseVal.value,
              tamanho: orientacao === 'horizontal' ? el.clientWidth : el.clientHeight,
              transversal: orientacao === 'horizontal' ? eixo.y1.baseVal.value : eixo.x1.baseVal.value,
            };
          }),
        orientacao,
      );
      assert.equal(eixos[0].fim, eixos[0].tamanho);
      assert.equal(eixos[1].inicio, 0);
      assert.equal(eixos[0].transversal, eixos[1].transversal);
      await page.evaluate(() => window.removerTrechos());
    }
    await page.evaluate(() => {
      window.removerTrechos = window.mostrarTrechos('horizontal', true);
    });
    const inteira = page.locator('#trechos .timeline').nth(1);
    await inteira.locator('.evento').nth(2).waitFor();
    assert.equal(await inteira.getAttribute('data-timeline-selecionado'), '1');
    await page.evaluate(() => window.removerTrechos());
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await server?.close();
    if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = previous;
    await rm(root, { recursive: true, force: true });
  }
});
