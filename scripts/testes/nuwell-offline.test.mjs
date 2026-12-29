// MEMÓRIA: não remover este import. Execute via npm test -- scripts/nuwell-offline.test.mjs.
// systemd-run limita Node + Python; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, copyFile, writeFile, readFile, readdir, rm, stat, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { abrir, paraNDJSON } from '../../src/lib/deck/ndjson.ts';
import { ESQUEMA_REGISTROS } from '../../src/lib/deck/esquema.ts';
import { TIPOS, blocoNovo } from '../../src/lib/deck/catalogo.ts';
import { CENAS } from '../../src/lib/cenas3d/indice.ts';
import { criarServico } from '../../vite/servico.ts';

const exec = promisify(execFile);
const sha = (texto) => createHash('sha256').update(texto).digest('hex');
const SCRIPT = new URL('../../vite/templates/nuwell.py', import.meta.url);

async function pasta(t, deck, raiz) {
  const dir = raiz ?? (await mkdtemp(join(tmpdir(), 'nuwell-offline-')));
  if (!raiz) t.after(() => rm(dir, { recursive: true, force: true }));
  await copyFile(SCRIPT, join(dir, 'nuwell.py'));
  await writeFile(join(dir, 'deck.schema.json'), JSON.stringify(ESQUEMA_REGISTROS));
  if (deck !== undefined) await writeFile(join(dir, 'deck.ndjson'), deck);
  const rodar = async (...args) => {
    const env = { ...process.env, PYTHONDONTWRITEBYTECODE: '1' };
    delete env.NUWELL_URL;
    try {
      const { stdout } = await exec('python3', [join(dir, 'nuwell.py'), ...args], { cwd: dir, env });
      return { code: 0, ...JSON.parse(stdout) };
    } catch (erro) {
      if (typeof erro.code !== 'number') throw erro;
      return { code: erro.code, ...JSON.parse(erro.stdout) };
    }
  };
  return { dir, rodar, ler: () => readFile(join(dir, 'deck.ndjson'), 'utf8') };
}

const cabecalho = { f: 'nuwell/deck/1', v: 3, t: 'Corpus' };
const slide = (i, ids, d = {}, g = {}) => ({
  i,
  T: 'slide',
  d,
  g: { base: 'coluna', colunas: [1], linhas: ids.map(() => 1), areas: ids.map((id) => [id]), ...g },
});
const linhas = (...itens) => itens.map((item) => JSON.stringify(item)).join('\n') + '\n';
const umBloco = (bloco) => linhas(cabecalho, slide('s0000001', [bloco.i]), bloco);

