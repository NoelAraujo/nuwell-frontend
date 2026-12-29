// MEMÓRIA: não remover este import. Execute via npm test -- scripts/computacao-memoria.test.mjs.
// systemd-run limita a árvore inteira; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CUSTO,
  NIVEIS,
  ROTEIRO_MESI,
  busca,
  criarCache,
  criarMemoriaVirtual,
  criarMesi,
  escalaHumana,
  simularCache,
  simularMesi,
  simularVirtual,
  tracado,
} from '../../src/lib/cenas3d/computacao/memoria.js';

test('hierarquia: latências crescentes e nível consultado por ciclo', () => {
  NIVEIS.forEach((n, i) => i && assert.ok(n.ciclos > NIVEIS[i - 1].ciclos));
  assert.deepEqual(busca('l1', 4), { alvo: 1, atual: 1, total: 4, entregue: true, ns: 1 });
  assert.equal(busca('ram', 20).atual, 3);
  assert.equal(busca('ram', 299).entregue, false);
  assert.equal(busca('ssd', 300000).ns, 75000);
  assert.equal(escalaHumana(4), '4 s');
  assert.equal(escalaHumana(300), '5 min');
  assert.equal(escalaHumana(300000), '3,5 dias');
});

test('cache: acerto na mesma linha, conjunto e rótulo', () => {
  const c = criarCache({ linhas: 4, bytesLinha: 16, vias: 2 });
  const a = c.acessar(36);
  assert.deepEqual([a.acerto, a.bloco, a.conjunto, a.rotulo], [false, 2, 0, 1]);
  assert.equal(c.acessar(44).acerto, true);
  assert.equal(c.acessar(48).acerto, false);
  assert.throws(() => criarCache({ linhas: 4, vias: 3 }));
});

test('localidade: por linha 75% de acertos, por coluna nenhum', () => {
  const linha = simularCache({ padrao: 'linha', passos: 16 }),
    coluna = simularCache({ padrao: 'coluna', passos: 16 });
  assert.deepEqual([linha.acertos, linha.falhas, linha.medio], [12, 4, 79]);
  assert.deepEqual([coluna.acertos, coluna.falhas, coluna.medio], [0, 16, 304]);
  assert.equal(simularCache({ padrao: 'linha', passos: 64 }).taxa, 0.75);
  assert.equal(simularCache({ padrao: 'coluna', passos: 64 }).taxa, 0);
  assert.equal(new Set(tracado('coluna')).size, 64);
});

test('associatividade: 2 vias eliminam as falhas de conflito', () => {
  assert.equal(simularCache({ padrao: 'conflito', vias: 1, passos: 16 }).falhas, 16);
  assert.equal(simularCache({ padrao: 'conflito', vias: 2, passos: 16 }).falhas, 2);
  assert.equal(simularCache({ padrao: 'conflito', vias: 4, passos: 16 }).falhas, 2);
});

test('substituição: LRU preserva o bloco reusado; FIFO o expulsa', () => {
  const roda = (politica) => simularCache({ padrao: 'rodizio', vias: 2, politica, passos: 16 });
  const lru = roda('lru'),
    fifo = roda('fifo');
  assert.equal(lru.acertos, 7);
  assert.equal(fifo.acertos, 4);
  // No 4º acesso entra C: a LRU tira B (bloco 2); a FIFO tira A (bloco 0).
  assert.equal(lru.historico[3].saiu, 2);
  assert.equal(fifo.historico[3].saiu, 0);
  assert.deepEqual(roda('aleatoria').historico, roda('aleatoria').historico);
});

test('MESI: transições do roteiro', () => {
  const h = simularMesi(ROTEIRO_MESI.length).historico;
  assert.deepEqual(
    h.map((p) => p.estados.join('')),
    ['EI', 'SS', 'MI', 'SS', 'IM', 'MI'],
  );
  assert.deepEqual(
    h.map((p) => p.barramento),
    ['BusRd', 'BusRd', 'BusUpgr', 'BusRd', 'BusUpgr', 'BusRdX'],
  );
  assert.deepEqual([h[3].valores[1], h[3].memoria, h[3].origem, h[3].escreveuMemoria], [7, 7, 'P0', true]);
  assert.deepEqual(h[2].invalidou, [1]);
  assert.equal(h[5].memoria, 9);
});

test('MESI: nunca há duas cópias divergentes', () => {
  const m = criarMesi(4);
  let semente = 7,
    ultimo = 0;
  for (let i = 0; i < 2000; i++) {
    semente = (semente * 48271) % 2147483647;
    const p = semente % 4,
      escreve = (semente >> 3) % 2;
    if (escreve) ultimo = i;
    const passo = m.operar(p, escreve ? 'escrever' : 'ler', i);
    const validas = passo.estados.filter((e) => e !== 'I');
    if (validas.some((e) => e === 'M' || e === 'E')) assert.equal(validas.length, 1);
    assert.equal(passo.valores[p], ultimo);
  }
});

test('memória virtual: TLB, falta de página e substituição', () => {
  const h = simularVirtual(5).historico;
  assert.deepEqual(
    h.map((p) => [p.acertoTlb, p.falta, p.quadro, p.vitima]),
    [
      [true, false, 0, null],
      [false, false, 1, null],
      [false, true, 3, null],
      [false, true, 2, 2],
      [true, false, 2, null],
    ],
  );
  assert.deepEqual(
    h.map((p) => p.ciclos),
    [1, 1 + CUSTO.percurso, 1 + CUSTO.percurso + CUSTO.disco, 1 + CUSTO.percurso + CUSTO.disco, 1],
  );
  assert.equal(h[3].fisico, 0x2040);
});

test('memória virtual: vítima modificada volta ao SSD e sai da TLB', () => {
  const mv = criarMemoriaVirtual({ paginas: 4, quadros: 1, entradasTlb: 4 });
  mv.acessar(0, true);
  const p = mv.acessar(4096);
  assert.equal(p.vitima, 0);
  assert.equal(p.gravou, true);
  assert.equal(p.ciclos, 1 + CUSTO.percurso + 2 * CUSTO.disco);
  assert.deepEqual(
    mv.tlb.map((e) => e.pagina),
    [1],
  );
  assert.throws(() => mv.acessar(4 * 4096));
});
