// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { abrir } from '../../src/lib/deck/ndjson.ts';

const projectRoot = await mkdtemp(join(tmpdir(), 'nuwell-annotations-edit-'));
const previousRoot = process.env.NUWELL_PROJECT_ROOT;
process.env.NUWELL_PROJECT_ROOT = projectRoot;
const deckFile = join(projectRoot, 'projetos/demo/deck.ndjson');
let server;
let browser;

const documentoInicial = {
  estilo: 'chamadas',
  alvos: [{ id: 'alvo-x', seletor: { tipo: 'trecho', inicio: 2, fim: 3, latex: 'x' } }],
  comentarios: [
    {
      id: 'nota-a',
      alvo: 'alvo-x',
      titulo: 'Demonstração',
      texto: 'Comentário inicial',
      cor: '#397b8b',
      posicoes: { chamadas: { x: 0.12, y: 0.16 }, margem: { x: 0.7, y: 0.2 } },
    },
    {
      id: 'nota-b',
      alvo: 'alvo-x',
      titulo: 'Nota preservada',
      texto: 'Outra explicação',
      cor: '#8a4a7c',
      posicoes: { chamadas: { x: 0.58, y: 0.18 } },
    },
  ],
};

function documentoDoArquivo(texto) {
  const resultado = abrir(texto);
  assert.ok(resultado.ok, resultado.ok ? '' : resultado.erro);
  return resultado.deck.slides[0].blocks[0].data.anotacoesEquacao;
}
async function aguardarDocumentoEsperado(esperado) {
  for (let tentativa = 0; tentativa < 120; tentativa++) {
    const texto = await readFile(deckFile, 'utf8');
    try {
      const documento = documentoDoArquivo(texto);
      if (documento && (!esperado || JSON.stringify(documento) === JSON.stringify(esperado)))
        return { texto, documento };
    } catch {
      /* o autosave pode estar substituindo o arquivo agora */
    }
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
  throw new Error('O autosave não gravou o documento de anotações no NDJSON.');
}

try {
  await mkdir(join(projectRoot, 'projetos/demo'), { recursive: true });
  await writeFile(
    deckFile,
    [
      { f: 'nuwell/deck/1', v: 3, t: 'Edição de anotações' },
      {
        i: 's0000001',
        T: 'slide',
        d: { categoria: 'Teste', rodape: '', cantosRetos: false },
        g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['eq']] },
      },
      { i: 'eq', T: 'equacao', d: { latex: 'y=x^2', legenda: '', anotacoesEquacao: documentoInicial } },
    ]
      .map(JSON.stringify)
      .join('\n') + '\n',
  );

  server = await createServer({
    logLevel: 'error',
    cacheDir: join(projectRoot, '.vite'),
    server: { hmr: false, port: 0, host: '127.0.0.1' },
  });
  await server.listen();
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/google-chrome',
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const baseUrl = `http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`;
  const openEditor = async ({ ferramenta = 'annotate', esperarAnotacoes = true } = {}) => {
    await page.evaluate(async (ferramentaAtual) => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.abrir(1, 'eq');
      estadoEstudio.ferramentaAtiva = ferramentaAtual;
    }, ferramenta);
    if (esperarAnotacoes) await page.locator('.eq-annotations-stage .eq-note').first().waitFor();
  };
  const applyEditor = async () => {
    await page.getByRole('button', { name: 'Aplicar', exact: true }).click();
    await page.locator('dialog.block-studio-reference[open]').waitFor({ state: 'detached' });
  };
  const cancelEditor = async () => {
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await page.locator('dialog.block-studio-reference[open]').waitFor({ state: 'detached' });
  };

  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.locator('#main-preview [data-block="eq"]').waitFor();
  await openEditor();

  // Edição real de título, corpo, cor e estilo através do formulário da aplicação.
  await page.getByRole('button', { name: 'Editar', exact: true }).first().click();
  const form = page.locator('.eq-comment-edit').first();
  await form.locator('input[aria-label="Título"]').fill('Demonstração editada');
  await form.locator('textarea[aria-label="Comentário"]').fill('Texto persistido pelo editor real.');
  await form.locator('input[aria-label="Cor"]').fill('#c25a3c');
  await form.getByRole('button', { name: 'Salvar', exact: true }).click();
  await page
    .getByRole('group', { name: 'Composição da anotação', exact: true })
    .getByRole('button', { name: 'Na margem', exact: true })
    .click();
  const expectedEdited = structuredClone(documentoInicial);
  expectedEdited.estilo = 'margem';
  expectedEdited.comentarios[0] = {
    ...expectedEdited.comentarios[0],
    titulo: 'Demonstração editada',
    texto: 'Texto persistido pelo editor real.',
    cor: '#c25a3c',
  };
  await applyEditor();
  const afterFirstApply = await aguardarDocumentoEsperado(expectedEdited);
  assert.deepEqual(
    afterFirstApply.documento,
    expectedEdited,
    'título/corpo/cor/estilo são gravados com o NDJSON esperado',
  );
  assert.ok(afterFirstApply.texto.endsWith('\n'));

  // Recarrega a aplicação para confirmar que os valores sobreviveram à leitura NDJSON.
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('#main-preview .eq-note').first().waitFor();
  assert.deepEqual(documentoDoArquivo(await readFile(deckFile, 'utf8')), expectedEdited);
  await openEditor();

  // Drag interrompido por pointercancel e por Escape restaura a posição e não salva.
  const savedBeforeCancelDrags = await readFile(deckFile, 'utf8');
  const draftBeforeCancelDrags = documentoDoArquivo(savedBeforeCancelDrags);
  const noteA = page.locator('.eq-annotations-stage .eq-note[data-annotation-comment="nota-a"]');
  const dragStart = async () => {
    await noteA.focus();
    await page.evaluate(async () => {
      for (let i = 0; i < 6; i++) await new Promise((resolve) => requestAnimationFrame(resolve));
    });
    const box = await noteA.boundingBox();
    await page.mouse.move(box.x + 12, box.y + 12);
    await page.mouse.down();
    await page.mouse.move(box.x + 70, box.y + 55, { steps: 4 });
  };
  await dragStart();
  await noteA.evaluate((element) =>
    element.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 1 })),
  );
  await page.mouse.up();
  assert.deepEqual(
    documentoDoArquivo(await readFile(deckFile, 'utf8')),
    draftBeforeCancelDrags,
    'pointercancel não altera NDJSON',
  );
  await dragStart();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await page.locator('dialog.block-studio-reference[open]').waitFor();
  assert.deepEqual(
    documentoDoArquivo(await readFile(deckFile, 'utf8')),
    draftBeforeCancelDrags,
    'Escape cancela o drag e mantém o modal aberto sem autosave',
  );
  assert.deepEqual(
    await page.evaluate(async () => {
      const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
      return JSON.parse(JSON.stringify(sessaoEstudio.rascunho.data.anotacoesEquacao));
    }),
    draftBeforeCancelDrags,
    'posição cancelada é restaurada no rascunho também',
  );
  await cancelEditor();
  assert.equal(await readFile(deckFile, 'utf8'), savedBeforeCancelDrags, 'cancelar modal não grava nada');

  // Drag concluído persiste apenas o override do estilo atual; outros estilos ficam intactos.
  await openEditor();
  const beforeSuccessfulDrag = structuredClone(documentoDoArquivo(await readFile(deckFile, 'utf8')));
  const activeStyle = beforeSuccessfulDrag.estilo;
  await dragStart();
  await page.mouse.up();
  assert.equal(await page.locator('.eq-comment-edit').count(), 0, 'soltar um arraste não abre a edição');
  const afterDragDraft = await page.evaluate(async () => {
    const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
    return JSON.parse(JSON.stringify(sessaoEstudio.rascunho.data.anotacoesEquacao));
  });
  assert.ok(
    afterDragDraft.comentarios[0].posicoes?.[activeStyle],
    'pointerup grava posição normalizada do estilo ativo',
  );
  const dragPosition = afterDragDraft.comentarios[0].posicoes[activeStyle];
  assert.ok(Number.isFinite(dragPosition.x) && dragPosition.x >= 0 && dragPosition.x <= 1);
  assert.ok(Number.isFinite(dragPosition.y) && dragPosition.y >= 0 && dragPosition.y <= 1);
  assert.deepEqual(
    Object.keys(afterDragDraft.comentarios[0].posicoes).sort(),
    Object.keys(beforeSuccessfulDrag.comentarios[0].posicoes).sort(),
  );
  assert.notDeepEqual(
    afterDragDraft.comentarios[0].posicoes[activeStyle],
    beforeSuccessfulDrag.comentarios[0].posicoes[activeStyle],
    'pointerup atualiza a coordenada manual corrente',
  );
  for (const otherStyle of Object.keys(beforeSuccessfulDrag.comentarios[0].posicoes).filter(
    (style) => style !== activeStyle,
  )) {
    assert.deepEqual(
      afterDragDraft.comentarios[0].posicoes[otherStyle],
      beforeSuccessfulDrag.comentarios[0].posicoes[otherStyle],
    );
  }
  assert.deepEqual(
    afterDragDraft.comentarios[1].posicoes,
    beforeSuccessfulDrag.comentarios[1].posicoes,
    'arrastar uma nota não salva a posição calculada da outra',
  );
  await applyEditor();
  const afterDragSaved = (await aguardarDocumentoEsperado(afterDragDraft)).documento;
  assert.deepEqual(
    afterDragSaved,
    afterDragDraft,
    'pointerup autosalva apenas a posição manual e mantém os outros overrides',
  );

  // Organizar remove o override do estilo corrente e conserva overrides dos demais.
  await openEditor();
  await page.getByRole('button', { name: 'Organizar automaticamente', exact: true }).click();
  const afterOrganizeDraft = await page.evaluate(async () => {
    const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
    return JSON.parse(JSON.stringify(sessaoEstudio.rascunho.data.anotacoesEquacao));
  });
  assert.equal(
    afterOrganizeDraft.comentarios[0].posicoes?.margem,
    undefined,
    'organizar remove só o override corrente',
  );
  assert.deepEqual(
    afterOrganizeDraft.comentarios[0].posicoes?.chamadas,
    beforeSuccessfulDrag.comentarios[0].posicoes.chamadas,
  );
  assert.deepEqual(afterOrganizeDraft.comentarios[1].posicoes, beforeSuccessfulDrag.comentarios[1].posicoes);
  await applyEditor();
  assert.deepEqual((await aguardarDocumentoEsperado(afterOrganizeDraft)).documento, afterOrganizeDraft);

  // Editar a fonte torna o alvo pendente; reassociá-lo a um nó estrutural novo atualiza o seletor.
  await openEditor();
  await page.evaluate(async () => {
    const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
    sessaoEstudio.atualizarDados({ latex: 'y=z^2' });
  });
  await page.locator('.eq-reassign select[aria-label="Novo alvo para reassociar"]').first().waitFor();
  await page
    .locator('.eq-reassign select[aria-label="Novo alvo para reassociar"]')
    .first()
    .selectOption('node:simbolo:2:3');
  await page.getByRole('button', { name: 'Reassociar', exact: true }).first().click();
  const reassociadoDraft = await page.evaluate(async () => {
    const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
    return JSON.parse(JSON.stringify(sessaoEstudio.rascunho.data.anotacoesEquacao));
  });
  const alvoReassociado = reassociadoDraft.alvos.find((alvo) => alvo.id === reassociadoDraft.comentarios[0].alvo);
  assert.deepEqual(alvoReassociado.seletor, { tipo: 'trecho', inicio: 2, fim: 3, latex: 'z' });
  await applyEditor();
  const reassociadoSalvo = (await aguardarDocumentoEsperado(reassociadoDraft)).documento;
  assert.deepEqual(reassociadoSalvo, reassociadoDraft);

  // Muda para y=x^2, reassocia ao x atual e confirma a seleção persistida em [2,3].
  await openEditor();
  await page.evaluate(async () => {
    const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
    sessaoEstudio.atualizarDados({ latex: 'y=x^2' });
  });
  await page.locator('.eq-reassign select[aria-label="Novo alvo para reassociar"]').first().waitFor();
  await page
    .locator('.eq-reassign select[aria-label="Novo alvo para reassociar"]')
    .first()
    .selectOption('node:simbolo:2:3');
  await page.getByRole('button', { name: 'Reassociar', exact: true }).first().click();
  const finalDraft = await page.evaluate(async () => {
    const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
    return JSON.parse(JSON.stringify(sessaoEstudio.rascunho.data.anotacoesEquacao));
  });
  assert.deepEqual(finalDraft.alvos.find((alvo) => alvo.id === finalDraft.comentarios[0].alvo).seletor, {
    tipo: 'trecho',
    inicio: 2,
    fim: 3,
    latex: 'x',
  });
  await applyEditor();
  const finalDoc = (await aguardarDocumentoEsperado(finalDraft)).documento;
  const alvoFinal = finalDoc.alvos.find((alvo) => alvo.id === finalDoc.comentarios[0].alvo);
  assert.deepEqual(
    alvoFinal.seletor,
    { tipo: 'trecho', inicio: 2, fim: 3, latex: 'x' },
    'nota mantém alvo x no intervalo [2,3] da fórmula y=x^2',
  );
  assert.equal(finalDoc.comentarios.length, 2, 'todas as notas continuam no documento');

  // Reabre e fecha três vezes depois da edição da fórmula: nenhuma nota desaparece.
  for (let ciclo = 0; ciclo < 3; ciclo++) {
    await openEditor();
    assert.equal(
      await page.locator('.eq-annotations-stage .eq-note').count(),
      2,
      `notas disponíveis no ciclo ${ciclo + 1}`,
    );
    await cancelEditor();
    const current = documentoDoArquivo(await readFile(deckFile, 'utf8'));
    assert.deepEqual(current, finalDoc, `fechar no ciclo ${ciclo + 1} preserva o NDJSON`);
  }

  // Ativa o gráfico no mesmo bloco; as anotações continuam persistidas no documento.
  await openEditor({ esperarAnotacoes: false, ferramenta: 'plot' });
  await page.evaluate(async () => {
    const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
    const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
    sessaoEstudio.atualizarDados({ grafico: { ...(sessaoEstudio.rascunho.data.grafico ?? {}), ativo: true } });
    estadoEstudio.ferramentaAtiva = 'plot';
  });
  await page.locator('.eq-preview .eq-plot .js-plotly-plot').waitFor();
  const annotationsAtivacaoGrafico = await page.evaluate(async () => {
    const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
    return JSON.parse(JSON.stringify(sessaoEstudio.rascunho.data.anotacoesEquacao));
  });
  assert.deepEqual(annotationsAtivacaoGrafico, finalDoc, 'ativar o gráfico mantém as anotações no rascunho');
  await applyEditor();
  let gravadoComGrafico;
  for (let tentativa = 0; tentativa < 120; tentativa++) {
    const texto = await readFile(deckFile, 'utf8');
    const resultado = abrir(texto);
    if (resultado.ok) {
      const bloco = resultado.deck.slides[0].blocks[0];
      if (
        bloco.data.grafico?.ativo === true &&
        JSON.stringify(bloco.data.anotacoesEquacao) === JSON.stringify(finalDoc)
      ) {
        gravadoComGrafico = { texto, documento: bloco.data.anotacoesEquacao };
        break;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
  assert.ok(gravadoComGrafico, 'autosave persiste a ativação do gráfico e conserva as anotações');
  const blocoComGrafico = abrir(gravadoComGrafico.texto).deck.slides[0].blocks[0];
  assert.equal(blocoComGrafico.data.grafico?.ativo, true, 'a ativação do gráfico foi persistida');
  assert.deepEqual(blocoComGrafico.data.anotacoesEquacao, finalDoc, 'as anotações sobreviveram à ativação do gráfico');

  // Com o gráfico ativo, o modal pode reabrir e fechar sem montar a ferramenta de anotações.
  for (let ciclo = 0; ciclo < 3; ciclo++) {
    await openEditor({ esperarAnotacoes: false, ferramenta: 'plot' });
    await page.locator('.eq-preview .eq-plot .js-plotly-plot').waitFor();
    const rascunho = await page.evaluate(async () => {
      const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
      return {
        anotacoes: JSON.parse(JSON.stringify(sessaoEstudio.rascunho.data.anotacoesEquacao)),
        graficoAtivo: sessaoEstudio.rascunho.data.grafico?.ativo,
      };
    });
    assert.deepEqual(rascunho.anotacoes, finalDoc, `notas preservadas no modal gráfico, ciclo ${ciclo + 1}`);
    assert.equal(rascunho.graficoAtivo, true);
    await cancelEditor();
    const current = abrir(await readFile(deckFile, 'utf8')).deck.slides[0].blocks[0].data;
    assert.equal(current.grafico?.ativo, true, `gráfico permanece ativo no ciclo ${ciclo + 1}`);
    assert.deepEqual(current.anotacoesEquacao, finalDoc, `arquivo continua com as mesmas notas no ciclo ${ciclo + 1}`);
  }
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('#main-preview .js-plotly-plot').waitFor();
  assert.deepEqual(documentoDoArquivo(await readFile(deckFile, 'utf8')), finalDoc);
  assert.deepEqual(errors, []);
  console.log(
    'PASS: edição/autosave/reload, drag cancelado e concluído, organizar, reassociação pendente e três ciclos de modal',
  );
} finally {
  await browser?.close();
  await server?.close();
  await rm(projectRoot, { recursive: true, force: true });
  if (previousRoot === undefined) delete process.env.NUWELL_PROJECT_ROOT;
  else process.env.NUWELL_PROJECT_ROOT = previousRoot;
}
