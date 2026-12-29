// MEMÓRIA: não remover este import. Use npm test -- scripts/projetos.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
// Testes da pasta `projetos/` e da API (F1): o núcleo puro (`src/lib/deck/projetos.ts`)
// e o núcleo com disco (`vite/projetos.ts`) contra uma pasta TEMPORÁRIA de verdade.
// Rodar: node --test scripts/projetos.test.mjs
import { once } from 'node:events';
import { createServer, request } from 'node:http';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { blocoNovo } from '../../src/lib/deck/catalogo.ts';
import { paraNDJSON, abrir } from '../../src/lib/deck/ndjson.ts';
import {
  ARQUIVO,
  LIMITE_VIDEO_PROJETO,
  PASTA,
  ROTA,
  arquivoValido,
  caminhoDaImagem,
  caminhoDoDeck,
  nomeValido,
  slugDoTitulo,
  tipoDaImagem,
  urlDaImagem,
  urlDasImagens,
  urlDoProjeto,
  urlDosProjetos,
} from '../../src/lib/deck/projetos.ts';
import { abrirPastaDeProjetos, atender } from '../../vite/projetos.ts';

// --- Núcleo puro -----------------------------------------------------------

test('slugDoTitulo: acentos, pontuação, vazio e limite', () => {
  assert.equal(slugDoTitulo('Cidade de 15 minutos'), 'cidade-de-15-minutos');
  assert.equal(slugDoTitulo('Ação & Reação!'), 'acao-reacao');
  assert.equal(slugDoTitulo('  JÁ-é-slug  '), 'ja-e-slug');
  assert.equal(slugDoTitulo('...'), 'apresentacao');
  assert.equal(slugDoTitulo(''), 'apresentacao');
  assert.equal(slugDoTitulo('🚀🚀'), 'apresentacao');
  const longo = slugDoTitulo('palavra '.repeat(40));
  assert.ok(longo.length <= 60 && !longo.endsWith('-'), `slug longo saiu "${longo}"`);
  // O que o slug devolve é SEMPRE um nome válido (senão o autosave gravaria fora da pasta).
  for (const titulo of ['Cidade de 15 minutos', 'Ação & Reação!', '...', '', '🚀', 'x'.repeat(200)]) {
    assert.ok(nomeValido(slugDoTitulo(titulo)), `slug inválido para "${titulo}"`);
  }
});

test('nomeValido recusa o que escapa da pasta', () => {
  for (const bom of ['cidade-de-15-minutos', 'a', 'a1', 'z-9']) assert.ok(nomeValido(bom), `devia aceitar "${bom}"`);
  for (const ruim of [
    '',
    '..',
    '../x',
    'a/b',
    'a\\b',
    '.oculto',
    'Maiuscula',
    '-comeca-com-hifen',
    'com espaco',
    'x'.repeat(61),
    'a.b',
  ]) {
    assert.equal(nomeValido(ruim), false, `devia recusar "${ruim}"`);
  }
});

test('arquivoValido só aceita imagem, e o tipo sai da extensão', () => {
  assert.ok(arquivoValido('foto.webp'));
  assert.ok(arquivoValido('Foto.PNG'));
  assert.ok(arquivoValido('a-b_c.jpg'));
  assert.equal(tipoDaImagem('foto.webp'), 'image/webp');
  assert.equal(tipoDaImagem('Foto.PNG'), 'image/png');
  for (const ruim of ['', 'nota.txt', 'sem-extensao', '../x.png', 'a/b.png', '.oculto.png', 'x.png/../y']) {
    assert.equal(arquivoValido(ruim), false, `devia recusar "${ruim}"`);
  }
  // `tipoDaImagem` é só o mapa extensão → mime; quem barra caminho é o `arquivoValido`
  // (que a rota usa ANTES de pedir o tipo).
  for (const semTipo of ['', 'nota.txt', 'sem-extensao', 'x.png/../y']) {
    assert.equal(tipoDaImagem(semTipo), null, `não devia ter tipo para "${semTipo}"`);
  }
});

test('caminhos e URLs da API', () => {
  assert.equal(caminhoDoDeck('cidade'), `${PASTA}/cidade/${ARQUIVO}`);
  assert.equal(caminhoDaImagem('cidade', 'foto.webp'), `${PASTA}/cidade/imagens/foto.webp`);
  assert.equal(urlDosProjetos(), ROTA);
  assert.equal(urlDoProjeto('cidade'), `${ROTA}/cidade`);
  assert.equal(urlDasImagens('cidade'), `${ROTA}/cidade/imagens`);
  assert.equal(urlDaImagem('cidade', 'foto.webp'), `${ROTA}/cidade/imagens/foto.webp`);
  assert.equal(urlDoProjeto('a b'), `${ROTA}/a%20b`, 'o nome vai codificado na URL');
});

