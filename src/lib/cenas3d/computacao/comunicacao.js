// Comunicação e sistema: modelos puros (sem DOM nem Three). Testes em scripts/computacao-comunicacao.test.mjs.
// As peças de ../catalog/computacao/comunicacao.js só desenham o que estas funções calculam.

export const hex = (v, casas = 2) => '0x' + v.toString(16).toUpperCase().padStart(casas, '0');
const bit = (v, i) => (v >> i) & 1;

/* ================= UART ================= */

/** Bits na linha, na ordem de envio: início (0), dados LSB primeiro, paridade opcional, parada (1). */
export function quadroUart(byte, { paridade = 'nenhuma', paradas = 1 } = {}) {
  const dados = Array.from({ length: 8 }, (_, i) => bit(byte, i));
  const bits = [{ nome: 'INÍCIO', v: 0 }, ...dados.map((v, i) => ({ nome: 'D' + i, v }))];
  if (paridade !== 'nenhuma') {
    const uns = dados.reduce((a, b) => a + b, 0);
    bits.push({ nome: 'PAR', v: paridade === 'par' ? uns % 2 : 1 - (uns % 2) });
  }
  for (let i = 0; i < paradas; i++) bits.push({ nome: 'PARADA', v: 1 });
  return bits;
}

/**
 * Um quadro isolado. O receptor sincroniza na borda de descida e amostra no meio de cada bit do SEU relógio.
 * Tempos em "bits do transmissor". A linha fica em 1 antes e depois do quadro.
 */
export function uart({ byte = 0x41, baudTx = 9600, baudRx = 9600, paridade = 'nenhuma', paradas = 1 } = {}) {
  const bits = quadroUart(byte, { paridade, paradas });
  const nivel = (t) => (t < 0 || t >= bits.length ? 1 : bits[Math.floor(t)].v);
  const passo = baudTx / baudRx; // duração de um bit do receptor, em bits do transmissor
  const nBits = 10 + (paridade !== 'nenhuma' ? 1 : 0); // o receptor confere um bit de parada
  const amostras = Array.from({ length: nBits }, (_, i) => {
    const t = (i + 0.5) * passo;
    const nome = i === 0 ? 'INÍCIO' : i <= 8 ? 'D' + (i - 1) : i === 9 && paridade !== 'nenhuma' ? 'PAR' : 'PARADA';
    return { t, nome, v: nivel(t) };
  });
  const dados = amostras.slice(1, 9);
  const recebido = dados.reduce((a, s, i) => a | (s.v << i), 0);
  const uns = dados.reduce((a, s) => a + s.v, 0);
  const erroParidade = paridade !== 'nenhuma' && amostras[9].v !== (paridade === 'par' ? uns % 2 : 1 - (uns % 2));
  const erroQuadro = amostras.at(-1).v !== 1;
  return {
    bits,
    nivel,
    amostras,
    recebido,
    erroQuadro,
    erroParidade,
    tempoBit: 1 / baudTx,
    tempoQuadro: bits.length / baudTx,
    erroRelogio: baudRx / baudTx - 1,
    /** Desvio máximo de relógio para a amostra do bit de parada ainda cair dentro dele. */
    tolerancia: 0.5 / (nBits - 0.5),
    eficiencia: 8 / bits.length,
  };
}

/* ================= SPI ================= */

export const modoSpi = (modo) => ({ cpol: modo >> 1, cpha: modo & 1 });
/** Sentido da borda em que o modo amostra: subida quando CPOL = CPHA. O outro sentido troca o dado. */
const sobeNaAmostra = (modo) => modoSpi(modo).cpol === modoSpi(modo).cpha;

/**
 * Um byte, MSB primeiro, nos dois sentidos. Tempo em meios períodos: h = 0 é a descida de CS,
 * as 16 bordas de SCLK acontecem no começo de h = 1…16 e CS sobe em h = 17.
 * Quem amostra lê o nível imediatamente anterior à borda; se o dado muda na própria borda, há violação.
 */
