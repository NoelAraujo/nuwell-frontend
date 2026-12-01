// Sobe Redis + nuwell-backend reais em portas livres, para os testes de integração. Quem chama deve rodar sob o limitador de memória.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer as createNetServer } from 'node:net';
import { join, resolve } from 'node:path';

// Em worktrees (ex.: .ws/t-real) o backend fica em ../../nuwell-backend; no
// checkout principal, em ../nuwell-backend. Também aceita BACKEND_DIR e o
// worktree irmão ../sessao-be (testes de integração desta sessão).
const BACKEND_DIR = [
  process.env.BACKEND_DIR ? resolve(process.env.BACKEND_DIR) : null,
  resolve(process.cwd(), '../sessao-be'),
  resolve(process.cwd(), '../../nuwell-backend'),
  resolve(process.cwd(), '../nuwell-backend'),
].find((caminho) => caminho && existsSync(join(caminho, 'src', 'index.js')));
if (!BACKEND_DIR)
  throw new Error(
    'Backend real não encontrado (use BACKEND_DIR ou os layouts ../sessao-be, ../../nuwell-backend, ../nuwell-backend)',
  );

export function portaLivre() {
  return new Promise((resolver, rejeitar) => {
    const servidor = createNetServer();
    servidor.unref();
    servidor.on('error', rejeitar);
    servidor.listen(0, '127.0.0.1', () => {
      const endereco = servidor.address();
      servidor.close(() => resolver(typeof endereco === 'object' && endereco ? endereco.port : 0));
    });
  });
}

async function esperarHttp(url, limiteMs = 15000) {
  const prazo = Date.now() + limiteMs;
  while (Date.now() < prazo) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      /* ainda subindo */
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timeout aguardando ${url}`);
}

async function esperarRedis(porta, limiteMs = 10000) {
  const prazo = Date.now() + limiteMs;
  while (Date.now() < prazo) {
    const aberto = await new Promise((resolver) => {
      const cliente = createNetServer();
      cliente.unref();
      cliente.once('error', () => resolver(true)); // porta em uso = Redis de pé
      cliente.once('listening', () => cliente.close(() => resolver(false)));
      cliente.listen(porta, '127.0.0.1');
    });
    if (aberto) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timeout aguardando Redis na porta ${porta}`);
}

export async function subirPilhaBackend(corsOrigin, { port } = {}) {
  const portaRedis = await portaLivre();
  const portaBackend = port ?? (await portaLivre());
  const redis = spawn('redis-server', ['--port', String(portaRedis), '--save', '', '--appendonly', 'no'], {
    stdio: 'ignore',
  });
  await esperarRedis(portaRedis);
  const backend = spawn('node', ['src/index.js'], {
    cwd: BACKEND_DIR,
    env: {
      ...process.env,
      PORT: String(portaBackend),
      REDIS_URL: `redis://127.0.0.1:${portaRedis}`,
      TOKEN_SECRET: 'nuwell-test-secret-123',
      CORS_ORIGIN: corsOrigin,
      STORAGE_TYPE: 'local',
      // Modo de autorização das atividades: repassa o do teste (padrão warn).
      ACTIVITY_AUTH: process.env.ACTIVITY_AUTH || 'warn',
    },
    stdio: 'pipe',
  });
  const logs = [];
  backend.stderr.on('data', (pedaco) => logs.push(pedaco.toString()));
  backend.stdout.on('data', (pedaco) => logs.push(pedaco.toString()));
  await esperarHttp(`http://127.0.0.1:${portaBackend}/health`);
  return {
    backendUrl: `http://127.0.0.1:${portaBackend}`,
    logs: () => logs.join(''),
    parar: async () => {
      backend.kill('SIGTERM');
      redis.kill('SIGTERM');
      await new Promise((r) => setTimeout(r, 200));
      if (!backend.killed) backend.kill('SIGKILL');
      if (!redis.killed) redis.kill('SIGKILL');
    },
  };
}
