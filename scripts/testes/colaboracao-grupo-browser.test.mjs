// MEMÓRIA: não remover este import. Execute via npm test -- scripts/colaboracao-grupo-browser.test.mjs;
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import {
  PARAGRAFO,
  abrirGerenciar,
  abrirPainel,
  criarSala,
  deckPadrao,
  entrarNaSala,
  espera,
  fecharPainel,
  montarAmbiente,
  painel,
} from '../lib/colaboracao-sala.mjs';

// Deck inteiro, transições, reencontro, imagens e estúdio, no editor real.
let ambiente;
before(async () => (ambiente = await montarAmbiente()));
after(() => ambiente?.fechar());

/** Roda no navegador com o `editor` do próprio app. */
const noEditor = (page, codigo, argumento) =>
  page.evaluate(
    async ([codigo, argumento]) => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      return await new Function('editor', 'arg', `return (async () => { ${codigo} })()`)(editor, argumento);
    },
    [codigo, argumento],
  );

/** O que precisa ser igual em todas as telas. */
const retrato = (page) =>
  noEditor(
    page,
    `const d = editor.documentoAtual();
     return JSON.parse(JSON.stringify({ titulo: d.titulo, slides: d.slides.map((s) => ({
       id: s.id, blocos: s.blocks.map((b) => ({ id: b.id, type: b.type, data: b.data })), areas: s.grid.areas })) }));`,
  );
const texto = (page, bloco = 'p') =>
  noEditor(page, `return editor.slides[0].blocks.find((b) => b.id === arg)?.data.texto ?? null;`, bloco);
const escreverTexto = (page, valor, bloco = 'p') =>
  noEditor(
    page,
    `editor.updateBlockContent(editor.slides[0].id, arg.bloco, { ...editor.slides[0].blocks.find((b) => b.id === arg.bloco).data, texto: arg.valor });`,
    { bloco, valor },
  );

async function converge(paginas, limite = 15000) {
  const fim = Date.now() + limite;
  for (;;) {
    await espera(400);
    const retratos = await Promise.all(paginas.map(retrato));
    try {
      for (const outro of retratos.slice(1)) assert.deepStrictEqual(outro, retratos[0]);
      for (const p of paginas) assert.deepEqual(p.erros, []);
      return retratos[0];
    } catch (erro) {
      if (Date.now() > fim) throw erro;
    }
  }
}

let projetos = 0;
async function grupo({ quantos = 2, registros } = {}) {
  const nome = `grupo${++projetos}`;
  await ambiente.projeto(nome, registros ?? deckPadrao());
  const a = await ambiente.pessoa(nome);
  const codigo = await criarSala(a, { vagas: 4 });
  const paginas = [a];
  for (let i = 1; i < quantos; i++) {
    await ambiente.projeto(`${nome}-${i}`, deckPadrao('outra apresentação'));
    const page = await ambiente.pessoa(`${nome}-${i}`);
    await entrarNaSala(page, codigo, ['Bia', 'Caio', 'Davi'][i - 1]);
    paginas.push(page);
  }
  await converge(paginas);
  const fechar = () => Promise.all(paginas.map((p) => p.context().close()));
  return { nome, codigo, paginas, fechar };
}

const SORTEIO = `
  const n = (x) => Math.floor(Math.random() * x);
  for (let passo = 0; passo < arg; passo++) {
    editor.selectSlide(n(editor.slides.length));
    const blocos = editor.slide.blocks;
    const alvo = blocos[n(blocos.length)];
    const outro = blocos[n(blocos.length)];
    const acao = n(10);
    if (acao === 0) editor.addBlock('texto');
    else if (acao === 1 && alvo && blocos.length > 1) editor.removeBlock(alvo.id);
    else if (acao === 2 && editor.slides.length < 6) editor.insertBlankSlide(n(editor.slides.length + 1));
    else if (acao === 3 && editor.slides.length > 1) editor.removeSlide();
    else if (acao === 4 && editor.slides.length > 1) editor.moveSlide(editor.active, n(editor.slides.length));
    else if (acao === 5 && alvo && outro && alvo !== outro) editor.swapPositions(alvo.id, outro.id);
    else if (acao === 6 && alvo) editor.duplicateBlock(alvo.id);
    else if (acao === 7 && editor.slides.length < 6) editor.duplicateSlide();
    else if (alvo?.type === 'texto') editor.updateBlockContent(editor.slide.id, alvo.id, { ...alvo.data, texto: alvo.data.texto + ' ' + passo });
    else if (alvo) editor.setSlideNotes(editor.slide.id, 'nota ' + passo);
    await new Promise((r) => setTimeout(r, n(120)));
  }`;

