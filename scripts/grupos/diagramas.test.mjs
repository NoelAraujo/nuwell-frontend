// Grupo de diagramas: Mermaid, grafos 3D e reentrada do morph de equações.
// TEST_CONCURRENCY=1 npm test -- scripts/grupos/diagramas.test.mjs
import { criarGrupoIsolado } from './diagramas-base.mjs';
import { assert, aguardarCondicao, abrirMesa } from './grupo.mjs';

// Verificação de ausência: a página sem bloco Mermaid não pode buscar a biblioteca.
// A pausa é a janela em que uma carga sob demanda atrasada apareceria.
const ESPERA_CARGA_OCIOSA_MS = 700;

const mermaid = (i, alt, codigo) => ({
  i,
  T: 'figura',
  d: { tipo: 'imagem', imagem: '', alt, legenda: '', mermaid: codigo },
});
const comRolagem = (blocos) => ({
  blocos,
  g: { base: 'coluna', colunas: [1], linhas: blocos.map(() => 1), areas: blocos.map((b) => [b.i]), rolagem: true },
});

const grupo = criarGrupoIsolado('diagramas', {
  semMermaid: { blocos: [{ i: 'semdiagrama', T: 'texto', d: { texto: 'Sem diagrama' } }] },
  cincoMermaid: comRolagem([
    mermaid('fluxo', 'Fluxograma', 'flowchart TD\n  A[Início] --> B[Fim]'),
    mermaid('sequencia', 'Sequência', 'sequenceDiagram\n  participant A as Ana\n  participant B as Bruno\n  A->>B: oi'),
    mermaid('classe', 'Classes', 'classDiagram\n  class Animal {\n    +String nome\n  }'),
    mermaid(
      'hostil',
      'Hostil',
      'flowchart TD\n  A["<img src=x onerror=alert(1)>"] --> B[Seguro]\n  click A "javascript:alert(1)"',
    ),
    mermaid(
      'init-hostil',
      'Init hostil',
      '%%{init: {"securityLevel": "loose", "htmlLabels": true}}%%\nflowchart TD\n  A["<b>HTML</b>"] --> B\n  click A "javascript:alert(1)"',
    ),
  ]),
  mermaidQuebrado: comRolagem([mermaid('quebrado', 'Quebrado', 'flowchart TD\n  A[Início -->')]),
  grafos: {
    blocos: [],
    d: { categoria: 'Teste' },
    g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['.']] },
  },
});

const urlsMermaid = (urls) =>
  urls.filter((url) =>
    /\/src\/lib\/mermaid\/|node_modules\/\.vite[^/]*\/deps\/mermaid|@mermaid-js|mermaid\.esm|mermaid\.js/.test(url),
  );

/** Registra as requisições e os erros de console desde a carga da página. */
async function montarObservando(chaves, opcoes) {
  const requisicoes = [];
  const errosDeConsole = [];
  const aoPedir = (r) => requisicoes.push(r.url());
  const noConsole = (m) => m.type() === 'error' && errosDeConsole.push(`console: ${m.text()}`);
  const caso = await grupo.montar(chaves, {
    ...opcoes,
    antesDeAbrir: (page) => {
      page.on('request', aoPedir);
      page.on('console', noConsole);
    },
  });
  const parar = () => {
    caso.page.off('request', aoPedir);
    caso.page.off('console', noConsole);
  };
  return { ...caso, requisicoes, errosDeConsole, parar };
}

grupo.caso('Mermaid: deck sem diagrama não baixa a biblioteca', async ({ erros }) => {
  const { page, requisicoes, errosDeConsole, parar } = await montarObservando(['semMermaid']);
  try {
    await page.waitForTimeout(ESPERA_CARGA_OCIOSA_MS);
    assert.deepEqual(urlsMermaid(requisicoes), [], 'o módulo inicial não pode carregar Mermaid');
    assert.deepEqual([...erros, ...errosDeConsole], []);
  } finally {
    parar();
  }
});