/** Um deck por tipo de bloco, como o editor o grava, mais variantes com os campos opcionais. */
function corpus() {
  const docs = TIPOS.map((tipo) => {
    const bloco = blocoNovo(tipo, 'alvo');
    return paraNDJSON({
      titulo: tipo,
      slides: [
        {
          id: 1,
          layout: 'coluna',
          category: '',
          footer: '',
          number: '',
          square: false,
          blocks: [bloco],
          grid: { colunas: [1], linhas: [1], areas: [['alvo']] },
        },
      ],
    });
  });
  const bloco = (T, d, extra = {}) => umBloco({ i: 'alvo', T, d, ...extra });
  docs.push(
    linhas(
      {
        ...cabecalho,
        sw: 1280,
        sh: 720,
        m: { autor: 'A', referencias: { a: 'b' } },
        ap: { raio: 1, espaco: 1, margem: 2 },
        cfg: { tema: 'dark', escalaConteudo: 1, transicao: 'fade', entorno: { posicaoImagem: 'top-left' } },
      },
      slide(
        's0000001',
        ['um'],
        {
          categoria: 'c',
          rodape: 'r',
          escalaTexto: 1.5,
          espacamento: 'airy',
          origem: { arquivo: 'a.tex', linha: 3 },
          referencias: [{ chave: 'k', rotulo: '1', texto: 't', ausente: false }],
          transicao: { transition: 'fade', speed: 1 },
          animacao: { mode: 'reveal', speed: 1, granularity: { list: 'item' } },
          fundo: {
            tipo: 'imagem',
            imagem: 'imagens/a.png',
            foco: { x: 0, y: 1 },
            veu: { cor: 'claro', intensidade: 0.5 },
          },
        },
        { colunas: [1, 1], linhas: [1], areas: [['um', '.']], vagas: [{ c0: 1, c1: 2, l0: 0, l1: 1 }] },
      ),
      {
        i: 'um',
        T: 'texto',
        d: { texto: 'oi' },
        aparencia: {
          corTexto: '#fff',
          borda: 'rgb(0, 0, 0)',
          corFundo: 'var(--harmonia-text-1)',
          alinhamento: 'left',
          espaco: 1,
        },
      },
    ),
    bloco(
      'titulo',
      { titulo: [{ t: 'a', a: { bold: true, color: '#112233', script: 'super' } }, 'b'], subtitulo: 's' },
      {
        aparencia: { titulo: { align: 'left', accentColor: '#123', gap: 1 } },
      },
    ),
    bloco('lista', {
      itens: ['a'],
      estrutura: [{ texto: 'a', rotulo: 'r', solucao: 's', filhos: [{ texto: 'b' }] }],
      ordenada: true,
      inicio: 2,
      corMarcador: '#abc',
      colunas: 2,
      espacoTitulo: 1,
    }),
    bloco('caixa', {
      estilo: 'alerta',
      visual: 'faixa',
      conteudo: [
        { tipo: 'texto', texto: 'a' },
        { tipo: 'lista', ordenada: true, estrutura: [{ texto: 'x' }] },
      ],
    }),
    bloco('codigo', {
      codigo: 'a\nb',
      linguagem: 'py',
      linhasDestacadas: [2],
      atividades: { typing: true, durationSeconds: 60, maxStudents: 5 },
    }),
    bloco('tabela', {
      cabecalhos: ['a', 'b'],
      linhas: [['1', '2']],
      estilo: { zebra: true },
      mapaCalor: { ativo: true },
      grafico: { tipo: 'linhas' },
    }),
    bloco('atividade', { modalidade: 'votacao', pergunta: 'p', opcoes: ['a', 'b'], durationSeconds: 60 }),
    bloco('atividade', { modalidade: 'resposta-aberta', pergunta: 'p', maxCaracteres: 100 }),
    bloco('timeline', {
      eventos: [{ quando: '1', titulo: 't', imagem: 'imagens/a.png', valor: 2 }],
      destaque: 0,
      linha: 'principal',
    }),
    bloco('dinamico', {
      paleta: 'custom',
      cores: { fundo: '#000000', manchas: ['#111111', '#222222', '#333333', '#444444'] },
    }),
    bloco('dinamico', {
      paleta: 'oceano',
      cores: { fundo: '#06202b', manchas: ['#0ea5a4', '#3b82f6', '#67e8f9', '#164e63'] },
    }),
    bloco('comparacao', {
      anotacoes: [{ id: 'a1', camada: 'inicial', texto: 't', ponto: { x: 0, y: 0 }, caixa: { x: 1, y: 1 } }],
    }),
    bloco('dispositivo', {
      aparelho: 'conjunto',
      telas: { secundaria: { imagem: 'imagens/a.png' } },
      poster: { imagem: 'imagens/p.png', proporcao: 1.5 },
    }),
    bloco('equacao', {
      latex: 'a+b',
      anotacoesEquacao: {
        estilo: 'chamadas',
        alvos: [{ id: 'x', seletor: { tipo: 'trecho', inicio: 0, fim: 1, latex: 'a' } }],
        comentarios: [{ id: 'c', alvo: 'x', titulo: 't', posicoes: { chaves: { x: 0, y: 1 } } }],
        marcas: [{ id: 'm', alvo: 'x', tipo: 'rotulo', cor: '#112233', rotulo: 'r' }],
      },
    }),
    bloco('figura', {
      tikz: '\\draw (0,0);',
      focoImagem: { x: 0, y: 0 },
      ampliacaoImagem: 2,
      figuraModelo: {
        versao: 1,
        unidade: 'cm',
        dimensao: 2,
        camera: { posicao: [0, 0, 10], alvo: [0, 0, 0], cima: [0, 1, 0] },
        elementos: [{ id: 'p', tipo: 'ponto', papel: 'tinta', pos: [0, 0, 0], tamanho: 1 }],
      },
    }),
    bloco('movimento', {
      reproducao: 'passos',
      motor: 'formas3d',
      cena: 'plano-inclinado',
      corpo: 'falcon9',
      estilo: 'tecnico',
      titulo: 'Rampa',
      v0: 12,
      aceleracao: -2,
      angulo: 35,
      raio: 150,
      gravidade: 9.8,
      passos: 6,
      mostrarTrajetoria: false,
      mostrarVetores: false,
      mostrarGrade: false,
      quadriculado: true,
      mostrarRotulos: false,
      girarCamera: true,
      corCorpo: '#112233',
      corVelocidade: '#22aa44',
      corAceleracao: '#ee3322',
      fundo: 'escuro',
      duracao: 900,
    }),
  );
  return docs;
}

