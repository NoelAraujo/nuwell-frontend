// MEMÓRIA: não remover este import. Execute via npm test -- scripts/computacao-comunicacao.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cicloDeEspera,
  entradaSaida,
  escalonar,
  i2c,
  impasse,
  pcie,
  quadroUart,
  rede,
  spi,
  uart,
  viaDoByte,
  viagem,
} from '../../src/lib/cenas3d/computacao/comunicacao.js';
import disciplina from '../../src/lib/cenas3d/catalog/computacao/comunicacao.js';
import { sceneData } from '../../src/lib/cenas3d/catalog/data.js';
import { registrar } from '../../src/lib/cenas3d/catalog/registro.js';

const perto = (a, b, folga = 1e-9) => assert.ok(Math.abs(a - b) <= folga, `${a} != ${b}`);

test('UART: quadro, paridade e amostragem', () => {
  assert.deepEqual(
    quadroUart(0x41).map((b) => b.v),
    [0, 1, 0, 0, 0, 0, 0, 1, 0, 1],
  );
  assert.equal(quadroUart(0x41, { paridade: 'par' })[9].v, 0);
  assert.equal(quadroUart(0x41, { paridade: 'impar' })[9].v, 1);
  for (let byte = 0; byte < 256; byte++)
    for (const paridade of ['nenhuma', 'par', 'impar']) {
      const m = uart({ byte, paridade, paradas: 2 });
      assert.equal(m.recebido, byte);
      assert.ok(!m.erroQuadro && !m.erroParidade);
    }
  const rapido = uart({ byte: 0x41, baudRx: 19200 });
  assert.equal(rapido.recebido, 0x06);
  assert.ok(rapido.erroQuadro);
  // 4,2 % ainda cabe na tolerância de 5,3 % do 8N1.
  const quase = uart({ byte: 0x41, baudRx: 10000 });
  assert.ok(quase.erroRelogio < quase.tolerancia);
  assert.equal(quase.recebido, 0x41);
  perto(uart().tempoQuadro, 10 / 9600);
});

test('SPI: modos iguais trocam os bytes nos quatro modos', () => {
  for (let modo = 0; modo < 4; modo++) {
    const m = spi({ mosi: 0xa5, miso: 0x3c, modoMestre: modo, modoEscravo: modo });
    assert.equal(m.escravoRecebeu, 0xa5, 'modo ' + modo);
    assert.equal(m.mestreRecebeu, 0x3c, 'modo ' + modo);
    assert.equal(m.violacoes, 0);
    assert.equal(m.sclk[0], modo >> 1, 'repouso segue CPOL');
    assert.equal(m.noEscravo.length, 8);
    // Borda de amostragem: CPHA 0 usa a 1ª de cada período, CPHA 1 a 2ª.
    assert.equal(m.noEscravo[0].h, 1 + (modo & 1));
  }
  const errado = spi({ modoEscravo: 1 });
  assert.ok(errado.violacoes > 0);
  assert.equal(errado.mestreRecebeu, 0x9e);
});

test('I²C: SDA só muda com SCL baixo, fora INÍCIO e PARADA', () => {
  for (const [endereco, leitura] of [
    [0x48, false],
    [0x3c, true],
    [0x50, false],
  ]) {
    const m = i2c({ endereco, leitura, dado: 0xa5 });
    const bordas = [];
    for (let i = 1; i < m.sda.length; i++)
      if (m.sda[i] !== m.sda[i - 1] && m.scl[i] && m.scl[i - 1]) bordas.push(m.sda[i] ? 'parada' : 'inicio');
    assert.deepEqual(bordas, ['inicio', 'parada']);
  }
  const ok = i2c({ endereco: 0x48, dado: 0x5a });
  const bits = (casas) => casas.map((c) => c.v).join('');
  assert.equal(bits(ok.casas.slice(1, 9)), '10010000');
  assert.equal(ok.casas[9].nome, 'ACK');
  assert.equal(ok.casas.length, 20);
  assert.equal(bits(ok.casas.slice(10, 18)), '01011010');
  const leitura = i2c({ endereco: 0x48, leitura: true });
  assert.equal(leitura.dado, 0x19);
  assert.equal(leitura.casas[18].nome, 'NACK');
  assert.equal(leitura.casas[18].quem, 'mestre');
  const ninguem = i2c({ endereco: 0x50 });
  assert.ok(!ninguem.ack);
  assert.equal(ninguem.casas.length, 11);
});

test('PCIe: banda por sentido, sobrecarga do TLP e vias', () => {
  perto(pcie({ geracao: 1, vias: 1 }).bruta, 0.25);
  perto(pcie({ geracao: 3, vias: 1 }).bruta, (8 * 128) / 130 / 8);
  perto(pcie({ geracao: 4, vias: 16 }).bruta, 31.5077, 1e-3);
  assert.equal(pcie({ carga: 256 }).total, 280);
  assert.equal(pcie({ geracao: 6, carga: 256 }).total, 272);
  assert.deepEqual([0, 1, 4, 5].map((n) => viaDoByte(n, 4)), [0, 1, 0, 1]);
});