grupo.caso(
  'Mermaid: flowchart/sequence/class reais no palco, miniatura, apresentação e exportação; erro isolado',
  async ({ erros }) => {
    const { page, requisicoes, parar } = await montarObservando(['cincoMermaid', 'mermaidQuebrado'], {
      viewport: { width: 1200, height: 2400 },
      tempo: 30_000,
    });
    try {
      await abrirMesa(page);
      const miniaturas = page.locator('.mesa-thumb-button');
      await miniaturas.nth(1).waitFor({ state: 'attached' });
      const prontas = (raiz) =>
        page.waitForFunction(
          (raiz) => document.querySelectorAll(`${raiz} .mermaid-figure[data-state="ready"]`).length === 5,
          raiz,
          { timeout: 30_000 },
        );
      await prontas('#main-preview');
      // O item da faixa que contém a primeira miniatura (o botão fica por cima do desenho).
      const contarNaPrimeiraMiniatura = () => {
        let no = document.querySelector('.mesa-thumb-button');
        while (no && !no.querySelector('.deck-slide')) no = no.parentElement;
        return no?.querySelectorAll('.mermaid-figure[data-state="ready"] svg').length ?? 0;
      };
      await page.waitForFunction(`(${contarNaPrimeiraMiniatura})() === 5`, null, { timeout: 30_000 });
      const miniatura = await page.evaluate(contarNaPrimeiraMiniatura);

      const info = await page.evaluate(() => {
        const ler = (id) => {
          const figura = document.querySelector(`#main-preview [data-block="${id}"] .mermaid-figure`);
          const svg = figura?.querySelector('svg');
          const semEstilo = svg?.cloneNode(true);
          semEstilo?.querySelectorAll('style').forEach((estilo) => estilo.remove());
          return {
            texto: semEstilo?.textContent ?? '',
            temSvg: Boolean(svg),
            temScript: Boolean(svg?.querySelector('script')),
            temForeignObject: Boolean(svg?.querySelector('foreignObject')),
            temImg: Boolean(svg?.querySelector('img')),
            temHandler: [...(svg?.querySelectorAll('*') ?? [])].some((elemento) =>
              [...elemento.attributes].some((atributo) => atributo.name.toLowerCase().startsWith('on')),
            ),
            hrefs: [...(svg?.querySelectorAll('[href], [xlink\\:href]') ?? [])].map(
              (elemento) => elemento.getAttribute('href') ?? elemento.getAttribute('xlink:href') ?? '',
            ),
          };
        };
        return {
          fluxo: ler('fluxo'),
          sequencia: ler('sequencia'),
          classe: ler('classe'),
          hostil: ler('hostil'),
        };
      });

      assert.equal(info.fluxo.temSvg, true);
      assert.match(info.fluxo.texto, /Início/);
      assert.match(info.fluxo.texto, /Fim/);
      assert.equal(info.sequencia.temSvg, true);
      assert.match(info.sequencia.texto, /Ana/);
      assert.match(info.sequencia.texto, /Bruno/);
      assert.match(info.sequencia.texto, /oi/);
      assert.equal(info.classe.temSvg, true);
      assert.match(info.classe.texto, /Animal/);
      assert.match(info.classe.texto, /nome/);

      for (const [nome, figura] of Object.entries(info)) {
        assert.equal(figura.temScript, false, `${nome} não pode ter <script>`);
        assert.equal(figura.temForeignObject, false, `${nome} não pode ter <foreignObject>`);
        assert.equal(figura.temHandler, false, `${nome} não pode ter handler on*`);
        assert.equal(
          figura.hrefs.every((href) => href === '' || href.startsWith('#')),
          true,
          `${nome} só aceita href de fragmento: ${figura.hrefs}`,
        );
      }
      assert.equal(info.hostil.temImg, false, 'HTML de rótulo não pode virar <img> ativo');
      assert.match(info.hostil.texto, /Seguro/, 'o rótulo seguro do diagrama hostil deve aparecer como texto');
      assert.equal(miniatura, 5, 'a miniatura também renderiza os 5 diagramas');

      await page.evaluate(async () => {
        const { prepararFigurasParaExportacao } = await import('/src/lib/tikz/exportacao.ts');
        await prepararFigurasParaExportacao(document.querySelector('#main-preview .deck-slide'), 20000);
      });

      await page.locator('#present-trigger').click();
      await page.locator('#presentation-dialog[open]').waitFor();
      await prontas('#presentation-dialog .present-flow-live');
      assert.equal(
        await page.locator('#presentation-dialog .present-flow-live .mermaid-figure svg').count(),
        5,
        'a apresentação também renderiza os 5 diagramas',
      );
      await page.keyboard.press('Escape');
      await page.locator('#presentation-dialog').waitFor({ state: 'hidden' });

      await miniaturas.nth(1).dispatchEvent('click');
      const erro = page.locator('#main-preview .mermaid-figure[data-state="error"] .mermaid-figure__error');
      await erro.waitFor({ timeout: 30_000 });
      assert.match(await erro.textContent(), /Sintaxe Mermaid inválida/);
      assert.equal(await page.locator('#main-preview .deck-slide').count(), 1, 'erro de sintaxe não derruba o slide');
      await miniaturas.nth(0).dispatchEvent('click');
      await prontas('#main-preview');

      assert.ok(urlsMermaid(requisicoes).length > 0, 'o caminho com Mermaid deve baixar a biblioteca sob demanda');
      assert.deepEqual(erros, []);
    } finally {
      parar();
    }
  },
);