test('estrutura aleatória por três pessoas converge', { timeout: 200000 }, async () => {
  const { paginas, fechar } = await grupo({ quantos: 3 });
  for (let rodada = 0; rodada < 3; rodada++) {
    await Promise.all(paginas.map((p) => noEditor(p, SORTEIO, 25)));
    const fim = await converge(paginas);
    const ids = fim.slides.map((s) => s.id);
    assert.equal(new Set(ids).size, ids.length, 'slides com id repetido');
  }
  await fechar();
});

test('excluir vai para a lixeira, desfazer é só o meu e o histórico restaura', { timeout: 120000 }, async () => {
  const {
    paginas: [a, b],
    fechar,
  } = await grupo();
  // Bia exclui o parágrafo em que Ana acabou de escrever: nada se perde.
  await escreverTexto(a, 'texto da Ana');
  await converge([a, b]);
  await espera(3500);
  await noEditor(b, `editor.removeBlock('p');`);
  await converge([a, b]);
  assert.equal(await texto(a), null);
  await abrirPainel(a);
  await painel(a).locator('summary', { hasText: 'Lixeira' }).click();
  await painel(a).locator('li', { hasText: 'texto da Ana' }).getByRole('button', { name: 'Restaurar' }).click();
  await converge([a, b]);
  assert.equal(await texto(b), 'texto da Ana');

  // Desfazer estrutural: o slide que Ana criou sai; o texto que Bia escreveu fica.
  await noEditor(a, `editor.insertBlankSlide(1);`);
  await converge([a, b]);
  await escreverTexto(b, 'texto da Bia');
  await converge([a, b]);
  await noEditor(a, `editor.desfazer();`);
  let fim = await converge([a, b]);
  assert.equal(fim.slides.length, 1);
  assert.equal(await texto(a), 'texto da Bia');

  // Histórico: voltar a uma foto cria alteração nova, visível para todos.
  await espera(3500);
  await painel(a)
    .locator('summary', { hasText: /Histórico/ })
    .click();
  const fotos = painel(a).locator('details', { hasText: 'Histórico' }).locator('li');
  assert.ok((await fotos.count()) >= 3);
  await fotos.last().getByRole('button', { name: 'Restaurar' }).click();
  await converge([a, b]);
  assert.equal(await texto(b), PARAGRAFO);
  await fechar();
});

test('transições: novo código, pausar, recarregar, remover e encerrar', { timeout: 150000 }, async () => {
  const {
    paginas: [a, b, c],
    codigo,
    fechar,
  } = await grupo({ quantos: 3 });
  const p = painel(a);
  await abrirGerenciar(a);
  await p.getByRole('button', { name: 'Gerar outro convite' }).click();
  await fecharPainel(a);
  await a.waitForFunction((velho) => document.querySelector('[data-convite]')?.value.includes(velho) === false, codigo);
  await escreverTexto(b, 'depois do código novo');
  await converge([a, b, c]);

  await abrirGerenciar(a);
  await p.getByRole('button', { name: 'Pausar', exact: true }).click();
  await fecharPainel(a);
  await abrirPainel(b);
  await painel(b).getByText('Grupo pausado: o que você escrever').waitFor();
  await fecharPainel(b);
  await escreverTexto(b, 'escrito durante a pausa');
  await espera(800);
  assert.equal(await texto(a), 'depois do código novo');
  await abrirPainel(b);
  await painel(b).getByRole('button', { name: 'Retomar' }).click();
  await fecharPainel(b);
  await converge([a, b, c]);
  assert.equal(await texto(a), 'escrito durante a pausa');

  // Recarregar volta à mesma vaga, sem duplicar texto.
  await escreverTexto(b, 'antes de recarregar');
  await converge([a, b, c]);
  await b.reload({ waitUntil: 'networkidle' });
  await b.locator('.group-chip', { hasText: /Grupo/ }).waitFor();
  await converge([a, b, c]);
  assert.equal(await texto(a), 'antes de recarregar');
  assert.equal(await p.locator('li .colab-pessoa').count(), 3);

  await abrirPainel(a);
  await p.locator('li', { hasText: 'Caio' }).getByRole('button', { name: 'Remover' }).click();
  await fecharPainel(a);
  await abrirPainel(c);
  await painel(c).getByText('Você foi removido').waitFor();
  await painel(c).getByRole('tab', { name: 'Entrar com um convite' }).waitFor();
  await escreverTexto(a, 'sem o Caio');
  await converge([a, b]);
  assert.equal(await texto(c), 'antes de recarregar', 'quem saiu não recebe mais nada');

  const downloads = [a, b].map((page) => page.waitForEvent('download'));
  await abrirGerenciar(a);
  await p.getByRole('button', { name: 'Encerrar para todos' }).click();
  const arquivos = await Promise.all(downloads);
  for (const download of arquivos) assert.match(download.suggestedFilename(), /\.nuwell\.zip$/);
  await p.getByText('O grupo terminou').waitFor();
  await fecharPainel(a);
  await escreverTexto(b, 'depois do fim');
  await espera(800);
  assert.equal(await texto(a), 'sem o Caio');
  await fechar();
});

