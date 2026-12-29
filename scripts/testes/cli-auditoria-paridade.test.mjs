// MEMÓRIA: não remover este import. Execute via npm test -- scripts/cli-auditoria-paridade.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, copyFile, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { abrir, paraNDJSON } from '../../src/lib/deck/ndjson.ts';
import { transacao } from '../../src/lib/deck/operacoes.ts';
import { ESQUEMA_REGISTROS } from '../../src/lib/deck/esquema.ts';
import { atualizarArquivosDoAgente } from '../../vite/arquivos-agente.ts';

const exec = promisify(execFile);
const sha = (texto) => createHash('sha256').update(texto).digest('hex');

test('ndjson preserva animacao: false no bloco dinamico', () => {
  const ndjson =
    [
      JSON.stringify({ f: 'nuwell/deck/1', v: 3, t: 'Dinâmico' }),
      JSON.stringify({
        i: 's0000001',
        T: 'slide',
        d: { categoria: 'Fundo' },
        g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['bg']] },
      }),
      JSON.stringify({ i: 'bg', T: 'dinamico', d: { estilo: 'aurora', animacao: false } }),
    ].join('\n') + '\n';
  const aberto = abrir(ndjson);
  assert.equal(aberto.ok, true, aberto.erro);
  assert.equal(aberto.deck.slides[0].blocks[0].data.animacao, false);
  const reaberto = abrir(paraNDJSON(aberto.deck));
  assert.equal(reaberto.ok, true, reaberto.erro);
  assert.equal(reaberto.deck.slides[0].blocks[0].data.animacao, false);
});

test('transacao aceita set de motion no slide', () => {
  const ndjson =
    [
      JSON.stringify({ f: 'nuwell/deck/1', v: 3, t: 'Motion' }),
      JSON.stringify({
        i: 's0000001',
        T: 'slide',
        d: { categoria: 'Motion' },
        g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['t']] },
      }),
      JSON.stringify({ i: 't', T: 'texto', d: { texto: 'Oi' } }),
    ].join('\n') + '\n';
  const aberto = abrir(ndjson);
  assert.equal(aberto.ok, true, aberto.erro);
  const res = transacao(aberto.deck, [
    { op: 'set', s: 's0000001', d: { motion: { transition: { transition: 'cube', speed: 1.25 } } } },
  ]);
  assert.equal(res.ok, true, res.erro);
  assert.deepEqual(res.deck.slides[0].motion, { transition: { transition: 'cube', speed: 1.25 } });
});

test('ESQUEMA_REGISTROS declara transicao/animacao em slide e campos novos de equacao/tabela', () => {
  const slideSchema = ESQUEMA_REGISTROS.oneOf.find((s) => s.properties?.T?.const === 'slide');
  assert.ok(slideSchema.properties.d.properties.transicao);
  assert.ok(slideSchema.properties.d.properties.animacao);
  const eqSchema = ESQUEMA_REGISTROS.oneOf.find((s) => s.properties?.T?.const === 'equacao');
  assert.ok(eqSchema.properties.d.properties.grafico);
  assert.ok(eqSchema.properties.d.properties.heatmap);
  assert.ok(eqSchema.properties.d.properties.numerada);
  const tabSchema = ESQUEMA_REGISTROS.oneOf.find((s) => s.properties?.T?.const === 'tabela');
  assert.ok(tabSchema.properties.d.properties.estilo);
  assert.ok(tabSchema.properties.d.properties.mapaCalor);
  assert.ok(tabSchema.properties.d.properties.grafico);
});