grupo.caso('Grafos 3D no estúdio (3 modos), recarga, apresentação e múltiplos grafos no slide', async ({ erros }) => {
  const { page } = await grupo.montar(['grafos'], { titulo: 'Teste', tempo: 9000 });
  const id = await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    return editor.addBlock('grafos');
  });
  const abrirEstudio = async (blockId = id) => {
    await page.evaluate(async (bid) => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.abrir(1, bid);
    }, blockId);
    await page.locator('dialog[open]').waitFor();
  };
  const atual = (blockId = id) =>
    page.evaluate(async (bid) => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      return JSON.parse(JSON.stringify(editor.slides[0].blocks.find((b) => b.id === bid).data));
    }, blockId);

  // Verifica renderização Three.js no preview do slide
  const blocoPreview = page.locator('#main-preview .grafos-bloco').first();
  await blocoPreview.waitFor();
  assert.equal(await blocoPreview.getAttribute('data-grafos-vertices'), '4');
  await blocoPreview.locator('canvas.grafos-canvas').waitFor();

  // Abre o estúdio e valida o palco Three.js + 3 modos
  await abrirEstudio();
  await page.locator('.grafos-palco-estudio canvas.grafos-canvas').waitFor();
  await page.locator('.painel-grafo').waitFor();

  // Modo Construir: edita título, adiciona vértice, testa 3D -> 2D preservando Z
  await page.locator('.painel-grafo input[maxlength="240"]').first().fill('Aula de rotas');
  await page.locator('.painel-grafo').getByRole('button', { name: '+ Vértice', exact: true }).click();
  assert.equal((await atual()).vertices.length, 4); // rascunho isolado antes de Aplicar

  // Testa sub-aba Matriz e Código (erro não destrói estado válido)
  await page.locator('.painel-grafo').getByRole('tab', { name: 'Matriz', exact: true }).click();
  await page.locator('.matriz-tabela').waitFor();
  await page.locator('.painel-grafo').getByRole('tab', { name: 'Código', exact: true }).click();
  await page.locator('.area-codigo').fill('A -> A : 1');
  await page.locator('.painel-grafo').getByRole('button', { name: 'Aplicar código', exact: true }).click();
  await page.locator('.painel-grafo [role="alert"]').first().waitFor();
  await page.locator('.painel-grafo').getByRole('tab', { name: 'Grafo', exact: true }).click();

  // Testa modo Explorar (histograma de graus)
  await page.locator('dialog[open] [aria-controls=studio-picker-popover]').click();
  await page.locator('[data-module-tool=grafosExplorar]').click();
  await page.locator('.explorar-painel .histograma').waitFor();

  // Testa modo Demonstrar (Dijkstra + porEtapas + pseudocódigo + comparar)
  await page.locator('dialog[open] [aria-controls=studio-picker-popover]').click();
  await page.locator('[data-module-tool=grafosAula]').click();
  await page.locator('.demonstrar-painel select').first().selectOption('Dijkstra');
  await page.locator('.demonstrar-painel input[type=checkbox]').first().check();
  await page.locator('.demonstrar-painel .pseudo').waitFor();

  // Aplica e fecha
  await page.getByRole('button', { name: 'Aplicar', exact: true }).click();
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await page.locator('dialog[open]').waitFor({ state: 'hidden' });

  const salvo = await atual();
  assert.equal(salvo.vertices.length, 5);
  assert.equal(salvo.algoritmo, 'Dijkstra');
  assert.equal(salvo.vertices[1].z, 1); // Z original preservado

  // Aguarda autosave e recarrega
  await aguardarTextoNoProjeto(page, 'Aula de rotas');
  await page.reload({ waitUntil: 'networkidle' });
  await blocoPreview.waitFor();
  assert.equal(await blocoPreview.getAttribute('data-grafos-vertices'), '5');

  // Adiciona um segundo grafo no mesmo slide para testar isolamento
  const id2 = await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    return editor.addBlock('grafos');
  });
  assert.equal((await atual(id2)).vertices.length, 4);
  assert.equal((await atual(id)).vertices.length, 5);

  // Apresentação: avança e volta passo com setas sem sujar o passo salvo
  await page.evaluate(async () => {
    const { presentationMotion } = await import('/src/lib/slides/presentationMotion.svelte.ts');
    presentationMotion.setTransition('none');
    presentationMotion.updateAnimation('mode', 'spotlight');
  });
  await page.locator('#present-trigger').click();
  const aula = page.locator('dialog[open] .grafos-bloco').first();
  await aula.waitFor();
  await page.locator('dialog[open]').evaluate((el) => el.focus());
  await page.keyboard.press('ArrowRight');
  await aula
    .locator('.grafos-status')
    .filter({ hasText: /Visite A/ })
    .waitFor();
  await page.keyboard.press('ArrowLeft');
  await aula.locator('.grafos-status').waitFor({ state: 'detached' });
  assert.equal((await atual(id)).passo, 0);

  // Controles interativos na apresentação (Comparar)
  await aula.getByRole('button', { name: 'Comparar', exact: true }).click();
  await aula.locator('.grafos-comparar table').waitFor();

  assert.deepEqual(erros, []);
});