test('queda de rede: o que se escreve fora é juntado na volta', { timeout: 120000 }, async () => {
  const {
    paginas: [a, b],
    fechar,
  } = await grupo();
  const cdp = await b.context().newCDPSession(b);
  await ambiente.derrubar('Bia');
  await abrirPainel(b);
  await painel(b).getByText('Sem conexão').waitFor();
  await fecharPainel(b);
  await escreverTexto(b, `Fora: ${PARAGRAFO}`);
  await escreverTexto(a, `${PARAGRAFO} Dentro.`);
  await ambiente.religar('Bia');
  await converge([a, b], 25000);
  assert.equal(await texto(a), `Fora: ${PARAGRAFO} Dentro.`);
  await cdp.detach();
  await fechar();
});

async function sairDaSala(page) {
  await abrirPainel(page);
  await painel(page).getByRole('button', { name: 'Sair do grupo' }).click();
  await painel(page).getByRole('tab', { name: 'Reunir o grupo', includeHidden: true }).waitFor({ state: 'attached' });
}

test('outra aula: três cópias editadas em separado se reúnem sem duplicar', { timeout: 150000 }, async () => {
  const registros = deckPadrao();
  const {
    paginas: [a, b, c],
    fechar,
  } = await grupo({ quantos: 3, registros });
  await espera(1000);
  for (const page of [c, b, a]) await sairDaSala(page);

  // Cada um trabalha sozinho: lugares diferentes, e Ana e Bia no mesmo parágrafo.
  await escreverTexto(a, `Ana: ${PARAGRAFO}`);
  await escreverTexto(b, `${PARAGRAFO} (Bia)`);
  await noEditor(a, `editor.insertBlankSlide(1);`);
  await noEditor(b, `editor.insertBlankSlide(1);`);
  await noEditor(
    c,
    `editor.updateBlockContent(editor.slides[0].id, 't', { titulo: 'Sinais do músculo', subtitulo: 'Do corpo' });`,
  );
  await espera(800);

  const codigo = await criarSala(a);
  await abrirPainel(b);
  await painel(b).getByLabel('Como você quer aparecer').fill('Bia');
  await painel(b).getByRole('tab', { name: 'Entrar com um convite' }).click();
  await painel(b).getByLabel('Link do convite').fill(codigo);
  await painel(b).getByRole('button', { name: 'Entrar no grupo' }).click();
  await painel(b).getByRole('heading', { name: 'Revisão do reencontro' }).waitFor();
  assert.equal(await painel(b).locator('.conflito').count(), 1);
  await painel(b).getByRole('button', { name: 'Manter juntado' }).click();
  await fecharPainel(b);
  await entrarNaSala(c, codigo, 'Caio');
  const fim = await converge([a, b, c]);
  assert.equal(await texto(c), `Ana: ${PARAGRAFO} (Bia)`);
  assert.equal(fim.slides.length, 3, 'os dois slides novos sobrevivem');
  assert.equal(fim.slides[0].blocos.find((x) => x.id === 't').data.titulo, 'Sinais do músculo');
  assert.equal(fim.slides[0].blocos.length, 3);
  await fechar();
});