// --- Núcleo com disco ------------------------------------------------------

const raiz = await mkdtemp(join(tmpdir(), 'nuwell-projetos-'));
after(() => rm(raiz, { recursive: true, force: true }));

const nucleo = abrirPastaDeProjetos(raiz);

/** Um deck válido de UMA COLUNA, escrito pelo próprio codec. */
function textoDoDeck(titulo = 'Cidade de 15 minutos', quantosBlocos = 2) {
  const blocks = Array.from({ length: quantosBlocos }, (_, i) => blocoNovo(i === 0 ? 'titulo' : 'texto', `bloco-${i}`));
  return paraNDJSON({
    titulo,
    slides: [
      {
        id: 1,
        layout: 'coluna',
        square: false,
        category: 'CIDADES',
        number: '01',
        footer: 'rodapé',
        blocks,
        grid: { colunas: [1], linhas: blocks.map(() => 1), areas: blocks.map((b) => [b.id]), rolagem: true },
      },
    ],
  });
}

const existe = async (caminho) => {
  try {
    await stat(caminho);
    return true;
  } catch {
    return false;
  }
};

test('antes de existir a pasta, listar devolve vazio (e não quebra)', async () => {
  assert.deepEqual(await nucleo.listar(), []);
  assert.equal(await nucleo.ler('cidade'), null);
});

test('salvar cria a pasta, grava o arquivo e ler traz a revisão', async () => {
  const texto = textoDoDeck();
  const saida = await nucleo.salvar('cidade', texto, null);
  assert.equal(saida.status, 200, JSON.stringify(saida));
  assert.match(saida.revisao, /^[0-9a-f]{64}$/, 'a revisão é um sha256');
  assert.equal(await readFile(join(raiz, caminhoDoDeck('cidade')), 'utf8'), texto);
  const lido = await nucleo.ler('cidade');
  assert.equal(lido.revisao, saida.revisao);
  assert.equal(lido.texto, texto);
  // O arquivo na pasta é legível pelo codec: é ele que o F2/F5 vão reabrir.
  assert.equal(abrir(lido.texto).ok, true);
  // Nenhum `.tmp` sobra da gravação atômica.
  const arquivos = await readdir(join(raiz, PASTA, 'cidade'));
  assert.deepEqual(arquivos, [ARQUIVO], `sobrou lixo na pasta: ${arquivos.join(', ')}`);
});

test('dois salvamentos com a MESMA revisão de origem: o segundo dá 409 (aceite do plano)', async () => {
  const primeira = await nucleo.ler('cidade');
  const segunda = await nucleo.salvar('cidade', textoDoDeck('Cidade de 15 minutos', 3), primeira.revisao);
  assert.equal(segunda.status, 200, JSON.stringify(segunda));
  assert.notEqual(segunda.revisao, primeira.revisao);

  const terceira = await nucleo.salvar('cidade', textoDoDeck('Outro título'), primeira.revisao);
  assert.equal(terceira.status, 409, JSON.stringify(terceira));
  assert.match(terceira.erro, /mudou no disco/);
  assert.equal(terceira.revisao, segunda.revisao, 'o 409 devolve a revisão que está no disco');
  // E o arquivo NÃO foi tocado pela tentativa recusada.
  assert.equal((await nucleo.ler('cidade')).revisao, segunda.revisao);
});

test('revisão nula com arquivo existente, e revisão com arquivo ausente: 409 nos dois', async () => {
  const semDizer = await nucleo.salvar('cidade', textoDoDeck('X'), null);
  assert.equal(semDizer.status, 409);
  const inventada = await nucleo.salvar('novo-projeto', textoDoDeck('Y'), 'a'.repeat(64));
  assert.equal(inventada.status, 409);
  assert.equal(await existe(join(raiz, caminhoDoDeck('novo-projeto'))), false, 'nada foi criado');
});

test('nome inválido e deck inválido são recusados SEM tocar no disco', async () => {
  for (const nome of ['..', 'a/b', 'Maiusculo', '', 'a.b']) {
    const saida = await nucleo.salvar(nome, textoDoDeck(), null);
    assert.equal(saida.status, 400, `"${nome}" devia dar 400`);
  }
  assert.equal(await existe(join(raiz, PASTA, 'a')), false);

  const antes = (await nucleo.ler('cidade')).texto;
  const podre = await nucleo.salvar(
    'cidade',
    textoDoDeck().replace('"T":"titulo"', '"T":"inexistente"'),
    await nucleo.ler('cidade').then((p) => p.revisao),
  );
  assert.equal(podre.status, 400, JSON.stringify(podre));
  assert.match(podre.erro, /não abre/);
  assert.equal((await nucleo.ler('cidade')).texto, antes, 'o arquivo bom continua lá');
});

