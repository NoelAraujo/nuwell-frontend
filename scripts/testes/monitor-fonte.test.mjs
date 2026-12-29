// MEMÓRIA: não remover este import. Use npm test -- scripts/monitor-fonte.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
// Testes de integração do monitor de fonte ao vivo (`vite/monitorFonte.ts`) e importação Markdown (`vite/importacao.ts`)
// contra uma pasta temporária real, com debounce curto (`debounceMs: 30`).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zipSync } from 'fflate';
import { abrir } from '../../src/lib/deck/ndjson.ts';
import { ARQUIVO_VINCULO_FONTE } from '../../src/lib/importacao/vinculoFonte.ts';
import { abrirPastaDeProjetos } from '../../vite/projetos.ts';
import { criarMonitorFonte } from '../../vite/monitorFonte.ts';
import { criarImportador } from '../../vite/importacao.ts';

function criarFilaExclusiva() {
  const filas = new Map();
  return async function exclusive(nome, fn) {
    const anterior = filas.get(nome) ?? Promise.resolve();
    const proximo = anterior.catch(() => {}).then(fn);
    filas.set(nome, proximo);
    try {
      return await proximo;
    } finally {
      if (filas.get(nome) === proximo) filas.delete(nome);
    }
  };
}

async function esperarCondicao(condicao, prazoMs = 2500) {
  const inicio = Date.now();
  while (Date.now() - inicio < prazoMs) {
    if (condicao()) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  assert.fail(`Condição não satisfeita em ${prazoMs} ms.`);
}

async function existe(caminho) {
  try {
    await access(caminho);
    return true;
  } catch {
    return false;
  }
}

async function prepararAmbiente(t) {
  const raiz = await mkdtemp(join(tmpdir(), 'nuwell-monitor-fonte-'));
  const nucleo = abrirPastaDeProjetos(raiz);
  const atualizacoes = [];
  const eventos = [];

  const monitor = criarMonitorFonte({
    nucleo,
    exclusive: criarFilaExclusiva(),
    debounceMs: 30,
    async aoAtualizarDeck(nome) {
      atualizacoes.push(nome);
    },
    aoEmitirEvento(nome, evento) {
      eventos.push({ nome, ...evento });
    },
  });

  t.after(async () => {
    monitor.fechar();
    await rm(raiz, { recursive: true, force: true });
  });

  return { raiz, nucleo, monitor, atualizacoes, eventos };
}

test('ativar em projeto LaTeX compila deck.ndjson e edição externa dispara recompilação + source:focus; Markdown é recusado', async (t) => {
  const { nucleo, monitor, atualizacoes, eventos } = await prepararAmbiente(t);

  // 1. Markdown não ativa modo ao vivo
  const nomeMd = 'aula-md-bloqueado';
  await mkdir(join(nucleo.caminhoDoProjeto(nomeMd), 'origem'), { recursive: true });
  await writeFile(join(nucleo.caminhoDoProjeto(nomeMd), 'origem', 'aula.md'), '# Slide 1\n\nTexto.\n', 'utf8');
  await assert.rejects(() => monitor.ativar(nomeMd), /exclusivo para LaTeX/i);

  // 2. LaTeX ativa normalmente
  const nome = 'aula-tex-live';
  const dirOrigem = join(nucleo.caminhoDoProjeto(nome), 'origem');
  await mkdir(dirOrigem, { recursive: true });

  const arquivoTex = join(dirOrigem, 'main.tex');
  await writeFile(
    arquivoTex,
    [
      '\\documentclass{beamer}',
      '\\title{Aula Inicial}',
      '\\begin{document}',
      '\\begin{frame}{Slide 1}',
      'Primeiro parágrafo do slide 1.',
      '\\end{frame}',
      '\\begin{frame}{Segundo Slide}',
      'Conteúdo original do slide 2.',
      '\\end{frame}',
      '\\end{document}',
    ].join('\n'),
    'utf8',
  );

  const estado = await monitor.ativar(nome);
  assert.equal(estado.modo, 'ao-vivo');
  assert.equal(estado.estado, 'ao-vivo');
  assert.equal(estado.formato, 'latex');
  assert.equal(estado.principal, 'main.tex');
  assert.equal(await monitor.estaEmModoAoVivo(nome), true);
  assert.equal(atualizacoes.length, 1);

  const deckInicialTexto = await readFile(nucleo.caminhoDoDeck(nome), 'utf8');
  const deckInicial = abrir(deckInicialTexto);
  assert.equal(deckInicial.ok, true);
  assert.equal(deckInicial.deck.slides.length, 2);

  await writeFile(
    arquivoTex,
    [
      '\\documentclass{beamer}',
      '\\title{Aula Inicial}',
      '\\begin{document}',
      '\\begin{frame}{Slide 1}',
      'Primeiro parágrafo do slide 1.',
      '\\end{frame}',
      '\\begin{frame}{Segundo Slide}',
      'Conteúdo atualizado no disco.',
      '\\end{frame}',
      '\\end{document}',
    ].join('\n'),
    'utf8',
  );

  await esperarCondicao(() => atualizacoes.length >= 2);
  await esperarCondicao(() => eventos.some((e) => e.type === 'source:focus'));

  const deckAtualizadoTexto = await readFile(nucleo.caminhoDoDeck(nome), 'utf8');
  assert.match(deckAtualizadoTexto, /Conteúdo atualizado no disco/);
  const foco = eventos.findLast((e) => e.type === 'source:focus');
  assert.ok(foco, 'deveria emitir source:focus');
  assert.equal(foco.nome, nome);
  assert.equal(foco.slideIndex, 1);
});

test('erro de sintaxe em .tex (frame sem fechamento) preserva o último deck.ndjson válido e emite diagnóstico de erro', async (t) => {
  const { nucleo, monitor, eventos } = await prepararAmbiente(t);
  const nome = 'aula-tex';
  const dirOrigem = join(nucleo.caminhoDoProjeto(nome), 'origem');
  await mkdir(dirOrigem, { recursive: true });

  const arquivoTex = join(dirOrigem, 'main.tex');
  await writeFile(
    arquivoTex,
    [
      '\\documentclass{beamer}',
      '\\title{Física I}',
      '\\begin{document}',
      '\\begin{frame}{Introdução}',
      'Texto válido inicial.',
      '\\end{frame}',
      '\\end{document}',
    ].join('\n'),
    'utf8',
  );

  const estadoInicial = await monitor.ativar(nome);
  assert.equal(estadoInicial.estado, 'ao-vivo');
  assert.equal(estadoInicial.formato, 'latex');

  const deckValidoAnterior = await readFile(nucleo.caminhoDoDeck(nome), 'utf8');
  assert.equal(abrir(deckValidoAnterior).ok, true);

  eventos.length = 0;

  await writeFile(
    arquivoTex,
    [
      '\\documentclass{beamer}',
      '\\title{Física I}',
      '\\begin{document}',
      '\\begin{frame}{Introdução quebrada}',
      'Faltou fechar o frame.',
      '\\end{document}',
    ].join('\n'),
    'utf8',
  );

  await esperarCondicao(() =>
    eventos.some(
      (e) =>
        e.type === 'source:diagnostics' &&
        Array.isArray(e.diagnosticos) &&
        e.diagnosticos.some((d) => d.nivel === 'erro'),
    ),
  );

  const deckDepoisDoErro = await readFile(nucleo.caminhoDoDeck(nome), 'utf8');
  assert.equal(deckDepoisDoErro, deckValidoAnterior, 'deck.ndjson válido deve ser preservado após erro de sintaxe');

  const statusErro = eventos.findLast((e) => e.type === 'source:status');
  assert.ok(statusErro);
  assert.equal(statusErro.estado, 'erro');
});

test('salvarArquivoOrigem valida revisão SHA-256 (409 em conflito) e recusa path traversal e arquivos .aux', async (t) => {
  const { nucleo, monitor } = await prepararAmbiente(t);
  const nome = 'aula-seguranca';
  const dirOrigem = join(nucleo.caminhoDoProjeto(nome), 'origem');
  await mkdir(dirOrigem, { recursive: true });

  const texBase = (txt) =>
    `\\documentclass{beamer}\n\\begin{document}\n\\begin{frame}{S1}\n${txt}\n\\end{frame}\n\\end{document}\n`;
  await writeFile(join(dirOrigem, 'main.tex'), texBase('Texto A.'), 'utf8');
  await monitor.ativar(nome);

  const lido = await monitor.lerArquivoOrigem(nome, 'main.tex');
  assert.ok(lido);
  assert.match(lido.revisao, /^[0-9a-f]{64}$/);

  const ok = await monitor.salvarArquivoOrigem(nome, 'main.tex', texBase('Texto B.'), lido.revisao);
  assert.equal(ok.status, 200);
  assert.notEqual(ok.revisao, lido.revisao);

  const conflito = await monitor.salvarArquivoOrigem(nome, 'main.tex', texBase('Texto C.'), lido.revisao);
  assert.equal(conflito.status, 409);
  assert.equal(conflito.revisao, ok.revisao);

  const traversal = await monitor.salvarArquivoOrigem(nome, '../segredo.txt', 'nao pode gravar');
  assert.equal(traversal.status, 400);

  const aux = await monitor.salvarArquivoOrigem(nome, 'main.aux', 'artefato temporario');
  assert.equal(aux.status, 400);

  assert.equal(await monitor.lerArquivoOrigem(nome, '../segredo.txt'), null);
  assert.equal(await monitor.lerArquivoOrigem(nome, 'main.aux'), null);
});

test('converter encerra o watcher, grava modo convertido e desativa estaEmModoAoVivo', async (t) => {
  const { nucleo, monitor, atualizacoes, eventos } = await prepararAmbiente(t);
  const nome = 'aula-converter';
  const dirOrigem = join(nucleo.caminhoDoProjeto(nome), 'origem');
  await mkdir(dirOrigem, { recursive: true });

  const arquivoTex = join(dirOrigem, 'main.tex');
  await writeFile(
    arquivoTex,
    '\\documentclass{beamer}\n\\begin{document}\n\\begin{frame}{T}\nCorpo inicial.\n\\end{frame}\n\\end{document}\n',
    'utf8',
  );
  await monitor.ativar(nome);
  assert.equal(await monitor.estaEmModoAoVivo(nome), true);

  const atualizacoesAntes = atualizacoes.length;
  const convertido = await monitor.converter(nome);
  assert.equal(convertido.modo, 'convertido');
  assert.equal(convertido.estado, 'convertido');
  assert.equal(await monitor.estaEmModoAoVivo(nome), false);

  const vinculoDisco = JSON.parse(await readFile(join(nucleo.caminhoDoProjeto(nome), ARQUIVO_VINCULO_FONTE), 'utf8'));
  assert.equal(vinculoDisco.modo, 'convertido');

  const eventoStatus = eventos.findLast((e) => e.type === 'source:status');
  assert.ok(eventoStatus);
  assert.equal(eventoStatus.estado, 'convertido');

  await writeFile(
    arquivoTex,
    '\\documentclass{beamer}\n\\begin{document}\n\\begin{frame}{T}\nCorpo alterado após conversão.\n\\end{frame}\n\\end{document}\n',
    'utf8',
  );
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.equal(atualizacoes.length, atualizacoesAntes);
});

test('migração silenciosa: projeto antigo com vinculo-fonte.json de Markdown ao vivo vira convertido automaticamente', async (t) => {
  const { nucleo, monitor } = await prepararAmbiente(t);
  const nome = 'legado-md';
  const dirProjeto = nucleo.caminhoDoProjeto(nome);
  await mkdir(dirProjeto, { recursive: true });
  await writeFile(
    join(dirProjeto, ARQUIVO_VINCULO_FONTE),
    JSON.stringify({
      versao: 1,
      modo: 'ao-vivo',
      pausado: false,
      formato: 'markdown',
      principal: 'slides.md',
      seguirSlideEditado: true,
      ultimaRevisaoFonte: '',
      ultimaAtualizacaoEm: '',
      dependencias: [],
    }),
    'utf8',
  );

  const estado = await monitor.obterEstado(nome);
  assert.equal(estado.modo, 'convertido');
  assert.equal(estado.estado, 'convertido');
  assert.equal(await monitor.estaEmModoAoVivo(nome), false);

  const disco = JSON.parse(await readFile(join(dirProjeto, ARQUIVO_VINCULO_FONTE), 'utf8'));
  assert.equal(disco.modo, 'convertido');
});

test('importar .md e .zip de Markdown grava deck.ndjson + imagens/ sem criar origem/ nem vinculo-fonte.json', async (t) => {
  const { raiz, nucleo } = await prepararAmbiente(t);
  const importador = criarImportador(raiz, () => nucleo.pasta);

  // PNG 1x1 mínimo
  const pngBytes = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  );
  const mdConteudo = '# Aula MD\n\nTexto inicial.\n\n![Foto](foto.png)\n';
  const zipBytes = zipSync({
    'aula.md': Buffer.from(mdConteudo, 'utf8'),
    'foto.png': pngBytes,
  });

  const previa = await importador.preparar({
    arquivos: [{ nome: 'pacote.zip', base64: Buffer.from(zipBytes).toString('base64') }],
  });
  const gravado = await importador.gravar(previa.token, { preservarOrigem: true });
  const dirProjeto = nucleo.caminhoDoProjeto(gravado.nome);

  assert.equal(await existe(join(dirProjeto, 'deck.ndjson')), true);
  assert.equal(await existe(join(dirProjeto, 'imagens')), true);
  assert.equal(await existe(join(dirProjeto, 'origem')), false, 'Markdown não deve criar pasta origem/');
  assert.equal(
    await existe(join(dirProjeto, ARQUIVO_VINCULO_FONTE)),
    false,
    'Markdown não deve criar vinculo-fonte.json',
  );
});