test('juntar o arquivo de um colega, sem sala', { timeout: 120000 }, async () => {
  const {
    paginas: [a, b],
    fechar,
  } = await grupo();
  await espera(1000);
  for (const page of [b, a]) await sairDaSala(page);
  await escreverTexto(a, `Ana: ${PARAGRAFO}`);
  await noEditor(
    b,
    `editor.updateBlockContent(editor.slides[0].id, 't', { titulo: 'Título da Bia', subtitulo: 'Do corpo' });`,
  );
  await abrirPainel(b);
  const baixado = b.waitForEvent('download');
  await noEditor(b, `await (await import('/src/lib/colaboracao/painel.svelte.ts')).painel.baixar();`);
  const arquivo = await (await baixado).path();
  await abrirPainel(a);
  await painel(a)
    .locator('input[type=file]')
    .setInputFiles({
      name: 'bia.nuwell.zip',
      mimeType: 'application/zip',
      buffer: (await import('node:fs')).readFileSync(arquivo),
    });
  await a.waitForFunction(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    return editor.slides[0].blocks.find((x) => x.id === 't').data.titulo === 'Título da Bia';
  });
  assert.equal(await texto(a), `Ana: ${PARAGRAFO}`);
  await fechar();
});

const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpHOQAAAABJRU5ErkJggg==';

test('imagem: vai à parte e o documento guardado não a carrega', { timeout: 150000 }, async () => {
  const {
    paginas: [a, b],
    fechar,
  } = await grupo();
  await noEditor(a, `editor.addBlockWithData('figura', { imagem: arg, alt: 'ponto' });`, PIXEL);
  const imagemEm = (page) =>
    noEditor(page, `return editor.slides[0].blocks.find((x) => x.type === 'figura')?.data.imagem ?? null;`);
  await espera(5000);
  assert.equal(await imagemEm(a), PIXEL, 'a imagem de quem colocou não muda');
  assert.equal(await imagemEm(b), PIXEL);
  assert.ok((await ambiente.redis.keys('colab:sala:*:imagem:*')).length > 0);
  for (const chave of await ambiente.redis.keys('colab:sala:*:doc'))
    for (const parte of await ambiente.redis.lRange(chave, 0, -1))
      assert.ok(!Buffer.from(parte, 'base64').includes('iVBORw0KGgo'));
  await fechar();
});

test('estúdio aberto: ao aplicar, só os campos alterados chegam à sala', { timeout: 120000 }, async () => {
  const {
    paginas: [a, b],
    fechar,
  } = await grupo();
  await noEditor(
    b,
    `const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
     estadoEstudio.abrir(editor.slides[0].id, 'l');`,
  );
  await espera(500);
  // Ana muda um item enquanto Bia está no estúdio do mesmo bloco.
  await noEditor(
    a,
    `const bloco = editor.slides[0].blocks.find((x) => x.id === 'l');
     editor.updateBlockContent(editor.slides[0].id, 'l', { ...bloco.data, itens: ['medir com eletrodo', 'filtrar'] });`,
  );
  await espera(1200);
  await noEditor(
    b,
    `const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
     const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
     sessaoEstudio.atualizarDados({ titulo: 'Etapas' });
     const dados = JSON.parse(JSON.stringify(sessaoEstudio.rascunho.data));
     editor.updateBlockContent(editor.slides[0].id, 'l', dados);
     await new Promise((r) => setTimeout(r, 100));
     estadoEstudio.fechar('teste');`,
  );
  const fim = await converge([a, b]);
  const lista = fim.slides[0].blocos.find((x) => x.id === 'l').data;
  assert.equal(lista.titulo, 'Etapas');
  assert.deepEqual(lista.itens, ['medir com eletrodo', 'filtrar']);
  await fechar();
});