const TROCAS = [null, true, -1, 0, 0.5, 7, 1e9, '', 'zzz', '#12', 'imagens/../x', [], {}, 'x'.repeat(60000)];

/** Variantes de um deck trocando, apagando ou acrescentando um valor de cada vez. */
function* mutacoes(texto) {
  const itens = texto
    .trimEnd()
    .split('\n')
    .map((linha) => JSON.parse(linha));
  const montar = (indice, item) => linhas(...itens.map((outro, i) => (i === indice ? item : outro)));
  function* caminhos(valor, caminho = []) {
    yield [caminho, valor];
    if (valor && typeof valor === 'object')
      for (const [chave, filho] of Object.entries(valor)) yield* caminhos(filho, [...caminho, chave]);
  }
  for (const [indice, item] of itens.entries()) {
    for (const [caminho, valor] of caminhos(item)) {
      const alterar = (fn) => {
        const copia = structuredClone(item);
        const pai = caminho.slice(0, -1).reduce((no, chave) => no[chave], copia);
        fn(pai, caminho.at(-1), copia);
        return montar(indice, copia);
      };
      if (caminho.length) {
        for (const troca of TROCAS)
          yield [
            `${item.T} ${caminho.join('.')} = ${JSON.stringify(troca).slice(0, 20)}`,
            alterar((pai, chave) => (pai[chave] = troca)),
          ];
        yield [
          `${item.T} sem ${caminho.join('.')}`,
          alterar((pai, chave) => (Array.isArray(pai) ? pai.splice(Number(chave), 1) : delete pai[chave])),
        ];
        if (Array.isArray(valor) && valor.length)
          yield [
            `${item.T} repete ${caminho.join('.')}`,
            alterar((pai, chave) => pai[chave].push(structuredClone(pai[chave][0]))),
          ];
      }
      if (valor && typeof valor === 'object' && !Array.isArray(valor)) {
        const copia = structuredClone(item);
        caminho.reduce((no, chave) => no[chave], copia).zzInvalido = 1;
        yield [`${item.T} extra em ${caminho.join('.')}`, montar(indice, copia)];
      }
    }
  }
}

const AVALIAR = `
import importlib.util, json, sys
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("nuwell", sys.argv[1])
n = importlib.util.module_from_spec(spec); spec.loader.exec_module(n)
saida = []
for base, texto in json.load(sys.stdin):
    try:
        n.validar_offline(texto, None if base is None else n.alvos_conhecidos(base)); saida.append(None)
    except ValueError as erro:
        saida.append(str(erro))
    except Exception as erro:
        saida.append("EXCECAO " + type(erro).__name__ + ": " + str(erro))
print(json.dumps(saida))
`;

