// MEMÓRIA: não remover este import. Execute via npm test -- scripts/socket-resilience.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const resultado = await build({
  stdin: {
    contents: "export * from './src/lib/backend/socketResilience.ts';",
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: 'browser',
  format: 'esm',
  write: false,
});
const { createSocketResilienceController } = await import(
  `data:text/javascript;base64,${Buffer.from(resultado.outputFiles[0].text).toString('base64')}`
);

function createFakeDoc(initialState = 'visible') {
  const listeners = new Set();
  return {
    visibilityState: initialState,
    addEventListener(type, fn) {
      if (type === 'visibilitychange') listeners.add(fn);
    },
    removeEventListener(type, fn) {
      if (type === 'visibilitychange') listeners.delete(fn);
    },
    emit(state) {
      this.visibilityState = state;
      for (const fn of [...listeners]) fn();
    },
    listenerCount() {
      return listeners.size;
    },
  };
}

function createFakeWin() {
  const listeners = { online: new Set(), offline: new Set() };
  return {
    addEventListener(type, fn) {
      listeners[type]?.add(fn);
    },
    removeEventListener(type, fn) {
      listeners[type]?.delete(fn);
    },
    emit(type) {
      for (const fn of [...(listeners[type] ?? [])]) fn();
    },
    listenerCount() {
      return listeners.online.size + listeners.offline.size;
    },
  };
}

test('resiliencia WS: reconecta imediatamente ao voltar para foreground quando desconectado', () => {
  const doc = createFakeDoc('hidden');
  const win = createFakeWin();
  const immediate = [];
  const forced = [];
  let connected = false;

  const ctrl = createSocketResilienceController({
    isActive: () => true,
    isConnected: () => connected,
    onImmediateReconnect: (r) => immediate.push(r),
    onForceReconnect: (r) => forced.push(r),
    watchdogIntervalMs: 0,
    doc,
    win,
  });

  doc.emit('visible');
  assert.deepEqual(immediate, ['visibility-visible']);
  assert.deepEqual(forced, []);

  // Reconexão imediata quando rede volta online
  win.emit('online');
  assert.deepEqual(immediate, ['visibility-visible', 'network-online']);

  ctrl.dispose();
  assert.equal(doc.listenerCount(), 0);
  assert.equal(win.listenerCount(), 0);
});

test('resiliencia WS: força reconexão ao voltar do standby com socket silencioso (stale)', () => {
  const doc = createFakeDoc('hidden');
  const win = createFakeWin();
  const forced = [];
  let clock = 1_000;

  const ctrl = createSocketResilienceController({
    isActive: () => true,
    isConnected: () => true,
    onImmediateReconnect: () => assert.fail('não deveria chamar immediate'),
    onForceReconnect: (r) => forced.push(r),
    watchdogIntervalMs: 0,
    staleOnResumeMs: 35_000,
    now: () => clock,
    doc,
    win,
  });

  // 10s depois: ainda fresco, não força reconexão
  clock += 10_000;
  doc.emit('visible');
  assert.deepEqual(forced, []);

  // 40s sem atividade: força reconexão por socket stale
  clock += 40_000;
  doc.emit('visible');
  assert.deepEqual(forced, ['visibility-stale']);

  // Após markActivity, volta a ser considerado fresco
  ctrl.markActivity();
  clock += 5_000;
  doc.emit('visible');
  assert.deepEqual(forced, ['visibility-stale']);

  ctrl.dispose();
});

test('resiliencia WS: watchdog detecta conexão fantasma e respeita markActivity', async () => {
  const doc = createFakeDoc('visible');
  const win = createFakeWin();
  const forced = [];
  let clock = 10_000;

  const ctrl = createSocketResilienceController({
    isActive: () => true,
    isConnected: () => true,
    onImmediateReconnect: () => {},
    onForceReconnect: (r) => forced.push(r),
    watchdogIntervalMs: 25,
    silenceTimeoutMs: 1_000,
    now: () => clock,
    doc,
    win,
  });

  // Enquanto houver atividade recente, watchdog não dispara
  clock += 500;
  ctrl.markActivity();
  await new Promise((r) => setTimeout(r, 60));
  assert.deepEqual(forced, []);

  // Silêncio além do limite dispara watchdog-timeout
  clock += 1_500;
  await new Promise((r) => setTimeout(r, 60));
  assert.deepEqual(forced, ['watchdog-timeout']);

  ctrl.dispose();
});

test('resiliencia WS: sinaliza offline e ignora eventos quando inativo ou após dispose', () => {
  const doc = createFakeDoc('hidden');
  const win = createFakeWin();
  let active = true;
  let offlineCount = 0;
  const immediate = [];

  const ctrl = createSocketResilienceController({
    isActive: () => active,
    isConnected: () => false,
    onImmediateReconnect: (r) => immediate.push(r),
    onForceReconnect: () => {},
    onOffline: () => offlineCount++,
    watchdogIntervalMs: 0,
    doc,
    win,
  });

  win.emit('offline');
  assert.equal(offlineCount, 1);

  active = false;
  doc.emit('visible');
  win.emit('online');
  win.emit('offline');
  assert.deepEqual(immediate, []);
  assert.equal(offlineCount, 1);

  ctrl.dispose();
});
