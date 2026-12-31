// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// Avaliação real: Granite no Ollama + opção de conferência SymPy ativada no editor.
import '../exigir-limite-memoria.mjs';
import { spawn } from 'node:child_process';
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer as createNetServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { abrir } from '../../src/lib/deck/ndjson.ts';

const RAIZ = fileURLToPath(new URL('../../', import.meta.url));

function argumento(nome, padrao) {
  const indice = process.argv.indexOf(nome);
  return indice >= 0 && process.argv[indice + 1] ? process.argv[indice + 1] : padrao;
}

const PEDIDO = argumento(
  '--pedido',
  'Crie 3 slides para o ensino médio sobre integrais de polinômios, com um exemplo resolvido usando ' +
    'equações passo a passo e um problema extra com a resposta.',
);
const MODELO = argumento('--modelo', 'granite4.1:3b');
const TITULO = argumento('--titulo', 'Integrais de polinômios');
const HARNESS_EXTERNO = process.env.NUWELL_HARNESS_URL || '';

function portaLivre() {
  return new Promise((resolve, reject) => {
    const sonda = createNetServer();
    sonda.once('error', reject);
    sonda.listen(0, '127.0.0.1', () => {
      const endereco = sonda.address();
      const porta = typeof endereco === 'object' && endereco ? endereco.port : 0;
      sonda.close(() => resolve(porta));
    });
  });
}
const SAIDA = argumento('--saida', fileURLToPath(new URL('../../../avaliacoes-granite-sympy/', import.meta.url)));

function marca() {
  const agora = new Date();
  const dois = (numero) => String(numero).padStart(2, '0');
  return (
    agora.getFullYear() +
    dois(agora.getMonth() + 1) +
    dois(agora.getDate()) +
    '-' +
    dois(agora.getHours()) +
    dois(agora.getMinutes()) +
    dois(agora.getSeconds())
  );
}

const SLUG = 'granite-sympy-' + marca() + '-' + process.pid;
const PASTA = join(SAIDA, 'projetos', SLUG);
const LOG = join(SAIDA, 'progresso-' + SLUG + '.log');

const INICIAL =
  [
    { f: 'nuwell/deck/1', v: 3, t: TITULO },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'Capa' },
      g: { colunas: [1], linhas: [1], areas: [['titulo']], rolagem: true },
    },
    { i: 'titulo', T: 'titulo', d: { titulo: TITULO, subtitulo: 'Ensino médio' } },
  ]
    .map((linha) => JSON.stringify(linha))
    .join('\n') + '\n';

async function abrirAssistente(pagina) {
  if ((await pagina.locator('.assistente-janela').count()) === 0) {
    await pagina.getByRole('button', { name: /Assistente de IA/ }).first().click();
    await pagina.locator('.assistente-janela').waitFor({ timeout: 30000 });
  }
}

async function anotar(texto) {
  try {
    await appendFile(LOG, texto + '\n');
  } catch {
    /* o log não pode derrubar a avaliação */
  }
  process.stdout.write(texto + '\n');
}