test('nuwell.py: lista aceita harmonia e justify; timeline aceita estilo/linha/imagem; alterar faz merge profundo; slide funciona', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-cli-paridade-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const script = join(root, 'nuwell.py');
  await copyFile(new URL('../../vite/templates/nuwell.py', import.meta.url), script);

  const run = async (args) => {
    try {
      const { stdout } = await exec('python3', [script, ...args], { cwd: root });
      return JSON.parse(stdout);
    } catch (error) {
      if (error.stdout) return JSON.parse(error.stdout);
      throw error;
    }
  };

  // 1. lista: harmonia + justify
  await writeFile(join(root, 'itens.txt'), '- Um\n- Dois\n');
  const listaRes = await run([
    'lista',
    '--bloco',
    'l1',
    '--itens-arquivo',
    'itens.txt',
    '--cor-marcador',
    'var(--harmonia-annotation-1)',
    '--cor-texto',
    'var(--harmonia-text-0)',
    '--alinhamento',
    'justify',
  ]);
  assert.equal(listaRes.ok, true, JSON.stringify(listaRes));
  assert.equal(listaRes.registro.d.corMarcador, 'var(--harmonia-annotation-1)');
  assert.equal(listaRes.registro.aparencia.alinhamento, 'justify');

  // 2. timeline: estilo, linha, visaoLinha, transicao, imagem, alt
  await writeFile(
    join(root, 'ev.json'),
    JSON.stringify([{ quando: '1969', titulo: 'Apollo 11', imagem: 'imagens/lua.png', alt: 'Lua' }]),
  );
  const tlRes = await run([
    'timeline',
    '--bloco',
    'tl1',
    '--eventos-arquivo',
    'ev.json',
    '--estilo',
    'cartao',
    '--linha',
    'espaco',
    '--visao-linha',
    'inteira',
    '--transicao',
    'corte',
  ]);
  assert.equal(tlRes.ok, true, JSON.stringify(tlRes));
  assert.equal(tlRes.registro.d.estilo, 'cartao');
  assert.equal(tlRes.registro.d.linha, 'espaco');
  assert.equal(tlRes.registro.d.visaoLinha, 'inteira');
  assert.equal(tlRes.registro.d.transicao, 'corte');
  assert.equal(tlRes.registro.d.eventos[0].imagem, 'imagens/lua.png');

  // 3. servidor mock para testar alterar (merge profundo) e slide
  const deckInicial =
    [
      JSON.stringify({ f: 'nuwell/deck/1', v: 3, t: 'CLI' }),
      JSON.stringify({
        i: 's0000001',
        T: 'slide',
        d: {},
        g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['eq']] },
      }),
      JSON.stringify({
        i: 'eq',
        T: 'equacao',
        d: {
          latex: 'z=x^2+y^2',
          grafico: { ativo: true, zoom: 100, opcoes: { visualStyle: 'blueprint', autoRotate: true } },
        },
      }),
    ].join('\n') + '\n';
  await writeFile(join(root, 'deck.ndjson'), deckInicial);

  const recebidos = [];
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    recebidos.push(JSON.parse(body));
    res.setHeader('Content-Type', 'application/json');
    res.end('{"ok":true}');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}`;
  const base = sha(deckInicial);

  // Merge profundo em equacao.grafico.opcoes
  await writeFile(join(root, 'patch.json'), JSON.stringify({ grafico: { opcoes: { autoRotateSpeed: 'fast' } } }));
  const altRes = await run([
    '--servidor',
    url,
    'alterar',
    '--slide',
    's0000001',
    '--bloco',
    'eq',
    '--dados-arquivo',
    'patch.json',
    '--base',
    base,
    '--simular',
  ]);
  assert.equal(altRes.ok, true, JSON.stringify(altRes));
  const eqProposto = recebidos.at(-1).texto.trim().split('\n').map(JSON.parse).at(-1);
  assert.deepEqual(eqProposto.d.grafico, {
    ativo: true,
    zoom: 100,
    opcoes: { visualStyle: 'blueprint', autoRotate: true, autoRotateSpeed: 'fast' },
  });

  // Subcomando slide: transicao, animacao, subslide
  const slRes = await run([
    '--servidor',
    url,
    'slide',
    '--slide',
    's0000001',
    '--subslide',
    '--transicao',
    'morph',
    '--velocidade-transicao',
    '1.5',
    '--animacao-modo',
    'spotlight',
    '--animacao-destaque',
    'neon-box',
    '--base',
    base,
    '--simular',
  ]);
  assert.equal(slRes.ok, true, JSON.stringify(slRes));
  const slideProposto = recebidos.at(-1).texto.trim().split('\n').map(JSON.parse)[1];
  assert.equal(slideProposto.d.subslide, true);
  assert.deepEqual(slideProposto.d.transicao, { transition: 'morph', speed: 1.5 });
  assert.deepEqual(slideProposto.d.animacao, { mode: 'spotlight', spotlightStyle: 'neon-box' });
});

test('atualizarArquivosDoAgente atualiza arquivos gerenciados e preserva personalizados', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-sync-agente-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, 'AGENTS.md'), '# Editar esta apresentação Nuwell\nversao antiga\n');
  await writeFile(join(root, 'nuwell.py'), '# CLI personalizada do usuário\n');
  const atualizados = await atualizarArquivosDoAgente(root, 'demo');
  assert.ok(atualizados.includes('AGENTS.md'));
  assert.ok(atualizados.includes('SKILL.md'));
  assert.ok(atualizados.includes('deck.schema.json'));
  assert.ok(!atualizados.includes('nuwell.py'));
  assert.equal(await readFile(join(root, 'nuwell.py'), 'utf8'), '# CLI personalizada do usuário\n');
  const forcados = await atualizarArquivosDoAgente(root, 'demo', { forcar: true });
  assert.deepEqual(forcados, ['nuwell.py']);
});

test('nuwell.py texto: colorir, marcar com slots inteligentes, formatar, limpar e aparência do bloco', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-cli-texto-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const script = join(root, 'nuwell.py');
  await copyFile(new URL('../../vite/templates/nuwell.py', import.meta.url), script);

  const run = async (args) => {
    try {
      const { stdout } = await exec('python3', [script, ...args], { cwd: root });
      return JSON.parse(stdout);
    } catch (error) {
      if (error.stdout) return JSON.parse(error.stdout);
      throw error;
    }
  };

  // 1. Offline: gera bloco texto com cor harmônica, marca-texto inteligente, negrito e aparência
  const offline = await run([
    'texto',
    '--bloco',
    'resumo',
    '--conteudo',
    'Conceitos de álgebra linear e otimização aplicados.',
    '--colorir',
    'álgebra linear',
    'var(--harmonia-text-0)',
    '--marcar',
    'otimização',
    'marcador:destaque',
    '--negrito',
    'aplicados',
    '--cor-texto',
    'var(--harmonia-text-1)',
    '--alinhamento',
    'left',
    '--alinhamento-vertical',
    'top',
  ]);
  assert.equal(offline.ok, true, JSON.stringify(offline));
  assert.equal(
    offline.registro.d.texto,
    'Conceitos de \\textcolor{var(--harmonia-text-0)}{álgebra linear} e \\colorbox{marcador:destaque}{otimização} \\textbf{aplicados}.',
  );
  assert.deepEqual(offline.registro.aparencia, {
    corTexto: 'var(--harmonia-text-1)',
    alinhamento: 'left',
    alinhamentoVertical: 'top',
  });

  // 2. Validação: rejeita cor inválida e trecho ausente
  const corRuim = await run(['texto', '--bloco', 'x', '--conteudo', 'Oi', '--colorir', 'Oi', 'red;url(x)']);
  assert.equal(corRuim.ok, false);
  const trechoAusente = await run([
    'texto',
    '--bloco',
    'x',
    '--conteudo',
    'Oi',
    '--marcar',
    'nada',
    'marcador:amarelo',
  ]);
  assert.equal(trechoAusente.ok, false);

  // 3. Online (--simular): edita bloco existente e limpa cores
  const deckOriginal =
    [
      JSON.stringify({ f: 'nuwell/deck/1', v: 3, t: 'Texto CLI' }),
      JSON.stringify({
        i: 's0000001',
        T: 'slide',
        d: { categoria: 'Aula' },
        g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['intro']] },
      }),
      JSON.stringify({
        i: 'intro',
        T: 'texto',
        d: { texto: 'Texto \\textcolor{#dc2626}{vermelho} e \\colorbox{marcador:amarelo}{marcado}.' },
      }),
    ].join('\n') + '\n';
  await writeFile(join(root, 'deck.ndjson'), deckOriginal);
  const base = sha(deckOriginal);

  const recebidos = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      recebidos.push(JSON.parse(body));
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}`;

  const limpo = await run([
    '--servidor',
    url,
    'texto',
    '--slide',
    's0000001',
    '--bloco',
    'intro',
    '--limpar-cor',
    'marcado',
    '--base',
    base,
    '--simular',
  ]);
  assert.equal(limpo.ok, true, JSON.stringify(limpo));
  const blocoProposto = recebidos.at(-1).texto.trim().split('\n').map(JSON.parse)[2];
  assert.equal(blocoProposto.d.texto, 'Texto \\textcolor{#dc2626}{vermelho} e marcado.');
});