test('listar traz título e revisão, do mais novo para o mais antigo', async () => {
  await nucleo.salvar('outro', textoDoDeck('Outro deck'), null);
  const projetos = await nucleo.listar();
  const nomes = projetos.map((p) => p.nome);
  assert.deepEqual([...nomes].sort(), ['cidade', 'outro']);
  assert.equal(projetos[0].nome, 'outro', 'o último gravado vem primeiro');
  assert.equal(projetos.find((p) => p.nome === 'cidade').titulo, 'Cidade de 15 minutos');
  assert.match(projetos[0].revisao, /^[0-9a-f]{64}$/);
  assert.ok(!Number.isNaN(Date.parse(projetos[0].modificadoEm)));
});

test('ler com nome fora do formato devolve null (não escapa da pasta)', async () => {
  for (const nome of ['..', '../etc', 'a/b', '.ssh', 'Maiusculo']) {
    assert.equal(await nucleo.ler(nome), null, `"${nome}" não devia ser lido`);
  }
});

test('a rota de imagem serve só imagem, e só dentro da pasta do projeto', async () => {
  const pastaDeImagens = join(raiz, PASTA, 'cidade', 'imagens');
  await mkdir(pastaDeImagens, { recursive: true });
  await writeFile(join(pastaDeImagens, 'foto.webp'), 'PNG-FALSO');
  await writeFile(join(raiz, PASTA, 'cidade', 'segredo.txt'), 'não é imagem');

  const imagem = await nucleo.imagem('cidade', 'foto.webp');
  assert.equal(imagem.tipo, 'image/webp');
  assert.equal(imagem.bytes.toString('utf8'), 'PNG-FALSO');

  assert.equal(await nucleo.imagem('cidade', 'segredo.txt'), null, 'txt não é servido');
  assert.equal(await nucleo.imagem('cidade', '../segredo.txt'), null, 'não sobe um nível');
  assert.equal(await nucleo.imagem('cidade', 'nao-existe.png'), null);
  assert.equal(await nucleo.imagem('../etc', 'passwd.png'), null);
  assert.equal(await nucleo.imagem('cidade', 'foto.webp/../segredo.txt'), null);
});

test('renomear, excluir e configurar pasta de salvamento funcionam com segurança', async () => {
  const renomeado = await nucleo.renomear('outro', 'outro-renomeado');
  assert.equal(renomeado.status, 200);
  assert.equal(await nucleo.ler('outro'), null);
  assert.ok(await nucleo.ler('outro-renomeado'));

  const conflito = await nucleo.renomear('outro-renomeado', 'cidade');
  assert.equal(conflito.status, 409);

  const apagado = await nucleo.excluir('outro-renomeado');
  assert.equal(apagado.status, 200);
  assert.equal(await nucleo.ler('outro-renomeado'), null);
  assert.equal((await nucleo.excluir('outro-renomeado')).status, 404);
  assert.equal((await nucleo.excluir('../escape')).status, 400);

  const subPasta = join(raiz, 'minhas-aulas-custom');
  const cfg = await nucleo.definirPasta(subPasta);
  assert.equal(cfg.status, 200);
  assert.equal(cfg.customizada, true);
  assert.equal(nucleo.pasta, subPasta);
  await nucleo.salvar('aula-custom', textoDoDeck('Aula Custom'), null);
  assert.equal((await nucleo.listar()).length, 1);
  assert.equal((await nucleo.listar())[0].nome, 'aula-custom');

  const padrao = await nucleo.definirPasta(null);
  assert.equal(padrao.status, 200);
  assert.equal(padrao.customizada, false);
});

test('imagem baixada por endereço: o formato sai dos bytes e só http(s) é aceito', async () => {
  const { extensaoPelosBytes, baseDeImagemValida } = await import('../../src/lib/deck/projetos.ts');
  const { baixarImagem } = await import('../../vite/projetos.ts');
  const bytes = (texto) => new TextEncoder().encode(texto);
  assert.equal(
    extensaoPelosBytes(Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')),
    'gif',
  );
  assert.equal(extensaoPelosBytes(Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)), 'png');
  assert.equal(extensaoPelosBytes(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0)), 'jpg');
  assert.equal(extensaoPelosBytes(bytes('RIFF\0\0\0\0WEBPVP8 ')), 'webp');
  assert.equal(extensaoPelosBytes(bytes('\0\0\0 ftypavif\0\0\0\0')), 'avif');
  assert.equal(
    extensaoPelosBytes(bytes('<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"></svg>')),
    'svg',
  );
  assert.equal(extensaoPelosBytes(bytes('<html><body>página</body></html>')), null);
  assert.equal(extensaoPelosBytes(new Uint8Array(0)), null);
  assert.ok(baseDeImagemValida('fig-lx2k9a'));
  for (const ruim of ['', '../x', 'a/b', '.oculto', 'a.png'])
    assert.equal(baseDeImagemValida(ruim), false, `devia recusar "${ruim}"`);
  for (const ruim of ['file:///etc/passwd', 'data:image/png;base64,AAAA', 'ftp://exemplo/x.png', 'não é endereço']) {
    const saida = await baixarImagem(ruim);
    assert.equal(saida.ok, false, `devia recusar "${ruim}"`);
    assert.equal(saida.status, 400);
  }
});