export function spi({ mosi = 0xa5, miso = 0x3c, modoMestre = 0, modoEscravo = 0 } = {}) {
  const H = 18;
  const { cpol } = modoSpi(modoMestre);
  const sclk = Array.from({ length: H }, (_, h) => (h >= 1 && h <= 16 && h % 2 === 1 ? 1 - cpol : cpol));
  const cs = Array.from({ length: H }, (_, h) => (h < 17 ? 0 : 1));
  const borda = (h) => (h >= 1 && h <= 16 ? (sclk[h] > sclk[h - 1] ? 'sobe' : 'desce') : null);
  const saida = (byte, modo) => {
    const troca = sobeNaAmostra(modo) ? 'desce' : 'sobe';
    let i = modoSpi(modo).cpha ? -1 : 0; // índice do bit já na linha; -1 = linha ainda em repouso
    return Array.from({ length: H }, (_, h) => {
      if (borda(h) === troca) i++;
      return i < 0 || i > 7 || h >= 17 ? 1 : bit(byte, 7 - i);
    });
  };
  const linhaMosi = saida(mosi, modoMestre);
  const linhaMiso = saida(miso, modoEscravo);
  const amostrar = (linha, modo) => {
    const sentido = sobeNaAmostra(modo) ? 'sobe' : 'desce';
    const out = [];
    for (let h = 1; h <= 16; h++)
      if (borda(h) === sentido) out.push({ h, v: linha[h - 1], violacao: linha[h] !== linha[h - 1] });
    return out;
  };
  const noEscravo = amostrar(linhaMosi, modoEscravo);
  const noMestre = amostrar(linhaMiso, modoMestre);
  const juntar = (s) => s.reduce((a, x) => (a << 1) | x.v, 0);
  return {
    H,
    cs,
    sclk,
    mosi: linhaMosi,
    miso: linhaMiso,
    noEscravo,
    noMestre,
    escravoRecebeu: juntar(noEscravo),
    mestreRecebeu: juntar(noMestre),
    violacoes: [...noEscravo, ...noMestre].filter((s) => s.violacao).length,
  };
}

/* ================= I²C ================= */

export const ESCRAVOS_I2C = [
  { endereco: 0x3c, nome: 'Tela OLED', dado: 0x00 },
  { endereco: 0x48, nome: 'Sensor de temperatura', dado: 0x19 },
];

/**
 * Transação de um byte. Cada "casa" é um tempo de bit com 4 quartos: SCL = 0 1 1 0.
 * SDA só muda com SCL baixo, exceto em INÍCIO (desce com SCL alto) e PARADA (sobe com SCL alto).
 * SDA é dreno aberto: qualquer um pode puxar para 0; solta = 1.
 */
export function i2c({ endereco = 0x48, leitura = false, dado = 0x5a, escravos = ESCRAVOS_I2C } = {}) {
  const alvo = escravos.find((e) => e.endereco === endereco) ?? null;
  const casas = [{ nome: 'INÍCIO', quem: 'mestre', fase: 'inicio', scl: [1, 1, 1, 0], sda: [1, 1, 0, 0] }];
  const bitDe = (nome, v, quem, fase) => casas.push({ nome, v, quem, fase, scl: [0, 1, 1, 0], sda: [v, v, v, v] });
  for (let i = 6; i >= 0; i--) bitDe('A' + i, bit(endereco, i), 'mestre', 'endereco');
  bitDe(leitura ? 'R' : 'W', leitura ? 1 : 0, 'mestre', 'rw');
  const ack = !!alvo;
  bitDe(ack ? 'ACK' : 'NACK', ack ? 0 : 1, ack ? 'escravo' : 'ninguem', 'ack');
  const enviado = leitura ? (alvo?.dado ?? 0xff) : dado;
  if (ack) {
    for (let i = 7; i >= 0; i--) bitDe('D' + i, bit(enviado, i), leitura ? 'escravo' : 'mestre', 'dado');
    // Na leitura quem responde é o mestre: NACK no último byte encerra o envio do escravo.
    bitDe(leitura ? 'NACK' : 'ACK', leitura ? 1 : 0, leitura ? 'mestre' : 'escravo', 'ack');
  }
  casas.push({ nome: 'PARADA', quem: 'mestre', fase: 'parada', scl: [0, 1, 1, 1], sda: [0, 0, 1, 1] });
  return {
    casas,
    alvo,
    ack,
    dado: ack ? enviado : null,
    scl: casas.flatMap((c) => c.scl),
    sda: casas.flatMap((c) => c.sda),
  };
}

/* ================= PCIe ================= */