async function main() {
  await mkdir(PASTA, { recursive: true });
  const lido = abrir(INICIAL);
  if (!lido.ok) throw new Error('deck inicial inválido: ' + lido.erro);

  const temp = await mkdtemp(join(tmpdir(), 'nuwell-granite-sympy-'));
  const ambienteAnterior = {
    projetos: process.env.NUWELL_PROJECT_ROOT,
    harness: process.env.NUWELL_HARNESS,
  };
  process.env.NUWELL_PROJECT_ROOT = temp;
  await mkdir(join(temp, 'projetos', SLUG), { recursive: true });
  await writeFile(join(temp, 'projetos', SLUG, 'deck.ndjson'), INICIAL);

  let harnessUrl = HARNESS_EXTERNO;
  let harnessProcess;
  let servidorVite;
  let navegador;
  let relatorio = {
    slug: SLUG,
    pedido: PEDIDO,
    modelo: MODELO,
    harness: HARNESS_EXTERNO,
    inicio: new Date().toISOString(),
    opcaoConferirContas: null,
    modeloUsado: null,
    erro: null,
  };
  try {
    if (!harnessUrl) {
      const portaHarness = await portaLivre();
      harnessUrl = 'http://127.0.0.1:' + portaHarness;
      const raizHarness = join(temp, 'harness-raiz');
      await mkdir(raizHarness, { recursive: true });
      harnessProcess = spawn(
        'python3',
        ['-B', '-m', 'harness.servidor', '--porta', String(portaHarness), '--raiz', raizHarness],
        {
          cwd: join(RAIZ, 'harness'),
          env: {
            ...process.env,
            OLLAMA_URL: process.env.OLLAMA_URL || 'http://127.0.0.1:11434',
            NUWELL_CONFIG: process.env.NUWELL_CONFIG || '/dev/null',
            PYTHONDONTWRITEBYTECODE: '1',
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        },
      );
      const guardar = (pedaco) => {
        appendFile(join(PASTA, 'harness.log'), pedaco.toString()).catch(() => {});
      };
      harnessProcess.stdout.on('data', guardar);
      harnessProcess.stderr.on('data', guardar);
      const fimHarness = Date.now() + 30000;
      let pronto = false;
      while (Date.now() < fimHarness) {
        try {
          const resposta = await fetch(harnessUrl + '/api/estado');
          if (resposta.ok) {
            pronto = true;
            break;
          }
        } catch {
          /* o servidor ainda está subindo */
        }
        if (harnessProcess.exitCode !== null) break;
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      if (!pronto) {
        const log = await readFile(join(PASTA, 'harness.log'), 'utf8').catch(() => '');
        throw new Error('o harness local não subiu: ' + log.slice(-1200));
      }
      await anotar('Harness local iniciado em ' + harnessUrl + ' com o código atual.');
    } else {
      await anotar('Usando harness externo em ' + harnessUrl + '.');
    }
    process.env.NUWELL_HARNESS = harnessUrl;
    relatorio.harness = harnessUrl;
    await anotar('Projeto ' + SLUG + ' | modelo ' + MODELO + ' | harness ' + harnessUrl);
    servidorVite = await createServer({
      logLevel: 'error',
      cacheDir: join(temp, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1', strictPort: false },
    });
    await servidorVite.listen();
    const endereco = servidorVite.httpServer.address();
    if (!endereco || typeof endereco === 'string') throw new Error('o Vite não informou a porta');
    const base = 'http://127.0.0.1:' + endereco.port;

    navegador = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
    const contexto = await navegador.newContext({ viewport: { width: 1280, height: 900 } });
    await contexto.addInitScript(
      ({ modelo }) => {
        localStorage.setItem(
          'nuwell:assistente:ajustes',
          JSON.stringify({
            modelo,
            pensar: true,
            temperatura: '0.5',
            contexto: '8192',
            voltas: '',
            aplicarAutomatico: true,
          }),
        );
        localStorage.setItem(
          'nuwell:assistente:opcoes',
          JSON.stringify({ slides: '3', conferirContas: true }),
        );
      },
      { modelo: MODELO },
    );
    const pagina = await contexto.newPage();
    const errosDaPagina = [];
    pagina.on('pageerror', (erro) => errosDaPagina.push(erro?.stack || String(erro)));

    await pagina.goto(base + '/?projeto=' + encodeURIComponent(SLUG), { waitUntil: 'domcontentloaded' });
    await pagina.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      window.__editor = editor;
      const { assistente } = await import('/src/lib/harness/assistente.svelte.ts');
      window.__assistente = assistente;
    });
    await pagina.waitForFunction(() => window.__editor?.slides?.length > 0, null, { timeout: 30000 });
    await abrirAssistente(pagina);
    await pagina.waitForFunction(
      (modelo) => window.__assistente?.conexao === 'pronto' && window.__assistente?.modelo?.nome === modelo,
      MODELO,
      { timeout: 60000 },
    );
    const opcao = await pagina.evaluate(() => window.__assistente.opcoes.conferirContas);
    if (opcao !== true) throw new Error('a opção Conferir contas com SymPy não ficou ligada');
    relatorio.opcaoConferirContas = opcao;
    relatorio.modeloUsado = MODELO;
    await anotar('Conectado ao harness real com ' + MODELO + '; SymPy ligado.');

    const campo = pagina.locator('#assistente-pedido');
    await campo.waitFor();
    await campo.fill(PEDIDO);
    await pagina.getByRole('button', { name: 'Enviar' }).click();
    await anotar('Pedido enviado. Aguardando o Granite...');

    const inicio = Date.now();
    let ultimoResumo = '';
    let fimExecucao = null;
    while (Date.now() - inicio < 20 * 60 * 1000) {
      const estado = await pagina.evaluate(() => {
        const a = window.__assistente;
        const turno = a?.turnos?.at(-1);
        const e = turno?.execucao;
        return {
          rodando: a?.rodando ?? false,
          fim: e?.fim ?? null,
          mensagem: e?.mensagem ?? '',
          etapa: e?.etapa ?? null,
          tokens: e?.tokens ?? 0,
          atividade: e?.atividade ?? null,
          passos: e?.passos?.map((passo) => ({
            tipo: passo.tipo,
            nome: passo.nome ?? null,
            ok: passo.ok ?? null,
            texto:
              passo.tipo === 'ferramenta'
                ? String(passo.args ?? '').slice(0, 180)
                : passo.tipo === 'resultado'
                  ? String(passo.retorno ?? '').slice(0, 180)
                  : String(passo.texto ?? '').slice(0, 180),
          })) ?? [],
          conferencia: turno?.conferencia
            ? { fase: turno.conferencia.fase, itens: turno.conferencia.itens.length }
            : null,
        };
      });
      const ferramentas = estado.passos
        .filter((passo) => passo.tipo === 'ferramenta')
        .map((passo) => passo.nome)
        .slice(-4)
        .join(', ');
      const resumo =
        'rodando=' +
        estado.rodando +
        ' fim=' +
        estado.fim +
        ' etapa=' +
        estado.etapa +
        ' tokens=' +
        estado.tokens +
        ' passos=' +
        estado.passos.length +
        ' ferramentas=' +
        ferramentas +
        ' conferencia=' +
        (estado.conferencia ? estado.conferencia.fase + ':' + estado.conferencia.itens : 'null');
      if (resumo !== ultimoResumo) {
        ultimoResumo = resumo;
        await anotar('[' + Math.round((Date.now() - inicio) / 1000) + 's] ' + resumo);
      }
      if (estado.fim) {
        fimExecucao = estado;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
    if (!fimExecucao) throw new Error('tempo esgotado aguardando o Granite terminar');
    await anotar('Execução terminou: ' + fimExecucao.fim + ' — ' + fimExecucao.mensagem);

    const inicioConferencia = Date.now();
    let conferencia = null;
    while (Date.now() - inicioConferencia < 180000) {
      conferencia = await pagina.evaluate(() => {
        const turno = window.__assistente?.turnos?.at(-1);
        if (!turno?.conferencia) return null;
        return {
          fase: turno.conferencia.fase,
          problema: turno.conferencia.problema ?? null,
          truncada: turno.conferencia.truncada ?? false,
          itens: turno.conferencia.itens.map((item) => ({
            slide: item.slide,
            slideId: item.slideId,
            bloco: item.bloco,
            original: item.original,
            estado: item.estado,
            motivo: item.motivo ?? null,
          })),
        };
      });
      if (conferencia && conferencia.fase !== 'conferindo') break;
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    if (!conferencia) throw new Error('a conferência SymPy não iniciou');
    if (conferencia.fase === 'conferindo') throw new Error('a conferência SymPy não terminou a tempo');
    await anotar(
      'Conferência: ' +
        conferencia.fase +
        ' | itens ' +
        conferencia.itens.length +
        (conferencia.problema ? ' | problema ' + conferencia.problema : ''),
    );
    for (const item of conferencia.itens) {
      await anotar('  Slide ' + item.slide + ', bloco ' + item.bloco + ': ' + item.estado + ' — ' + item.original);
    }

    const final = await pagina.evaluate(async () => {
      const a = window.__assistente;
      const { paraNDJSON } = await import('/src/lib/deck/ndjson.ts');
      const editor = window.__editor;
      return {
        turnos: a.turnos.map((turno) => ({
          id: turno.id,
          pergunta: turno.pergunta,
          fala: turno.fala,
          mudou: turno.mudou,
          fim: turno.execucao?.fim ?? null,
          mensagem: turno.execucao?.mensagem ?? '',
          modelo: turno.execucao?.modelo ?? '',
          etapa: turno.execucao?.etapa ?? null,
          tokens: turno.execucao?.tokens ?? 0,
          slides: turno.execucao?.slides ?? [],
          propostas: turno.execucao?.propostas ?? [],
          passos: turno.execucao?.passos ?? [],
          conferencia: turno.conferencia
            ? {
                fase: turno.conferencia.fase,
                problema: turno.conferencia.problema ?? null,
                truncada: turno.conferencia.truncada ?? false,
                itens: turno.conferencia.itens.map((item) => ({
                  slide: item.slide,
                  slideId: item.slideId,
                  bloco: item.bloco,
                  original: item.original,
                  estado: item.estado,
                  motivo: item.motivo ?? null,
                })),
              }
            : null,
        })),
        editorNdjson: paraNDJSON(editor.documentoAtual()),
        modelo: a.modelo?.nome ?? null,
        opcao: a.opcoes.conferirContas,
        ajustes: a.ajustes,
      };
    });

    let harnessNdjson = null;
    let harnessErro = null;
    try {
      const resposta = await fetch(harnessUrl + '/api/aula?sessao=' + encodeURIComponent(SLUG));
      if (resposta.ok) {
        const dados = await resposta.json();
        harnessNdjson = typeof dados.ndjson === 'string' ? dados.ndjson : null;
      } else {
        harnessErro = 'HTTP ' + resposta.status;
      }
    } catch (erro) {
      harnessErro = String(erro);
    }

    await writeFile(join(PASTA, 'deck.ndjson'), harnessNdjson || final.editorNdjson);
    await writeFile(join(PASTA, 'editor.ndjson'), final.editorNdjson);
    if (harnessNdjson && harnessNdjson !== final.editorNdjson) {
      await writeFile(join(PASTA, 'harness.ndjson'), harnessNdjson);
    }
    await writeFile(join(PASTA, 'execucao.json'), JSON.stringify(final.turnos, null, 2));
    relatorio = {
      ...relatorio,
      fim: new Date().toISOString(),
      duracaoMs: Date.now() - inicio,
      opcaoConferirContas: final.opcao,
      modeloUsado: final.modelo,
      ajustes: final.ajustes,
      conferencia,
      deckFinalDe: harnessNdjson ? 'harness' : 'editor',
      harnessErro,
      errosDaPagina,
      caminhos: {
        projeto: PASTA,
        deck: join(PASTA, 'deck.ndjson'),
        editor: join(PASTA, 'editor.ndjson'),
        execucao: join(PASTA, 'execucao.json'),
        log: LOG,
      },
    };
    await writeFile(join(PASTA, 'relatorio.json'), JSON.stringify(relatorio, null, 2));
    await pagina.screenshot({ path: join(PASTA, 'tela.png'), fullPage: true }).catch(() => {});
    await pagina.locator('.assistente-janela').screenshot({ path: join(PASTA, 'assistente.png') }).catch(() => {});
    await anotar('Saída: ' + PASTA);
    await anotar('Deck final: ' + join(PASTA, 'deck.ndjson'));
  } catch (erro) {
    relatorio.erro = erro?.stack || String(erro);
    relatorio.fim = new Date().toISOString();
    await anotar('ERRO: ' + (erro?.stack || String(erro)));
    try {
      await writeFile(join(PASTA, 'relatorio.json'), JSON.stringify(relatorio, null, 2));
    } catch {
      /* ignora */
    }
    throw erro;
  } finally {
    await navegador?.close().catch(() => {});
    await servidorVite?.close().catch(() => {});
    if (harnessProcess && harnessProcess.exitCode === null) {
      harnessProcess.kill('SIGTERM');
      await new Promise((resolve) => {
        const limite = setTimeout(() => {
          harnessProcess.kill('SIGKILL');
          resolve();
        }, 5000);
        harnessProcess.once('exit', () => {
          clearTimeout(limite);
          resolve();
        });
      });
    }
    if (ambienteAnterior.projetos === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = ambienteAnterior.projetos;
    if (ambienteAnterior.harness === undefined) delete process.env.NUWELL_HARNESS;
    else process.env.NUWELL_HARNESS = ambienteAnterior.harness;
    await rm(temp, { recursive: true, force: true });
  }
}

await main();