test('E/S: espera, interrupção e DMA entregam tudo; DMA interrompe uma vez', () => {
  const [espera, irq, dma] = ['espera', 'irq', 'dma'].map((modo) => entradaSaida({ modo }));
  for (const m of [espera, irq, dma]) {
    assert.equal(m.entregues + m.perdidas, 8);
    assert.equal(m.perdidas, 0);
  }
  assert.deepEqual([irq.interrupcoes, dma.interrupcoes, espera.interrupcoes], [8, 1, 0]);
  perto(irq.livre, 0.5);
  perto(dma.livre, 0.9);
  assert.ok(espera.livre < 0.1);
  const afogada = entradaSaida({ modo: 'irq', periodo: 10 });
  assert.ok(afogada.perdidas > 0);
  assert.equal(afogada.entregues + afogada.perdidas, 8);
  assert.equal(entradaSaida({ modo: 'dma', periodo: 10 }).perdidas, 0);
});

test('rede: cabeçalhos, mínimo do Ethernet, segmentação e fragmentação', () => {
  const curto = rede({ dados: 1 });
  assert.equal(curto.quadros[0].enchimento, 5);
  assert.equal(curto.quadros[0].quadro, 64);
  assert.equal(curto.fio, 84);
  assert.equal(rede({ dados: 10 }).fio, 88);
  assert.equal(rede({ dados: 1460 }).quadros[0].quadro, 1518);
  assert.deepEqual(
    rede({ dados: 3000 }).quadros.map((q) => q.dados),
    [1460, 1460, 80],
  );
  const udp = rede({ dados: 3000, protocolo: 'udp' });
  assert.equal(udp.quadros.reduce((a, q) => a + q.dados, 0), 3000);
  assert.deepEqual(
    udp.quadros.map((q) => q.l4),
    [8, 0, 0],
  );
  assert.equal(viagem.length, 11);
});

test('escalonador: métricas conhecidas e conservação do tempo de CPU', () => {
  const fcfs = escalonar({ algoritmo: 'fcfs' });
  perto(fcfs.resposta, 11);
  const rr = escalonar({ algoritmo: 'rr', quantum: 3 });
  perto(rr.resposta, 4.25);
  const curto = escalonar({ algoritmo: 'rr', quantum: 1 });
  perto(curto.utilizacao, 0.625);
  perto(rr.utilizacao, 20 / 24);
  for (const algoritmo of ['fcfs', 'sjf', 'rr'])
    for (const troca of [0, 1, 2]) {
      const m = escalonar({ algoritmo, troca });
      for (const p of m.processos) assert.equal(m.linha.filter((c) => c.tipo === 'exec' && c.p === p.i).length, p.surto);
      assert.equal(m.linha.filter((c) => c.tipo === 'troca').length, m.trocas * troca);
    }
});

test('impasse: ordem circular trava, ordem global termina', () => {
  for (let tarefas = 2; tarefas <= 5; tarefas++) {
    const preso = impasse({ tarefas });
    assert.equal(preso.impasse.length, tarefas);
    assert.equal(preso.concluidas, 0);
    const livre = impasse({ tarefas, ordem: 'global' });
    assert.equal(livre.impasse.length, 0);
    assert.equal(livre.concluidas, tarefas);
  }
  assert.deepEqual(cicloDeEspera([0, 1], [1, 0]), [0, 1]);
  assert.deepEqual(cicloDeEspera([0, null], [null, 0]), []);
});

test('catálogo: ids, grupos e cenas montam com peças e parâmetros válidos', () => {
  registrar(disciplina);
  const pecas = disciplina.groups.flatMap((g) => g.parts);
  for (const g of disciplina.groups) assert.ok(g.parts.length >= 3 && g.parts.length <= 7, g.name);
  for (const p of pecas) {
    assert.match(p.id, /^cpt-comunicacao-/);
    assert.ok(p.params.some((x) => x.key === 'ciclo'));
    const padrao = Object.fromEntries(p.params.map((x) => [x.key, x.value]));
    assert.ok(p.readings(padrao).length <= 5);
  }
  assert.ok(disciplina.scenes.length >= 4 && disciplina.scenes.length <= 6);
  for (const cena of disciplina.scenes) {
    assert.match(cena.id, /^cpt-cena-comunicacao-/);
    const { layers, steps } = sceneData(cena);
    assert.ok(steps.frames.length >= 4);
    for (const etapa of steps.frames)
      for (const [id, valores] of Object.entries(etapa.params)) {
        const peca = pecas.find((p) => p.id === layers[0].objects.find((o) => o.id === id).fixture);
        for (const x of peca.params) {
          const v = valores[x.key];
          if (x.options) assert.ok(x.options.some(([o]) => o === v), `${cena.id} ${etapa.name} ${x.key}=${v}`);
          else if (x.min != null) assert.ok(v >= x.min && v <= x.max, `${cena.id} ${etapa.name} ${x.key}=${v}`);
        }
      }
  }
});
