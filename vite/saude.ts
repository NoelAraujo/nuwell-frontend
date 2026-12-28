import type { IncomingMessage } from 'node:http';
import type { Plugin } from 'vite';

const ROTA = '/__nuwell/saude';

/** Só a própria página, neste computador: outro site aberto no navegador não pode reiniciar o servidor. */
function daqui(req: IncomingMessage): boolean {
  const { origin, host = '' } = req.headers;
  return (
    ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') &&
    /^(127\.0\.0\.1|localhost):\d+$/.test(host) &&
    origin === `http://${host}`
  );
}

/** O que o painel "Saúde do site" pede ao servidor local: estado, reinício e limpeza do cache HTTP. */
export function saude(): Plugin {
  return {
    name: 'nuwell:saude',
    apply: 'serve',
    configureServer(server) {
      const inicio = Date.now();
      server.middlewares.use((req, res, next) => {
        const rota = req.url?.split('?')[0];
        if (!rota?.startsWith(ROTA)) return next();
        res.setHeader('cache-control', 'no-store');
        const responder = (status: number, corpo: object) => {
          res.statusCode = status;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify(corpo));
        };
        if (rota === ROTA && req.method === 'GET')
          return responder(200, { inicio, memoriaBytes: process.memoryUsage().rss });
        if (req.method !== 'POST') return responder(404, { erro: 'Rota desconhecida.' });
        if (!daqui(req)) return responder(403, { erro: 'Pedido recusado: veio de fora desta página.' });
        if (rota === `${ROTA}/limpar-cache`) {
          // Só "cache": "storage" apagaria os projetos guardados no navegador.
          res.setHeader('clear-site-data', '"cache"');
          return responder(200, { ok: true });
        }
        if (rota === `${ROTA}/reiniciar`) {
          responder(202, { ok: true });
          setTimeout(() => void server.restart(), 150);
          return;
        }
        responder(404, { erro: 'Rota desconhecida.' });
      });
    },
  };
}