export const GERACOES_PCIE = {
  1: { gt: 2.5, eficiencia: 8 / 10, codigo: '8b/10b' },
  2: { gt: 5, eficiencia: 8 / 10, codigo: '8b/10b' },
  3: { gt: 8, eficiencia: 128 / 130, codigo: '128b/130b' },
  4: { gt: 16, eficiencia: 128 / 130, codigo: '128b/130b' },
  5: { gt: 32, eficiencia: 128 / 130, codigo: '128b/130b' },
  6: { gt: 64, eficiencia: 236 / 256, codigo: 'FLIT 236/256 (PAM4)' },
};

/**
 * Banda por sentido e um pacote (TLP) de escrita de memória com endereço de 64 bits.
 * Gerações 1 a 5: enquadramento + sequência 4 B, cabeçalho 16 B, LCRC 4 B. Geração 6 (FLIT): só o cabeçalho
 * de 16 B por pacote, o resto já está na eficiência do FLIT. Pacotes de controle do enlace ficam de fora.
 */
export function pcie({ geracao = 4, vias = 16, carga = 256 } = {}) {
  const g = GERACOES_PCIE[geracao];
  const bruta = (g.gt * g.eficiencia * vias) / 8; // GB/s por sentido
  const campos =
    Number(geracao) === 6
      ? [
          { nome: 'Cabeçalho', bytes: 16 },
          { nome: 'Dados', bytes: carga },
        ]
      : [
          { nome: 'STP+seq.', bytes: 4 },
          { nome: 'Cabeçalho', bytes: 16 },
          { nome: 'Dados', bytes: carga },
          { nome: 'LCRC', bytes: 4 },
        ];
  const total = campos.reduce((a, c) => a + c.bytes, 0);
  return { ...g, bruta, campos, total, util: (bruta * carga) / total, proporcao: carga / total, ns: total / bruta };
}

/** Byte n do pacote vai pela via n mod vias (fatiamento de bytes). */
export const viaDoByte = (n, vias) => n % vias;

/* ================= Entrada e saída: espera, interrupção, DMA ================= */

/**
 * Um dispositivo entrega `palavras` palavras, uma a cada `periodo` ciclos, para um buffer de UMA posição.
 * A CPU faz outra tarefa quando pode. Resolução de 1 ciclo. O roubo de ciclos do DMA no barramento é contado,
 * mas não atrasa a CPU (supõe que ela esteja trabalhando na cache).
 */
export function entradaSaida({
  modo = 'dma',
  palavras = 8,
  periodo = 40,
  custoIrq = 16,
  copia = 4,
  preparo = 20,
} = {}) {
  const total = preparo + palavras * periodo + custoIrq + copia;
  const chegadas = Array.from({ length: palavras }, (_, i) => preparo + (i + 1) * periodo);
  const cpu = [],
    eventos = [];
  let cheio = null,
    ocupado = null,
    perdidas = 0,
    entregues = 0,
    interrupcoes = 0,
    proxima = 0,
    finalPendente = false;
  for (let c = 0; c < total || ocupado || cheio !== null || finalPendente; c++) {
    if (proxima < palavras && c === chegadas[proxima]) {
      // O buffer ainda ocupado é sobrescrito: a palavra anterior se perde.
      if (cheio !== null) {
        perdidas++;
        eventos.push({ c, tipo: 'perda', i: cheio });
      }
      cheio = proxima;
      proxima++;
    }
    if (modo === 'dma' && cheio !== null && c >= preparo) {
      eventos.push({ c, tipo: 'dma', i: cheio });
      entregues++;
      if (cheio === palavras - 1) finalPendente = true;
      cheio = null;
    }
    if (!ocupado) {
      if (c < preparo) ocupado = { tipo: 'preparo', resta: preparo };
      else if (modo === 'irq' && cheio !== null) {
        interrupcoes++;
        ocupado = { tipo: 'irq', resta: custoIrq + copia, i: cheio };
        eventos.push({ c, tipo: 'irq', i: cheio });
        cheio = null;
      } else if (modo === 'dma' && finalPendente) {
        interrupcoes++;
        finalPendente = false;
        ocupado = { tipo: 'irq', resta: custoIrq };
        eventos.push({ c, tipo: 'irq' });
      } else if (modo === 'espera' && cheio !== null) {
        ocupado = { tipo: 'copia', resta: copia, i: cheio };
        cheio = null;
      }
    }
    let tipo = 'util';
    if (ocupado) {
      tipo = ocupado.tipo;
      if (--ocupado.resta === 0) {
        if (ocupado.i !== undefined) {
          entregues++;
          eventos.push({ c, tipo: 'gravada', i: ocupado.i });
        }
        ocupado = null;
      }
    } else if (modo === 'espera' && entregues + perdidas < palavras) tipo = 'espera';
    cpu.push(tipo);
    if (c > total * 4) break;
  }
  const conta = (t) => cpu.filter((x) => x === t).length;
  return {
    cpu,
    eventos,
    chegadas,
    ciclos: cpu.length,
    perdidas,
    entregues,
    interrupcoes,
    util: conta('util'),
    livre: conta('util') / cpu.length,
    roubados: modo === 'dma' ? palavras : 0,
  };
}