test('link de convite: abre o editor já na aba de entrada, com o código', { timeout: 120000 }, async () => {
  const { codigo, fechar } = await grupo({ quantos: 1 });
  const contexto = await ambiente.navegador.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await contexto.newPage();
  await page.goto(`${ambiente.url}/?sala=${codigo}`, { waitUntil: 'load' });
  const entrada = painel(page).getByLabel('Link do convite');
  await entrada.waitFor();
  assert.equal(await entrada.inputValue(), codigo);
  await page.getByRole('tab', { name: 'Entrar com um convite', selected: true }).waitFor();
  // Enquanto a pessoa não entra, a tela mostra um slide em branco, não o deck de exemplo.
  const tela = await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    return { titulo: editor.title, slides: editor.slides.length };
  });
  assert.deepEqual(tela, { titulo: 'Grupo de edição', slides: 1 });
  await contexto.close();
  await fechar();
});

test('entrar: o projeto novo leva o nome do grupo e não sobrescreve um existente', { timeout: 120000 }, async () => {
  const { codigo, fechar } = await grupo({ quantos: 1 });
  await ambiente.projeto('livre', deckPadrao('outra apresentação'));
  // O grupo se chama "Sala" (o título do deck de quem o criou).
  await ambiente.projeto('sala-grupo', deckPadrao('já existia'));
  const page = await ambiente.pessoa('livre');
  await entrarNaSala(page, codigo, 'Davi');
  const nome = await page.evaluate(async () => (await import('/src/lib/projetos/autossave.svelte.ts')).autossave.nome);
  assert.match(nome, /^sala-grupo-\d+$/);
  assert.deepEqual(page.erros, []);
  await page.context().close();
  await fechar();
});

test('objeto 3D: o arquivo do modelo chega ao outro navegador do grupo', { timeout: 150000 }, async () => {
  const {
    nome,
    paginas: [a, b],
    fechar,
  } = await grupo();
  const bytes = Array.from({ length: 3000 }, (_, i) => (i * 7) % 256);
  await a.evaluate(
    async ([projeto, bytes]) => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const { salvarAssetProjeto } = await import('/src/lib/projetos/api.ts');
      const { criarDadosObjeto3d } = await import('/src/lib/blocos/objeto3d/modelo.ts');
      await salvarAssetProjeto(
        projeto,
        'modelos',
        'objeto3d-teste.glb',
        new Blob([new Uint8Array(bytes)], { type: 'model/gltf-binary' }),
      );
      const dados = criarDadosObjeto3d();
      dados.modelo.arquivo = 'modelos/objeto3d-teste.glb';
      dados.modelo.nome = 'Teste';
      editor.addBlockWithData('objeto3d', dados);
    },
    [nome, bytes],
  );
  const fim = Date.now() + 30000;
  let recebido = null;
  while (Date.now() < fim) {
    recebido = await b.evaluate(async () => {
      const { autossave } = await import('/src/lib/projetos/autossave.svelte.ts');
      const projeto = autossave.nome;
      const { urlDoAsset } = await import('/src/lib/deck/projetos.ts');
      const r = await fetch(urlDoAsset(projeto, 'modelos', 'objeto3d-teste.glb'));
      return r.ok ? Array.from(new Uint8Array(await r.arrayBuffer())) : null;
    });
    if (recebido) break;
    await espera(500);
  }
  assert.deepEqual(recebido, bytes, 'o modelo 3D chegou igual ao outro navegador');
  assert.deepEqual(a.erros, []);
  assert.deepEqual(b.erros, []);
  await fechar();
});

const imagemDaFigura = (page) =>
  noEditor(page, `return editor.slides[0].blocks.find((x) => x.type === 'figura')?.data.imagem ?? null;`);
const nomeDoProjeto = (page) =>
  page.evaluate(async () => (await import('/src/lib/projetos/autossave.svelte.ts')).autossave.nome);

test('voltar: sala antiga sem imagens e pausada se conserta sozinha', { timeout: 150000 }, async () => {
  const {
    paginas: [a, b],
    fechar,
  } = await grupo();
  // Como as salas criadas antes desta versão: sem imagens e pausadas pela inatividade.
  for (const chave of await ambiente.redis.keys('colab:sala:*')) {
    if ((await ambiente.redis.type(chave)) !== 'hash' || !(await ambiente.redis.hExists(chave, 'codigo'))) continue;
    await ambiente.redis.hSet(chave, { imagens: '0', pausada: '1' });
    await ambiente.redis.hDel(chave, 'versao');
  }
  await noEditor(a, `editor.addBlockWithData('figura', { imagem: arg, alt: 'ponto' });`, PIXEL);
  await a.reload({ waitUntil: 'networkidle' });
  await a.locator('.group-chip', { hasText: /Grupo \d/ }).waitFor();
  await b.waitForFunction(
    async (esperada) => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      return editor.slides[0].blocks.find((x) => x.type === 'figura')?.data.imagem === esperada;
    },
    PIXEL,
    { timeout: 20000 },
  );
  assert.equal(await imagemDaFigura(a), PIXEL, 'a imagem de quem a colocou não vira quadro cinza');
  await b.locator('.group-chip', { hasText: /Grupo \d/ }).waitFor();
  await fechar();
});