grupo.caso('Grafos 2D: cria, liga, escreve, move e apaga só com cliques', async ({ erros }) => {
  const { page } = await grupo.montar(['grafos'], { titulo: 'Teste', tempo: 9000 });
  await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
    estadoEstudio.abrir(1, editor.addBlock('grafos'));
  });
  await page.locator('.grafos-palco-estudio canvas.grafos-canvas').waitFor();
  const dados = () =>
    page.evaluate(async () => {
      const { uiGrafos } = await import('/src/lib/block-studio/grafos/ui.svelte.ts');
      return JSON.parse(JSON.stringify(uiGrafos.dados));
    });
  await page.evaluate(async () => {
    const { uiGrafos } = await import('/src/lib/block-studio/grafos/ui.svelte.ts');
    uiGrafos.mutar({ vertices: [], arestas: [], origem: '', destino: '', plano: '2d' });
  });
  const quadro = await page.locator('.grafos-palco-estudio canvas.grafos-canvas').boundingBox();
  const cx = quadro.x + quadro.width / 2;
  const cy = quadro.y + quadro.height / 2;
  const clicar = (dx, dy) => page.mouse.click(cx + dx, cy + dy);
  const mover = (dx, dy) => page.mouse.move(cx + dx, cy + dy, { steps: 4 });
  const campo = page.locator('.grafos-campo-aresta');

  await clicar(-120, 0);
  await clicar(120, 0);
  await clicar(0, 110);
  let d = await dados();
  assert.equal(d.vertices.length, 3);
  assert.equal(d.arestas.length, 0, 'clicar no vazio só cria nós');
  assert.equal(d.nomes, 'nenhum');
  assert.equal(d.vertices.some((v) => v.grupo || v.cor), false, 'nós novos usam só a cor de destaque');

  // Um pouco fora do círculo ainda acerta o nó.
  await clicar(-106, 0);
  await clicar(120, 0);
  await campo.waitFor();
  await campo.fill('ônibus');
  await campo.press('Enter');
  d = await dados();
  assert.deepEqual([d.arestas.length, d.arestas[0].rotulo, d.arestas[0].peso], [1, 'ônibus', 1]);

  await mover(120, 0);
  await page.mouse.down();
  await mover(0, 110);
  await page.mouse.up();
  await campo.fill('7');
  await campo.press('Enter');
  d = await dados();
  assert.deepEqual([d.arestas.length, d.arestas[1].peso, d.arestas[1].rotulo], [2, 7, undefined]);

  await page.getByRole('button', { name: 'A B C', exact: true }).click();
  await page.locator('.grafos-palco-estudio .grafos-rotulos .grafo-rotulo-v', { hasText: 'C' }).waitFor();

  const antes = d.vertices[2];
  await mover(0, 110);
  const alca = await page.locator('.grafos-gestos [data-alca=mover]').boundingBox();
  await page.mouse.move(alca.x + alca.width / 2, alca.y + alca.height / 2);
  await page.mouse.down();
  await page.mouse.move(alca.x + 80, alca.y, { steps: 4 });
  await page.mouse.up();
  d = await dados();
  assert.ok(d.vertices[2].x > antes.x, 'a alça move o nó');

  await mover(-120, 0);
  await page.locator('.grafos-gestos [data-alca=apagar]').dispatchEvent('pointerdown');
  d = await dados();
  assert.deepEqual([d.vertices.length, d.arestas.length], [2, 1]);
  assert.deepEqual(erros, []);
});