/* ================= Rede ================= */

export const CAMADAS = ['Aplicação', 'Transporte', 'Rede (IP)', 'Enlace', 'Física'];

/**
 * Encapsulamento em Ethernet com MTU de 1500 B, IPv4 e TCP/UDP sem opções.
 * TCP divide em segmentos de até 1460 B. UDP maior que 1472 B é fragmentado pelo IP em pedaços múltiplos de 8.
 */
export function rede({ dados = 100, protocolo = 'tcp' } = {}) {
  const l4 = protocolo === 'tcp' ? 20 : 8;
  const quadros = [];
  if (protocolo === 'tcp') {
    for (let resto = dados; resto > 0; resto -= 1460) quadros.push({ dados: Math.min(1460, resto), l4 });
  } else {
    let resto = dados + 8;
    let primeiro = true;
    while (resto > 0) {
      const parte = Math.min(1480, resto);
      quadros.push({ dados: parte - (primeiro ? 8 : 0), l4: primeiro ? 8 : 0 });
      primeiro = false;
      resto -= parte;
    }
  }
  for (const q of quadros) {
    q.ip = 20;
    q.enlace = 18; // 14 de cabeçalho + 4 de FCS
    q.enchimento = Math.max(0, 46 - (q.dados + q.l4 + q.ip));
    q.quadro = q.dados + q.l4 + q.ip + q.enchimento + q.enlace;
    q.fio = q.quadro + 8 + 12; // preâmbulo e intervalo entre quadros
  }
  const fio = quadros.reduce((a, q) => a + q.fio, 0);
  return { quadros, fio, eficiencia: dados / fio };
}

/** Passos da viagem: desce no computador A, cruza o cabo, sobe no B. */
export const viagem = [
  ...[0, 1, 2, 3, 4].map((camada) => ({ lado: 'A', camada })),
  { lado: 'cabo', camada: 4 },
  ...[4, 3, 2, 1, 0].map((camada) => ({ lado: 'B', camada })),
];

/* ================= Escalonador ================= */

export const CARGAS = {
  comboio: [
    { nome: 'P1', chegada: 0, surto: 12 },
    { nome: 'P2', chegada: 1, surto: 3 },
    { nome: 'P3', chegada: 2, surto: 2 },
    { nome: 'P4', chegada: 3, surto: 3 },
  ],
  iguais: [
    { nome: 'P1', chegada: 0, surto: 5 },
    { nome: 'P2', chegada: 0, surto: 5 },
    { nome: 'P3', chegada: 0, surto: 5 },
    { nome: 'P4', chegada: 0, surto: 5 },
  ],
  chegadas: [
    { nome: 'P1', chegada: 0, surto: 7 },
    { nome: 'P2', chegada: 2, surto: 4 },
    { nome: 'P3', chegada: 4, surto: 1 },
    { nome: 'P4', chegada: 15, surto: 4 },
  ],
};

/**
 * Uma CPU, simulação de 1 ms. `troca` é o custo de salvar um contexto e restaurar outro; só é pago quando o
 * próximo processo é diferente do anterior. No rodízio, quem chega durante a fatia entra antes do preemptado.
 */