test('voltar: reabrir o convite entra direto, sem preencher nada', { timeout: 120000 }, async () => {
  const {
    paginas: [, b],
    codigo,
    fechar,
  } = await grupo();
  const projeto = await nomeDoProjeto(b);
  await b.goto(`${ambiente.url}/?sala=${codigo}`, { waitUntil: 'load' });
  await b.locator('.group-chip', { hasText: /Grupo 2\/4/ }).waitFor();
  assert.equal(await painel(b).isVisible(), false);
  assert.equal(await nomeDoProjeto(b), projeto, 'nenhuma cópia nova');
  assert.ok(!b.url().includes('sala='));
  await fechar();
});

test('voltar: navegador sem dados recupera a vaga pelo apelido', { timeout: 150000 }, async () => {
  const {
    paginas: [a, b],
    codigo,
    fechar,
  } = await grupo();
  await escreverTexto(b, 'escrito pela Bia');
  await converge([a, b]);
  await b.context().close();
  await ambiente.projeto('outro-computador', deckPadrao('outra apresentação'));
  const novo = await ambiente.pessoa('outro-computador');
  await entrarNaSala(novo, codigo, 'bia');
  await converge([a, novo]);
  assert.equal(await texto(novo), 'escrito pela Bia');
  await abrirPainel(a);
  await painel(a).getByRole('heading', { name: 'Pessoas · 2 de 4' }).waitFor();
  await fechar();
});

test('trocar de projeto com o grupo ligado não leva o outro deck para a sala', { timeout: 150000 }, async () => {
  const {
    paginas: [a, b],
    fechar,
  } = await grupo();
  const antes = await retrato(a);
  await ambiente.projeto('alheio', deckPadrao('não é do grupo'));
  await a.evaluate(async () => (await import('/src/lib/projetos/autossave.svelte.ts')).autossave.abrirProjetoExistente('alheio'));
  await espera(2000);
  assert.deepStrictEqual(await retrato(b), antes);
  assert.equal(await texto(a), 'não é do grupo');
  await fechar();
});

test('imagens descem várias ao mesmo tempo e o cabeçalho mostra o progresso', { timeout: 150000 }, async () => {
  const {
    paginas: [a, b],
    fechar,
  } = await grupo();
  const svg = (i) =>
    'data:image/svg+xml;base64,' +
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${10 + i}" height="9"><rect width="9" height="9"/></svg>`).toString('base64');
  const imagens = Array.from({ length: 8 }, (_, i) => svg(i));
  // Download lento só para quem entrou: dá para ver o indicador e contar o paralelismo.
  const rede = { agora: 0, maximo: 0 };
  await b.route('**/api/colab/salas/*/imagens/*', async (rota) => {
    if (rota.request().method() !== 'GET') return rota.continue();
    rede.maximo = Math.max(rede.maximo, ++rede.agora);
    await espera(700);
    await rota.continue();
    rede.agora--;
  });
  for (const imagem of imagens) await noEditor(a, `editor.addBlockWithData('figura', { imagem: arg, alt: 'x' });`, imagem);
  await b.locator('.group-files', { hasText: /Baixando imagens|Esperando/ }).waitFor({ timeout: 20000 });
  await b.waitForFunction(
    async (esperadas) => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const tem = editor.slides[0].blocks.filter((x) => x.type === 'figura').map((x) => x.data.imagem);
      return esperadas.every((imagem) => tem.includes(imagem));
    },
    imagens,
    { timeout: 30000 },
  );
  assert.ok(rede.maximo >= 2, `downloads simultâneos: ${rede.maximo}`);
  await b.locator('.group-files').waitFor({ state: 'hidden', timeout: 10000 });
  await fechar();
});