test('TikZ colado: documento inteiro, ambiente ou só os comandos', async () => {
  const { prepararTikzColado, blocoNovo: novo } = await import('../../src/lib/deck/catalogo.ts');
  const ambiente = '\\begin{tikzpicture}\n\\draw (0,0) -- (1,1);\n\\end{tikzpicture}';
  assert.deepEqual(prepararTikzColado(ambiente), { tikz: ambiente, bibliotecas: [] });
  assert.deepEqual(prepararTikzColado('\\draw (0,0) -- (1,1);'), { tikz: ambiente, bibliotecas: [] });
  assert.deepEqual(
    prepararTikzColado(
      `\\documentclass{article}\r\n\\usetikzlibrary{calc,positioning}\n\\usetikzlibrary{calc}\n\\begin{document}\n${ambiente}\n\\end{document}`,
    ),
    { tikz: ambiente, bibliotecas: ['calc', 'positioning'] },
  );
  const circuito = '\\begin{circuitikz}\\draw (0,0) to[R] (2,0);\\end{circuitikz}';
  assert.equal(prepararTikzColado(circuito).tikz, circuito, 'outro ambiente segue como veio');
  assert.equal(prepararTikzColado('   \n '), null);
  assert.equal(prepararTikzColado('\\usetikzlibrary{calc}'), null);
  const bloco = novo('figura', 'figura', { tikz: ambiente, tikzBibliotecas: ['calc'] });
  assert.deepEqual(bloco.data, {
    tipo: 'imagem',
    imagem: '',
    alt: 'Diagrama TikZ',
    legenda: '',
    estiloLegenda: 'nenhuma',
    tikz: ambiente,
    tikzBibliotecas: ['calc'],
  });
});


test('vídeo do projeto é gravado em fluxo, servido por intervalo e limitado a 600 MB', async () => {
  const raiz = await mkdtemp(join(tmpdir(), 'nuwell-video-'));
  const nucleo = abrirPastaDeProjetos(raiz);
  const server = createServer((req, res) => {
    atender(req, res, () => res.writeHead(404).end(), nucleo).catch((erro) => res.destroy(erro));
  });
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const url = `http://127.0.0.1:${server.address().port}/api/projetos/aula/videos/aula.mp4`;
    const headers = { 'content-type': 'video/mp4' };
    const upload = await fetch(url, { method: 'PUT', headers, body: '0123456789' });
    assert.equal(upload.status, 200);
    await upload.json();

    const head = await fetch(url, { method: 'HEAD' });
    assert.equal(head.headers.get('content-type'), 'video/mp4');
    assert.equal(head.headers.get('accept-ranges'), 'bytes');
    assert.equal(head.headers.get('content-length'), '10');

    for (const [range, parte, conteudo] of [
      ['bytes=3-5', 'bytes 3-5/10', '345'],
      ['bytes=6-', 'bytes 6-9/10', '6789'],
      ['bytes=-2', 'bytes 8-9/10', '89'],
    ]) {
      const resposta = await fetch(url, { headers: { range } });
      assert.equal(resposta.status, 206);
      assert.equal(resposta.headers.get('content-range'), parte);
      assert.equal(await resposta.text(), conteudo);
    }
    const invalido = await fetch(url, { headers: { range: 'bytes=10-' } });
    assert.equal(invalido.status, 416);
    assert.equal(invalido.headers.get('content-range'), 'bytes */10');

    // A rejeição por Content-Length acontece antes de enviar o binário.
    const excesso = await new Promise((resolve, reject) => {
      const envio = request(url, {
        method: 'PUT',
        headers: { ...headers, 'content-length': LIMITE_VIDEO_PROJETO + 1, connection: 'close' },
      }, (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
        res.on('error', reject);
      });
      envio.on('error', reject);
      envio.end();
    });
    assert.equal(excesso, 413);
    assert.equal(await (await fetch(url)).text(), '0123456789');
  } finally {
    server.close();
    server.closeAllConnections();
    await rm(raiz, { recursive: true, force: true });
  }
});