export function escalonar({ algoritmo = 'rr', quantum = 3, troca = 1, processos = CARGAS.comboio } = {}) {
  const p = processos.map((x, i) => ({ ...x, i, resta: x.surto, inicio: null, fim: null }));
  const linha = [],
    fila = [],
    filas = [];
  let t = 0,
    atual = null,
    anterior = null,
    fatia = 0,
    trocando = 0,
    trocas = 0,
    proximo = null;
  const chegar = () => p.forEach((x) => x.chegada === t && fila.push(x.i));
  chegar();
  while (p.some((x) => x.resta > 0) && t < 500) {
    if (atual === null && proximo === null && fila.length) {
      let k = 0;
      if (algoritmo === 'sjf') fila.forEach((id, j) => p[id].surto < p[fila[k]].surto && (k = j));
      proximo = fila.splice(k, 1)[0];
      if (anterior !== null && anterior !== proximo && troca > 0) {
        trocando = troca;
        trocas++;
      } else if (anterior !== null && anterior !== proximo) trocas++;
    }
    let casa;
    if (proximo !== null && trocando > 0) {
      casa = { tipo: 'troca', p: proximo, de: anterior };
      trocando--;
    } else {
      if (proximo !== null) {
        atual = proximo;
        proximo = null;
        fatia = 0;
      }
      if (atual === null) casa = { tipo: 'ocioso', p: null };
      else {
        casa = { tipo: 'exec', p: atual };
        p[atual].inicio ??= t;
        p[atual].resta--;
        fatia++;
      }
    }
    filas.push({ fila: [...fila], resta: p.map((x) => x.resta) });
    linha.push(casa);
    t++;
    chegar();
    if (casa.tipo === 'exec') {
      const x = p[atual];
      if (x.resta === 0) {
        x.fim = t;
        anterior = atual;
        atual = null;
      } else if (algoritmo === 'rr' && fatia >= quantum) {
        fila.push(atual);
        anterior = atual;
        atual = null;
      }
    }
  }
  const media = (f) => p.reduce((a, x) => a + f(x), 0) / p.length;
  return {
    linha,
    filas,
    processos: p,
    total: linha.length,
    trocas,
    resposta: media((x) => x.inicio - x.chegada),
    espera: media((x) => x.fim - x.chegada - x.surto),
    retorno: media((x) => x.fim - x.chegada),
    utilizacao: linha.filter((c) => c.tipo === 'exec').length / linha.length,
  };
}

/* ================= Impasse ================= */

/** Ciclo no grafo "tarefa espera a dona da trava". Devolve as tarefas do ciclo ou []. */
export function cicloDeEspera(dono, pede) {
  for (let inicio = 0; inicio < pede.length; inicio++) {
    const visto = [];
    let t = inicio;
    while (t !== null && !visto.includes(t)) {
      visto.push(t);
      t = pede[t] === null ? null : dono[pede[t]];
    }
    if (t !== null) return visto.slice(visto.indexOf(t));
  }
  return [];
}

/**
 * N tarefas em círculo, N travas. A tarefa i precisa das travas i e i+1: pega uma, depois a outra, trabalha
 * um passo e solta as duas. A cada passo cada tarefa tenta uma ação, na ordem T1…Tn.
 * ordem 'circular': primeiro a da própria posição. 'global': primeiro a de menor número.
 */
export function impasse({ tarefas = 3, ordem = 'circular' } = {}) {
  const planos = Array.from({ length: tarefas }, (_, i) => {
    const par = [i, (i + 1) % tarefas];
    return ordem === 'global' ? par.sort((a, b) => a - b) : par;
  });
  const dono = Array(tarefas).fill(null),
    pede = Array(tarefas).fill(null),
    fase = Array(tarefas).fill(0); // 0 quer a 1ª, 1 quer a 2ª, 2 trabalha, 3 solta, 4 terminou
  const foto = (ciclo = []) => ({ dono: [...dono], pede: [...pede], fase: [...fase], ciclo });
  const passos = [foto()];
  let preso = [];
  while (!preso.length && fase.some((f) => f < 4) && passos.length < 60) {
    for (let t = 0; t < tarefas; t++) {
      if (fase[t] < 2) {
        const r = planos[t][fase[t]];
        if (dono[r] === null) {
          dono[r] = t;
          pede[t] = null;
          fase[t]++;
        } else pede[t] = r;
      } else if (fase[t] === 2) fase[t] = 3;
      else if (fase[t] === 3) {
        planos[t].forEach((r) => (dono[r] = null));
        fase[t] = 4;
      }
    }
    preso = cicloDeEspera(dono, pede);
    passos.push(foto(preso));
  }
  return { passos, planos, impasse: preso, concluidas: fase.filter((f) => f === 4).length };
}
