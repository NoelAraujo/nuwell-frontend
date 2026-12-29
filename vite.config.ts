import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig, loadEnv, type Plugin, type ProxyOptions } from 'vite';
import { brotli } from './vite/brotli.ts';
import { formas3d } from './vite/formas3d.ts';
import { harness } from './vite/harness.ts';
import { player3d } from './vite/player3d.ts';
import { projetos } from './vite/projetos.ts';
import { saude } from './vite/saude.ts';

const PORTA = Number(process.env.PORT ?? 5190);
const VERSAO = (JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string })
  .version;

/**
 * O servidor que fica no ar (o da porta fixa) tem cache de dependências SÓ DELE.
 *
 * Dezenas de scripts em `scripts/` sobem um Vite próprio (porta 0, vários com
 * `configFile: false`) e, sem `cacheDir`, todos gravam em `node_modules/.vite`.
 * Quando um deles reotimizava as dependências, apagava o `svelte.js` que o
 * servidor aberto ainda anunciava: a página caía com
 * `504 (Outdated Optimize Dep)` até alguém reiniciar (2026-11-12).
 *
 * A regra mora aqui, e não em cada script, para valer também para os scripts
 * que ainda vão ser escritos: quem sobe na porta fixa é o servidor; qualquer
 * outra porta é teste e fica com o cache padrão. O hook `config` enxerga a
 * configuração já mesclada com a do script, então sabe a porta de verdade.
 */
function cacheDoServidor(): Plugin {
  return {
    name: 'nuwell:cache-do-servidor',
    apply: 'serve',
    config(config) {
      if (config.cacheDir || config.server?.port !== PORTA) return;
      return { cacheDir: `node_modules/.vite-servidor-${PORTA}` };
    },
  };
}

/** O assistente de IA local (nuwell-harness). Sem ele, só estas rotas falham. */
const HARNESS = process.env.NUWELL_HARNESS?.trim() || 'http://127.0.0.1:8790';

/**
 * Proxy do harness, inclusive o SSE. O harness recusa POST com `Origin` estrangeiro,
 * então o `Origin` só é reescrito quando quem pede é a própria página deste servidor,
 * neste computador. Qualquer outro site continua com o seu e leva 403.
 */
function proxyDoHarness(): ProxyOptions {
  return {
    target: HARNESS,
    changeOrigin: true,
    rewrite: (caminho) => caminho.replace(/^\/harness/, ''),
    configure(proxy) {
      proxy.on('proxyReq', (saida, entrada) => {
        const { origin, host = '' } = entrada.headers;
        const daqui = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(entrada.socket.remoteAddress ?? '');
        if (!daqui) saida.setHeader('origin', 'http://recusado.invalid');
        else if (/^(127\.0\.0\.1|localhost):\d+$/.test(host) && origin === `http://${host}`)
          saida.setHeader('origin', HARNESS);
      });
    },
  };
}

/**
 * Fluxo natural de URLs no dev/preview:
 * - `/` (sem `?projeto=` nem `?tela=`) -> Homepage (`/homepage/index.html`)
 * - `/projetos` e `/editor` -> App (`/index.html`)
 */
function rotasIniciais(): Plugin {
  const reescrever = (req: { url?: string; method?: string }) => {
    if (!req.url || (req.method && req.method !== 'GET' && req.method !== 'HEAD')) return;
    const parsed = new URL(req.url, 'http://localhost');
    if (
      parsed.pathname === '/' &&
      !parsed.searchParams.has('projeto') &&
      !parsed.searchParams.has('tela') &&
      !parsed.searchParams.has('code') &&
      !parsed.searchParams.has('sala')
    ) {
      req.url = `/homepage/index.html${parsed.search}`;
    } else if (
      parsed.pathname === '/projetos' ||
      parsed.pathname === '/projetos/' ||
      parsed.pathname === '/editor' ||
      parsed.pathname === '/editor/'
    ) {
      req.url = `/index.html${parsed.search}`;
    }
  };
  return {
    name: 'nuwell:rotas-iniciais',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        reescrever(req);
        next();
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, _res, next) => {
        reescrever(req);
        next();
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const ambiente = { ...loadEnv(mode, process.cwd(), ''), ...process.env };
  const backendProxy = ambiente.NUWELL_BACKEND_PROXY?.trim();
  const proxyBackend = backendProxy
    ? {
        '/api': { target: backendProxy, changeOrigin: true },
        '/health': { target: backendProxy, changeOrigin: true },
        '/socket.io': { target: backendProxy, changeOrigin: true, ws: true },
        '/colab-socket': { target: backendProxy, changeOrigin: true, ws: true },
      }
    : undefined;
  const proxyAssistente = { '/harness/api/': proxyDoHarness() };
  return {
    // `projetos()`: a pasta `projetos/<nome>/deck.ndjson` e a API dela (só no dev).
    // `brotli()`: o build sai com `.br` ao lado de cada arquivo de texto, e o preview os serve.
    plugins: [rotasIniciais(), saude(), svelte(), player3d(), formas3d(), projetos(), harness(HARNESS), brotli(), cacheDoServidor()],
    define: { __APP_VERSION__: JSON.stringify(VERSAO) },
    // O worker TikZ carrega o núcleo por import() em um chunk separado.
    worker: { format: 'es' },
    resolve: {
      alias: {
        $lib: fileURLToPath(new URL('./src/lib', import.meta.url)),
      },
    },
    optimizeDeps: {
      entries: ['index.html', 'homepage/index.html'],
      // Importados sob demanda ao abrir a mesa, janelas ou blocos pesados: sem isto o Vite
      // pode descobri-los no meio da sessão, reotimizar e recarregar a página inteira.
      include: [
        'swiper',
        'swiper/modules',
        'sortablejs',
        'three',
        'katex',
        'katex/contrib/auto-render',
        'plotly.js-dist-min',
        'pdfjs-dist',
        'mermaid',
        'highlight.js/lib/core',
      ],
    },
    server: { host: '127.0.0.1', port: PORTA, strictPort: true, proxy: { ...proxyAssistente, ...proxyBackend } },
    preview: { host: '127.0.0.1', port: 5191, strictPort: true, proxy: proxyBackend },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      rollupOptions: {
        input: {
          main: fileURLToPath(new URL('./index.html', import.meta.url)),
          homepage: fileURLToPath(new URL('./homepage/index.html', import.meta.url)),
        },
      },
      // MathLive's equation editor is a separate dynamic chunk (808 KB minified,
      // 222 KB gzip); keep it lazy and warn if that upstream bundle grows past 850 KB.
      chunkSizeWarningLimit: 850,
    },
  };
});
