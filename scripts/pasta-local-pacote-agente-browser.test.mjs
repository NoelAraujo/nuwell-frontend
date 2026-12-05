// MEMÓRIA: não remover este import. Execute via npm test -- scripts/pasta-local-pacote-agente-browser.test.mjs.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

test(
  'pasta do computador recebe deck.ndjson e o pacote do agente, sem sobrescrever o que já existe',
  {
    timeout: 90000,
  },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'nuwell-pasta-pacote-'));
    const anterior = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    let server, browser;
    try {
      server = await createServer({
        logLevel: 'error',
        cacheDir: join(root, '.vite'),
        server: { hmr: false, port: 0, host: '127.0.0.1' },
      });
      await server.listen();
      browser = await chromium.launch({ channel: 'chrome', headless: true });
      const page = await browser.newPage();
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/projetos`, { waitUntil: 'networkidle' });
      const resultado = await page.evaluate(async () => {
        const { pastaLocal } = await import('/src/lib/projetos/pastaLocal.svelte.ts');
        // Pasta falsa em memória, com a mesma forma da File System Access API.
        let estadoPermissao = 'granted';
        const dir = (arquivos = new Map(), subs = new Map()) => ({
          arquivos,
          subs,
          name: 'raiz',
          async queryPermission() {
            return estadoPermissao;
          },
          async requestPermission() {
            return estadoPermissao;
          },
          async getFileHandle(nome, op) {
            if (!arquivos.has(nome)) {
              if (!op?.create) throw new DOMException('não existe', 'NotFoundError');
              arquivos.set(nome, '');
            }
            return {
              async getFile() {
                const valor = arquivos.get(nome);
                return {
                  async text() {
                    return typeof valor === 'string' ? valor : await valor.text();
                  },
                };
              },
              async createWritable() {
                return {
                  async write(d) {
                    arquivos.set(nome, d);
                  },
                  async close() {},
                };
              },
            };
          },
          async getDirectoryHandle(nome, op) {
            if (!subs.has(nome)) {
              if (!op?.create) throw new DOMException('não existe', 'NotFoundError');
              subs.set(nome, dir());
            }
            return subs.get(nome);
          },
        });
        const raiz = dir();
        const existente = dir(new Map([['AGENTS.md', 'EDITADO PELO USUARIO']]));
        raiz.subs.set('demo', existente);
        pastaLocal.handle = raiz;
        pastaLocal.permissaoConcedida = true;
        await pastaLocal.espelharDeck('demo', '{"f":"nuwell/deck/1"}\n');
        await pastaLocal.espelharDeck('novo', '{"f":"nuwell/deck/1"}\n');
        // Imagem local (`data:`) vira arquivo em imagens/ e o deck do disco guarda só a referência.
        const base64 = btoa(String.fromCharCode(...new Uint8Array(3000).map((_, i) => (i * 7) % 251)));
        const dataUrl = `data:image/png;base64,${base64}`;
        await pastaLocal.espelharDeck('comfoto', `{"i":"f","T":"figura","d":{"imagem":"${dataUrl}"}}\n`);
        const comfoto = raiz.subs.get('comfoto');
        const deckInicial = await pastaLocal.lerDeck('demo');
        raiz.subs.get('demo').arquivos.set('deck.ndjson', '{"f":"externo"}\n');
        const gravacaoConcorrente = await pastaLocal.espelharDeck(
          'demo',
          '{"f":"versao-do-editor"}\n',
          undefined,
          deckInicial.revisao,
        );

        const { modoArmazenamento } = await import('/src/lib/projetos/modoArmazenamento.svelte.ts');
        const { salvarProjeto, lerProjeto } = await import('/src/lib/projetos/api.ts');
        const { autossave } = await import('/src/lib/projetos/autossave.svelte.ts');
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        modoArmazenamento.definirModo('navegador');
        const linhas = [
          { f: 'nuwell/deck/1', v: 3, t: 'Antes' },
          {
            i: 's0000001',
            T: 'slide',
            d: { categoria: 'T', rodape: '', cantosRetos: false },
            g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['eq']], rolagem: true },
          },
          { i: 'eq', T: 'equacao', d: { latex: 'x', legenda: 'eq' } },
        ];
        const textoInicial = `${linhas.map((linha) => JSON.stringify(linha)).join('\n')}\n`;
        const salvoInicial = await salvarProjeto('sync-probe', textoInicial, null);
        if (!salvoInicial.ok) throw new Error(salvoInicial.erro);
        const espelhoInicial = await pastaLocal.espelharDeck('sync-probe', textoInicial, salvoInicial.revisao);
        if (!espelhoInicial.ok) throw new Error(espelhoInicial.erro);
        autossave.iniciar();
        await autossave.primeiraLeitura;
        const abriu = await autossave.abrirProjetoExistente('sync-probe');
        if (!abriu) throw new Error('O projeto de teste não abriu.');
        const textoExterno = `${linhas.map((linha, indice) => JSON.stringify(indice === 0 ? { ...linha, t: 'Depois' } : linha)).join('\n')}\n`;
        raiz.subs.get('sync-probe').arquivos.set('deck.ndjson', textoExterno);
        const limite = Date.now() + 7000;
        while (editor.title !== 'Depois' && Date.now() < limite)
          await new Promise((resolve) => setTimeout(resolve, 100));
        const salvoExterno = await lerProjeto('sync-probe');
        const tituloAtualizado = editor.title;
        const textoArmazenadoAtualizado = salvoExterno?.texto.includes('"t":"Depois"') ?? false;
        const comTitulo = (texto, titulo) =>
          `${texto
            .split('\n')
            .filter(Boolean)
            .map((linha) => {
              const valor = JSON.parse(linha);
              return JSON.stringify(valor.f === 'nuwell/deck/1' ? { ...valor, t: titulo } : valor);
            })
            .join('\n')}\n`;

        raiz.subs.get('sync-probe').arquivos.set('deck.ndjson', comTitulo(textoExterno, 'Arquivo concorrente'));
        editor.title = 'Editor pendente';
        let limiteConflito = Date.now() + 7000;
        while (!autossave.conflito && Date.now() < limiteConflito)
          await new Promise((resolve) => setTimeout(resolve, 100));
        if (!autossave.conflito) throw new Error('A edição concorrente não apresentou conflito.');
        await autossave.resolverConflito('disco');
        const conflitoResolvidoPeloArquivo = editor.title === 'Arquivo concorrente' && !autossave.conflito;

        raiz.subs
          .get('sync-probe')
          .arquivos.set(
            'deck.ndjson',
            comTitulo(raiz.subs.get('sync-probe').arquivos.get('deck.ndjson'), 'Arquivo seguinte'),
          );
        editor.title = 'Editor escolhido';
        limiteConflito = Date.now() + 7000;
        while (!autossave.conflito && Date.now() < limiteConflito)
          await new Promise((resolve) => setTimeout(resolve, 100));
        if (!autossave.conflito) throw new Error('O segundo conflito não foi apresentado.');
        raiz.subs
          .get('sync-probe')
          .arquivos.set(
            'deck.ndjson',
            comTitulo(raiz.subs.get('sync-probe').arquivos.get('deck.ndjson'), 'Arquivo mudou depois'),
          );
        await autossave.resolverConflito('local');
        const arquivoPreservadoDuranteConflito = raiz.subs.get('sync-probe').arquivos.get('deck.ndjson');
        const conflitoPermanece = Boolean(autossave.conflito);
        await autossave.resolverConflito('local');
        const estadoFinal = await lerProjeto('sync-probe');
        raiz.subs.get('sync-probe').arquivos.delete('deck.ndjson');
        limiteConflito = Date.now() + 7000;
        while (!autossave.conflito && Date.now() < limiteConflito)
          await new Promise((resolve) => setTimeout(resolve, 100));
        const conflitoDeArquivoAusente = Boolean(autossave.conflito && autossave.conflito.revisaoPasta === null);
        const permaneceuAusenteAntesDaEscolha = !raiz.subs.get('sync-probe').arquivos.has('deck.ndjson');
        await autossave.resolverConflito('local');
        const arquivoRecriado = raiz.subs.get('sync-probe').arquivos.get('deck.ndjson');

        estadoPermissao = 'denied';
        const limitePermissao = Date.now() + 5000;
        while (pastaLocal.permissaoConcedida && Date.now() < limitePermissao) {
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        const permissaoRevogadaReportada = !pastaLocal.permissaoConcedida;
        estadoPermissao = 'granted';
        const permissaoRestaurada = await pastaLocal.pedirPermissao();
        const lista = (d) => Object.fromEntries([...d.arquivos].map(([k, v]) => [k, v.length]));
        return {
          demo: lista(raiz.subs.get('demo')),
          novo: lista(raiz.subs.get('novo')),
          agentsNovo: raiz.subs.get('novo').arquivos.get('AGENTS.md').slice(0, 40),
          agentsDemo: raiz.subs.get('demo').arquivos.get('AGENTS.md'),
          pyNovo: raiz.subs.get('novo').arquivos.get('nuwell.py').slice(0, 20),
          deckComFoto: comfoto.arquivos.get('deck.ndjson'),
          arquivosDeImagem: [...(comfoto.subs.get('imagens')?.arquivos.keys() ?? [])],
          tamanhoDaImagem: [...(comfoto.subs.get('imagens')?.arquivos.values() ?? [])].map((b) => b.size),
          original: dataUrl.length,
          gravacaoConcorrente,
          deckConcorrentePreservado: raiz.subs.get('demo').arquivos.get('deck.ndjson'),
          tituloAtualizado,
          textoArmazenadoAtualizado,
          conflitoResolvidoPeloArquivo,
          conflitoPermanece,
          arquivoPreservadoDuranteConflito,
          tituloFinal: editor.title,
          textoFinalArmazenado: estadoFinal?.texto.includes('"t":"Editor escolhido"') ?? false,
          conflitoFinal: Boolean(autossave.conflito),
          conflitoDeArquivoAusente,
          permaneceuAusenteAntesDaEscolha,
          arquivoRecriado: arquivoRecriado?.includes('"t":"Editor escolhido"') ?? false,
          permissaoRevogadaReportada,
          permissaoRestaurada,
        };
      });
      for (const projeto of ['novo', 'demo']) {
        for (const arquivo of ['deck.ndjson', 'AGENTS.md', 'SKILL.md', 'nuwell.py', 'deck.schema.json']) {
          assert.ok(resultado[projeto][arquivo] > 0, `${projeto}/${arquivo} foi gravado`);
        }
      }
      assert.match(resultado.agentsNovo, /Editar esta apresentação Nuwell/);
      assert.equal(resultado.agentsDemo, 'EDITADO PELO USUARIO', 'arquivo existente não é sobrescrito');
      assert.match(resultado.pyNovo, /^#!|"""|import/);
      assert.equal(resultado.arquivosDeImagem.length, 1, 'a imagem foi gravada em imagens/');
      assert.match(resultado.arquivosDeImagem[0], /^[0-9a-f]{16}\.png$/);
      assert.equal(resultado.tamanhoDaImagem[0], 3000, 'o arquivo tem os bytes originais');
      assert.ok(!resultado.deckComFoto.includes('base64'), 'o deck do disco não carrega o base64');
      assert.ok(
        resultado.deckComFoto.includes(`imagens/${resultado.arquivosDeImagem[0]}`),
        'o deck aponta para o arquivo',
      );
      assert.equal(resultado.gravacaoConcorrente.ok, false, 'uma revisão externa divergente cancela o espelhamento');
      assert.equal(resultado.deckConcorrentePreservado, '{"f":"externo"}\n', 'a revisão externa não é sobrescrita');
      assert.equal(resultado.tituloAtualizado, 'Depois', 'a alteração externa é aplicada ao editor');
      assert.equal(resultado.textoArmazenadoAtualizado, true, 'a alteração externa também é persistida no IndexedDB');
      assert.equal(
        resultado.conflitoResolvidoPeloArquivo,
        true,
        'a resolução pelo arquivo aplica e persiste sua versão',
      );
      assert.equal(resultado.conflitoPermanece, true, 'uma alteração adicional no arquivo mantém o conflito aberto');
      assert.ok(
        resultado.arquivoPreservadoDuranteConflito.includes('"t":"Arquivo mudou depois"'),
        'a revisão que chegou após o alerta não é sobrescrita',
      );
      assert.equal(resultado.tituloFinal, 'Editor escolhido', 'a versão do editor pode ser escolhida explicitamente');
      assert.equal(resultado.textoFinalArmazenado, true, 'a versão escolhida é persistida no navegador');
      assert.equal(resultado.conflitoFinal, false, 'o conflito fecha depois da sincronização confirmada');
      assert.equal(resultado.conflitoDeArquivoAusente, true, 'a remoção do arquivo é sinalizada como conflito');
      assert.equal(
        resultado.permaneceuAusenteAntesDaEscolha,
        true,
        'o arquivo removido não é recriado sem confirmação',
      );
      assert.equal(resultado.arquivoRecriado, true, 'a versão local só recria o arquivo após confirmação');
      assert.equal(resultado.permissaoRevogadaReportada, true, 'a permissão revogada interrompe a leitura da pasta');
      assert.equal(resultado.permissaoRestaurada, true, 'a permissão pode ser solicitada novamente pelo usuário');
    } finally {
      await browser?.close();
      await server?.close();
      if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = anterior;
    }
  },
);