function validarNoPython(dir, casos) {
  const saida = spawnSync('python3', ['-c', AVALIAR, join(dir, 'nuwell.py')], {
    input: JSON.stringify(casos),
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  assert.equal(saida.status, 0, saida.stderr);
  return JSON.parse(saida.stdout);
}

const codecAceita = (texto) => {
  try {
    return abrir(texto).ok;
  } catch {
    return false;
  }
};

test('offline aceita o corpus e os exemplos que o codec aceita', async (t) => {
  const { dir } = await pasta(t);
  const docs = corpus();
  const raiz = new URL('../../', import.meta.url);
  let doRepositorio = 0;
  for (const grupo of ['examples', 'scripts/fixtures']) {
    const nomes = await readdir(new URL(`${grupo}/`, raiz), { recursive: true });
    for (const nome of nomes.filter((item) => item.endsWith('.ndjson'))) {
      const texto = await readFile(new URL(`${grupo}/${nome}`, raiz), 'utf8');
      if (!codecAceita(texto)) continue;
      docs.push(texto);
      doRepositorio += 1;
    }
  }
  t.diagnostic(`${doRepositorio} decks do repositório aceitos pelo codec`);
  assert.ok(doRepositorio >= 3);
  for (const doc of docs)
    assert.ok(codecAceita(doc), `corpus inválido para o codec: ${abrir(doc).erro}\n${doc.slice(0, 400)}`);
  const erros = validarNoPython(
    dir,
    docs.map((doc) => [null, doc]),
  );
  assert.deepEqual(erros.filter(Boolean), []);
});

test('offline recusa tudo o que o codec recusa (mutações do corpus)', async (t) => {
  const { dir } = await pasta(t);
  const faltas = new Map();
  let total = 0;
  for (const doc of corpus()) {
    const recusados = [];
    for (const [nome, texto] of mutacoes(doc)) if (!codecAceita(texto)) recusados.push([nome, texto]);
    total += recusados.length;
    const erros = validarNoPython(
      dir,
      recusados.map(([, texto]) => [doc, texto]),
    );
    erros.forEach((erro, i) => {
      if (erro && !erro.startsWith('EXCECAO')) return;
      const [nome, texto] = recusados[i];
      faltas.set(
        nome,
        `${erro ?? 'aceito'} | codec: ${(() => {
          try {
            return abrir(texto).erro;
          } catch (e) {
            return e.message;
          }
        })()}`,
      );
    });
  }
  t.diagnostic(`${total} variantes recusadas pelo codec`);
  assert.ok(total > 1000, `poucas variantes: ${total}`);
  assert.deepEqual([...faltas].slice(0, 60), [], `${faltas.size} divergências`);
});

const base = () =>
  linhas(cabecalho, slide('s0000001', ['intro']), { i: 'intro', T: 'texto', d: { texto: 'Antes   depois' } });

test('gravação offline: revisão, simulação, backup, permissões, linhas preservadas e falha sem efeito', async (t) => {
  const original = base().trimEnd(); // sem quebra de linha final
  const env = await pasta(t, original);
  await chmod(join(env.dir, 'deck.ndjson'), 0o640);
  await writeFile(join(env.dir, 'dados.json'), JSON.stringify({ texto: 'Novo' }));
  const lido = await env.rodar('listar');
  assert.equal(lido.modo, 'offline');
  const alterar = (...extra) =>
    env.rodar('alterar', '--slide', 's0000001', '--bloco', 'intro', '--dados-arquivo', 'dados.json', ...extra);

  const velha = await alterar('--base', 'f'.repeat(64));
  assert.equal(velha.code, 1);
  assert.match(velha.erro, /revisão mudou/);
  const simulada = await alterar('--base', lido.revisao, '--simular');
  assert.equal(simulada.simulacao, true, simulada.erro);
  assert.equal(await env.ler(), original);
  await assert.rejects(stat(join(env.dir, 'deck.ndjson.backup')));

  await writeFile(join(env.dir, 'ruim.json'), JSON.stringify({ texto: 5 }));
  const invalida = await env.rodar(
    'alterar',
    '--slide',
    's0000001',
    '--bloco',
    'intro',
    '--dados-arquivo',
    'ruim.json',
    '--base',
    lido.revisao,
  );
  assert.equal(invalida.code, 1);
  assert.match(invalida.erro, /slide s0000001, bloco "intro": item\.d\.texto/);
  assert.equal(await env.ler(), original);
  await assert.rejects(stat(join(env.dir, 'deck.ndjson.backup')));

  const gravada = await alterar('--base', lido.revisao);
  assert.equal(gravada.modo, 'offline', gravada.erro);
  const novo = await env.ler();
  assert.equal(gravada.revisao, sha(novo));
  assert.ok(!novo.endsWith('\n'));
  assert.deepEqual(novo.split('\n').slice(0, 2), original.split('\n').slice(0, 2));
  assert.equal(await readFile(join(env.dir, 'deck.ndjson.backup'), 'utf8'), original);
  assert.equal((await stat(join(env.dir, 'deck.ndjson'))).mode & 0o777, 0o640);
  assert.deepEqual(
    (await readdir(env.dir)).filter((nome) => nome.startsWith('.deck-tmp')),
    [],
  );
  assert.equal(abrir(novo).ok, true);
});

test('duas execuções simultâneas com a mesma base: só uma grava', async (t) => {
  const env = await pasta(t, base());
  const { revisao } = await env.rodar('listar');
  const resultados = await Promise.all(
    Array.from({ length: 6 }, (_, i) => env.rodar('deck', '--titulo', `Execução ${i}`, '--base', revisao)),
  );
  const certos = resultados.filter((r) => r.ok);
  assert.equal(certos.length, 1, JSON.stringify(resultados));
  assert.equal(sha(await env.ler()), certos[0].revisao);
  assert.equal(await readFile(join(env.dir, 'deck.ndjson.backup'), 'utf8'), base());
});

test('servidor informado e indisponível é erro, sem cair para offline', async (t) => {
  const env = await pasta(t, base());
  const { revisao } = await env.rodar('listar');
  const saida = await env.rodar('--servidor', 'http://127.0.0.1:9', 'deck', '--titulo', 'x', '--base', revisao);
  assert.equal(saida.code, 1);
  assert.equal(saida.modo, 'servidor');
  assert.match(saida.erro, /não respondeu/);
  assert.equal(await env.ler(), base());
});

test('alvo de anotação novo exige o editor; o já aceito continua editável', async (t) => {
  const doc = corpus().find((d) => d.includes('anotacoesEquacao'));
  const env = await pasta(t, doc);
  const { revisao } = await env.rodar('listar');
  assert.equal((await env.rodar('deck', '--titulo', 'ok', '--base', revisao, '--simular')).ok, true);
  const proposta = doc.replace('"inicio":0,"fim":1,"latex":"a"', '"inicio":2,"fim":3,"latex":"b"');
  await writeFile(join(env.dir, 'p.ndjson'), proposta);
  const saida = await env.rodar('conferir', '--arquivo', 'p.ndjson');
  assert.equal(saida.code, 1);
  assert.match(saida.erro, /alvo de anotação novo/);
});

test('ponta a ponta sem servidor: aplicar um slide com título, equação e TikZ; o serviço aberto recebe', async (t) => {
  const raiz = await mkdtemp(join(tmpdir(), 'nuwell-e2e-'));
  const { mkdir } = await import('node:fs/promises');
  const projeto = join(raiz, 'projetos', 'demo');
  await mkdir(projeto, { recursive: true });
  const env = await pasta(t, base(), projeto);
  let servico;
  const servidor = createServer((req, res) => void servico.atender(req, res, () => res.end()));
  const { abrirPastaDeProjetos } = await import('../../vite/projetos.ts');
  servico = await criarServico(raiz, abrirPastaDeProjetos(raiz), servidor);
  await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  const { WebSocket } = await import('ws');
  const socket = new WebSocket(`ws://127.0.0.1:${servidor.address().port}/api/sincronizar`);
  const mensagens = [];
  socket.on('message', (dados) => mensagens.push(JSON.parse(dados.toString())));
  const esperar = async (tipo) => {
    for (let i = 0; i < 200; i++) {
      const achada = mensagens.find((m) => m.type === tipo);
      if (achada) return achada;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error(`sem mensagem ${tipo}: ${JSON.stringify(mensagens)}`);
  };
  t.after(async () => {
    socket.close();
    await servico.fechar();
    await new Promise((resolve) => servidor.close(resolve));
    await rm(raiz, { recursive: true, force: true });
  });
  await new Promise((resolve) => socket.on('open', resolve));
  socket.send(JSON.stringify({ type: 'subscribe', nome: 'demo' }));
  await esperar('snapshot');

  const { revisao } = await env.rodar('listar');
  const proposta =
    base() +
    linhas(
      slide(
        's0000002',
        ['titulo', 'eq', 'fig'],
        {},
        {
          base: 'coluna',
          colunas: [1, 1],
          linhas: [0.3, 1],
          areas: [
            ['titulo', 'titulo'],
            ['eq', 'fig'],
          ],
        },
      ),
      { i: 'titulo', T: 'titulo', d: { titulo: 'Duas colunas' } },
      { i: 'eq', T: 'equacao', d: { latex: 'E = mc^2' } },
      { i: 'fig', T: 'figura', d: { tikz: '\\draw (0,0) -- (1,1);' } },
    );
  await writeFile(join(env.dir, 'proposta.ndjson'), proposta);
  assert.equal((await env.rodar('conferir', '--arquivo', 'proposta.ndjson')).validacao.slides, 2);
  const aplicada = await env.rodar('aplicar', '--arquivo', 'proposta.ndjson', '--base', revisao);
  assert.equal(aplicada.modo, 'offline', aplicada.erro);
  assert.equal(await env.ler(), proposta);
  assert.equal(abrir(proposta).deck.slides.length, 2);
  const patch = await esperar('patch');
  assert.equal(patch.revisao, aplicada.revisao);
});

test('grafo importa rede v1, valida referências e preserva o outro bloco', async (t) => {
  const env = await pasta(t);
  const arquivo = join(env.dir, 'rede.ndjson');
  await copyFile(new URL('../fixtures/grafo-rotas.ndjson', import.meta.url), arquivo);
  const gerar = (...extra) => env.rodar('grafo', '--arquivo', arquivo, '--bloco', 'rede', ...extra);
  const gerado = await gerar();
  assert.equal(gerado.code, 0, JSON.stringify(gerado));
  assert.equal(gerado.registro.d.vertices.length, 6);
  const outro = { i: 'outra', T: 'grafos', d: {} };
  const original = linhas(cabecalho, slide('s0000001', ['rede', 'outra']), { i: 'rede', T: 'grafos', d: {} }, outro);
  const { abrirPastaDeProjetos } = await import('../../vite/projetos.ts');
  const pastaTeste = abrirPastaDeProjetos(env.dir);
  const criado = await pastaTeste.salvar('demo', original, null);
  assert.equal(criado.status, 200);
  const local = await pasta(t, undefined, join(env.dir, 'projetos/demo'));
  const aplicar = () =>
    local.rodar('grafo', '--arquivo', arquivo, '--bloco', 'rede', '--slide', 's0000001', '--base', criado.revisao);
  const salvo = await aplicar();
  assert.equal(salvo.code, 0, JSON.stringify(salvo));
  const registros = (await local.ler())
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s));
  assert.deepEqual(registros.slice(-2), [gerado.registro, outro]);
  await writeFile(arquivo, JSON.stringify({ origem: 'Z' }));
  assert.equal((await gerar()).code, 1);
});

const montagemBase = () => ({
  pecas: [
    { id: 'a', peca: 'opt-laser', x: 0, y: 0 },
    { id: 'b', peca: 'opt-espelho', x: 50, y: 0, params: { angulo: 45, ativo: true } },
  ],
  marcas: [
    {
      tipo: 'feixe',
      ancoras: [
        { peca: 'a', ponto: [0, 0, 0] },
        { peca: 'b', ponto: [0, 0, 0] },
      ],
      cor: '#ff0000',
    },
  ],
  etapas: [
    { nome: 'Início', vista: { giro: 0, inclinacao: 30, zoom: 100 }, foco: ['a'], params: { b: { angulo: 10 } } },
  ],
});
const comMontagem = (muda) => {
  const montagem = montagemBase();
  muda(montagem);
  return { montagem };
};

test('cena3d: Python e codec concordam em válidos e inválidos (referências, etapas, cena desconhecida)', async (t) => {
  const { dir } = await pasta(t);
  const comEtapas = CENAS.find((c) => c.etapas.length > 1);
  const casos = [
    ['vazio', {}, true],
    ['cena do catálogo', { cena: comEtapas.id, titulo: 'Aula', etapa: comEtapas.etapas.length - 1 }, true],
    ['montagem completa', { montagem: montagemBase(), porEtapas: false, transicao: 0 }, true],
    ['cena desconhecida', { cena: 'opt-nao-existe' }, false],
    ['prefixo desconhecido', { cena: 'xyz-cena' }, false],
    ['etapa depois da última', { cena: comEtapas.id, etapa: comEtapas.etapas.length }, false],
    ['etapa sem cena', { etapa: 1 }, false],
    ['campo desconhecido', { cena: comEtapas.id, extra: 1 }, false],
    ['peças repetidas', comMontagem((m) => m.pecas.push({ ...m.pecas[0] })), false],
    ['sem etapas', comMontagem((m) => (m.etapas = [])), false],
    ['pin sem âncora', comMontagem((m) => m.marcas.push({ tipo: 'pin', ancoras: [], cor: '#fff' })), false],
    ['feixe com uma âncora', comMontagem((m) => (m.marcas[0].ancoras.length = 1)), false],
    ['âncora para peça inexistente', comMontagem((m) => (m.marcas[0].ancoras[1].peca = 'z')), false],
    ['âncora com ponto curto', comMontagem((m) => (m.marcas[0].ancoras[0].ponto = [1, 2])), false],
    ['foco inexistente', comMontagem((m) => (m.etapas[0].foco = ['z'])), false],
    ['params de etapa para peça inexistente', comMontagem((m) => (m.etapas[0].params = { z: {} })), false],
    ['params de etapa com objeto', comMontagem((m) => (m.etapas[0].params = { b: { angulo: {} } })), false],
    ['params de peça com lista', comMontagem((m) => (m.pecas[0].params = { angulo: [1] })), false],
    ['params de peça com código', comMontagem((m) => (m.pecas[0].params = { codigo: 'é🙂'.repeat(1333) })), true],
    ['params de peça com texto longo', comMontagem((m) => (m.pecas[0].params = { nota: 'x'.repeat(4001) })), false],
    ['etapa da montagem fora do alcance', { ...comMontagem(() => {}), etapa: 1 }, false],
  ];
  const decks = casos.map(([, d]) => [null, umBloco({ i: 'cena', T: 'cena3d', d })]);
  const erros = validarNoPython(dir, decks);
  casos.forEach(([nome, , valido], i) => {
    assert.equal(codecAceita(decks[i][1]), valido, `codec: ${nome}`);
    assert.equal(erros[i] === null, valido, `Python: ${nome} (${erros[i]})`);
  });
});

test('cena3d --listar sai do esquema publicado; --cena cria, atualiza e preserva o deck', async (t) => {
  const env = await pasta(t);
  const todas = await env.rodar('cena3d', '--listar');
  assert.equal(todas.code, 0, JSON.stringify(todas));
  const listadas = todas.disciplinas.flatMap((d) => d.cenas);
  assert.deepEqual(
    listadas.map((c) => [c.id, c.nome, c.dica, c.etapas]),
    CENAS.map((c) => [c.id, c.nome, c.dica, c.etapas]),
  );
  const optica = await env.rodar('cena3d', '--listar', 'optica');
  assert.deepEqual(
    optica.disciplinas.map((d) => d.id),
    ['optica'],
  );
  assert.equal((await env.rodar('cena3d', '--listar', 'inexistente')).code, 1);

  const alvo = CENAS.find((c) => c.etapas.length > 2);
  const gerado = await env.rodar('cena3d', '--cena', alvo.id, '--bloco', 'cena', '--etapa', '2', '--sem-notas');
  assert.equal(gerado.code, 0, JSON.stringify(gerado));
  assert.deepEqual(gerado.registro, { i: 'cena', T: 'cena3d', d: { cena: alvo.id, etapa: 2, notas: false } });
  assert.equal((await env.rodar('cena3d', '--cena', 'opt-nao-existe', '--bloco', 'cena')).code, 1);
  assert.equal((await env.rodar('cena3d', '--bloco', 'cena')).code, 1);
  assert.equal((await env.rodar('cena3d', '--cena', alvo.id, '--bloco', 'cena', '--etapa', '99')).code, 1);

  const original = umBloco({ i: 'cena', T: 'cena3d', d: { cena: alvo.id } });
  const local = await pasta(t, original);
  const base = sha(original);
  const montagem = join(local.dir, 'montagem.json');
  await writeFile(montagem, JSON.stringify(montagemBase()));
  const atualizar = (...extra) => local.rodar('cena3d', '--slide', 's0000001', '--bloco', 'cena', ...extra);
  assert.equal((await atualizar('--sem-etapas')).code, 1, 'sem --base');
  const simulado = await atualizar('--sem-etapas', '--base', base, '--simular');
  assert.equal(simulado.code, 0, JSON.stringify(simulado));
  assert.equal(await local.ler(), original);
  assert.equal((await atualizar('--sem-etapas', '--titulo', 'Aula', '--base', base)).code, 0);
  const registros = (await local.ler())
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l));
  assert.deepEqual(registros[2].d, { cena: alvo.id, titulo: 'Aula', porEtapas: false });
  const nova = sha(await local.ler());
  assert.equal((await atualizar('--arquivo', montagem, '--base', nova)).code, 0);
  const comMontagemSalva = JSON.parse((await local.ler()).trim().split('\n')[2]);
  assert.deepEqual(comMontagemSalva.d.montagem, montagemBase());
  assert.equal('cena' in comMontagemSalva.d, false);
  const outraCena = await atualizar('--cena', alvo.id, '--base', sha(await local.ler()));
  assert.equal(outraCena.code, 0, JSON.stringify(outraCena));
  assert.equal('montagem' in JSON.parse((await local.ler()).trim().split('\n')[2]).d, false);
});
