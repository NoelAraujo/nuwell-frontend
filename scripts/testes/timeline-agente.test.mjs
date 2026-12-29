// MEMÓRIA: não remover este import. Execute via npm test -- scripts/timeline-agente.test.mjs.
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

const executar = promisify(execFile);
const hash = (texto) => createHash('sha256').update(texto).digest('hex');

async function ambiente(t) {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-timeline-agente-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const script = join(root, 'nuwell.py');
  await copyFile(new URL('../../vite/templates/nuwell.py', import.meta.url), script);
  const eventos = join(root, 'eventos.json');
  async function chamar(opcoes = [], conteudo) {
    if (conteudo !== undefined) await writeFile(eventos, JSON.stringify(conteudo));
    try {
      const { stdout } = await executar('python3', [script, ...opcoes], { cwd: root });
      return JSON.parse(stdout);
    } catch (erro) {
      if (erro.stdout) return JSON.parse(erro.stdout);
      throw erro;
    }
  }
  return { root, eventos, chamar };
}

test('agente timeline: geração offline omite padrões, preserva zero, ordem e Unicode', async (t) => {
  const { chamar, eventos } = await ambiente(t);
  const entrada = [
    { quando: 'Origem', titulo: '😀'.repeat(500), valor: 0, texto: '' },
    { quando: 'Antes', titulo: 'Evento', valor: -2 },
  ];
  const resultado = await chamar(
    [
      'timeline',
      '--bloco',
      'cronologia',
      '--eventos-arquivo',
      eventos,
      '--orientacao',
      'horizontal',
      '--escala',
      'uniforme',
      '--detalhe',
      '--marcador',
      'circulo',
      '--cor',
      'var(--deck-ink)',
      '--destaque',
      '0',
      '--revelacao',
      'foco',
    ],
    entrada,
  );
  assert.equal(resultado.ok, true);
  assert.deepEqual(resultado.registro, {
    i: 'cronologia',
    T: 'timeline',
    d: { eventos: entrada.map(({ texto: _texto, ...evento }) => evento) },
  });
  assert.deepEqual((await chamar(['timeline', '--bloco', 'vazio', '--eventos-arquivo', eventos], [])).registro.d, {});
  const proporcional = await chamar(
    ['timeline', '--bloco', 'linha', '--eventos-arquivo', eventos, '--escala', 'proporcional'],
    [{ quando: 'Início', titulo: 'Evento' }],
  );
  assert.equal(proporcional.avisos.length, 1);
});

test('agente timeline: dados inválidos são recusados sem geração parcial', async (t) => {
  const { chamar, eventos } = await ambiente(t);
  for (const entrada of [
    null,
    {},
    [{}],
    [{ quando: ' ', titulo: 'Evento' }],
    [{ quando: '2000', titulo: '😀'.repeat(501) }],
    [{ quando: '2000', titulo: 'Evento', valor: true }],
    [{ quando: '2000', titulo: 'Evento', selecionado: true }],
  ]) {
    assert.equal((await chamar(['timeline', '--bloco', 'linha', '--eventos-arquivo', eventos], entrada)).ok, false);
  }
  const entrada = [{ quando: '2000', titulo: 'Evento' }];
  for (const opcoes of [
    ['--destaque', '1'],
    ['--destaque', '-1'],
    ['--cor', 'red'],
  ]) {
    assert.equal(
      (await chamar(['timeline', '--bloco', 'linha', '--eventos-arquivo', eventos, ...opcoes], entrada)).ok,
      false,
    );
  }
  assert.equal((await chamar(['timeline', '--bloco', 'ID-invalido'])).ok, false);
});

test('agente timeline: revisão obsoleta recusa antes da rede e simulação não grava nem cria backup', async (t) => {
  const { chamar, root, eventos } = await ambiente(t);
  const texto =
    [
      { f: 'nuwell/deck/1', v: 3, t: 'Teste' },
      {
        i: 's0000001',
        T: 'slide',
        d: { categoria: 'HISTÓRIA' },
        g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['linha']] },
      },
      { i: 'linha', T: 'timeline', d: { eventos: [{ quando: '2000', titulo: 'Antigo' }] } },
    ]
      .map(JSON.stringify)
      .join('\n') + '\n';
  await writeFile(join(root, 'deck.ndjson'), texto);
  const base = ['timeline', '--slide', 's0000001', '--bloco', 'linha', '--eventos-arquivo', eventos];
  assert.match((await chamar([...base, '--base', 'obsoleta'], [])).erro, /revisão mudou/);
  const recebidas = [];
  const server = createServer(async (req, res) => {
    let corpo = '';
    for await (const parte of req) corpo += parte;
    recebidas.push({ url: req.url, metodo: req.method, corpo: JSON.parse(corpo) });
    res.setHeader('Content-Type', 'application/json');
    res.end('{"ok":true}');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const resultado = await chamar(
    [
      '--servidor',
      `http://127.0.0.1:${server.address().port}`,
      ...base,
      '--base',
      hash(texto),
      '--simular',
      '--sem-detalhe',
    ],
    [{ quando: '2020', titulo: 'Novo', valor: 0 }],
  );
  assert.equal(resultado.simulacao, true);
  assert.equal(recebidas.length, 1);
  assert.equal(recebidas[0].url, '/api/deck/validar');
  const bloco = recebidas[0].corpo.texto.trim().split('\n').map(JSON.parse).at(-1);
  assert.deepEqual(bloco.d, { eventos: [{ quando: '2020', titulo: 'Novo', valor: 0 }], detalhe: false });
  assert.equal(await readFile(join(root, 'deck.ndjson'), 'utf8'), texto);
  await assert.rejects(readFile(join(root, 'deck.ndjson.backup')), { code: 'ENOENT' });
});