async function aguardarTextoNoProjeto(page, trecho) {
  return aguardarCondicao(
    page,
    async (trecho) => {
      const nome = new URLSearchParams(location.search).get('projeto');
      return (await (await fetch(`/api/projetos/${nome}`)).text()).includes(trecho);
    },
    trecho,
    { mensagem: `o autosave não gravou "${trecho}"` },
  );
}

grupo.caso('duas morphTo seguidas sem await deixam o DOM limpo e no último passo', async ({ erros }) => {
  const { page } = await grupo.montar(['semMermaid'], { viewport: { width: 1200, height: 800 } });
  const r = await page.evaluate(async () => {
    const { MorphEngine } = await import('/src/lib/slides/equationMorph/morphEngine.ts');
    const palcos = [];
    const mk = () => {
      const stage = document.createElement('div');
      const current = document.createElement('div');
      const hidden = document.createElement('div');
      stage.append(current, hidden);
      document.body.append(stage);
      palcos.push(stage);
      return { current, hidden };
    };
    const norm = (h) => h.replace(/ style=""/g, '').replace(/<span class="katex-mathml">.*?<\/span>/, '');
    const A = '\\frac{a+b}{c}=d+e',
      B = 'a+b=cd+e',
      C = 'a=cd+e-b';
    const out = [];
    for (const delay of [0, 30, 150, 400, 700]) {
      const { current, hidden } = mk();
      const e = new MorphEngine({ current, hidden });
      e.renderInitial(A, true);
      const p1 = e.morphTo(B, true);
      await new Promise((r) => setTimeout(r, delay));
      const p2 = e.morphTo(C, true);
      await p1;
      const midLast = e.getLastLatex(); // p1 acabou, p2 ainda voando?
      await p2;
      await new Promise((r) => setTimeout(r, 200));
      const rc = mk();
      const re = new MorphEngine({ current: rc.current, hidden: rc.hidden });
      re.renderInitial(C, true);
      out.push({
        delay,
        midLast,
        ghosts: current.querySelectorAll('.tm-ghost').length,
        stuck: [...current.querySelectorAll('[class*="tm-"]')].map((n) => n.className),
        html: norm(current.innerHTML) === norm(rc.current.innerHTML),
        last: e.getLastLatex(),
        tokensAttached: e.getLastTokens().every((t) => current.contains(t.el)),
        hiddenKids: hidden.children.length,
      });
    }
    for (const palco of palcos) palco.remove();
    return out;
  });
  for (const x of r) {
    assert.equal(x.ghosts, 0, 'fantasmas presos ' + x.delay);
    assert.deepEqual(x.stuck, [], 'classes tm-* presas ' + x.delay);
    assert.ok(x.html, 'DOM final difere do render limpo ' + x.delay);
    assert.equal(x.last, 'a=cd+e-b');
    assert.ok(x.tokensAttached, 'tokens fora do DOM ' + x.delay);
    assert.equal(x.hiddenKids, 0);
    assert.equal(x.midLast, 'a=cd+e-b', 'lastLatex regrediu quando a 1a morphTo terminou (delay ' + x.delay + ')');
  }
  assert.deepEqual(erros, []);
});
