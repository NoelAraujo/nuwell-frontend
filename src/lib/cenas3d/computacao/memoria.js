// Modelos puros (sem DOM/Three) da área de memória: hierarquia, cache, MESI e memória virtual.
// As latências são ordens de grandeza de um processador de mesa a 4 GHz, não de um chip específico.

export const GHZ = 4;

/** Da mais rápida para a mais lenta; `ciclos` é o tempo total até o dado chegar quando ele está nesse nível. */
export const NIVEIS = [
  { id: 'reg', nome: 'Registrador', capacidade: '~1 KiB', ciclos: 1 },
  { id: 'l1', nome: 'L1', capacidade: '32–64 KiB', ciclos: 4 },
  { id: 'l2', nome: 'L2', capacidade: '0,5–2 MiB', ciclos: 14 },
  { id: 'l3', nome: 'L3', capacidade: '8–64 MiB', ciclos: 50 },
  { id: 'ram', nome: 'RAM', capacidade: '16–64 GiB', ciclos: 300 },
  { id: 'ssd', nome: 'SSD', capacidade: '1–4 TiB', ciclos: 300000 },
];
const nivel = (id) => NIVEIS.find((n) => n.id === id);

/** Situação de uma busca no ciclo `c` para um dado que está em `onde`: quem está sendo consultado e se já chegou. */
export function busca(onde, c) {
  const alvo = NIVEIS.indexOf(nivel(onde));
  const total = NIVEIS[alvo].ciclos;
  const entregue = c >= total;
  let atual = alvo;
  if (!entregue) atual = NIVEIS.findIndex((n) => c < n.ciclos);
  return { alvo, atual, total, entregue, ns: total / GHZ };
}

/** Tempo por extenso se um ciclo durasse um segundo. */
export function escalaHumana(segundos) {
  const f = (x) => x.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  if (segundos < 60) return `${f(segundos)} s`;
  if (segundos < 3600) return `${f(segundos / 60)} min`;
  if (segundos < 86400) return `${f(segundos / 3600)} h`;
  return `${f(segundos / 86400)} dias`;
}

/* ================= Cache ================= */

/** Cache associativa por conjuntos. `vias` igual ao número de linhas = totalmente associativa. */
export function criarCache({ linhas = 4, bytesLinha = 16, vias = 1, politica = 'lru' } = {}) {
  if (linhas % vias) throw Error('o número de linhas deve ser múltiplo das vias');
  const conjuntos = linhas / vias;
  const dados = Array.from({ length: conjuntos }, () => Array.from({ length: vias }, () => null));
  let relogio = 0,
    semente = 1;
  // Aleatória reprodutível: a mesma aula mostra sempre a mesma sequência.
  const sorteia = () => (semente = (semente * 48271) % 2147483647);
  return {
    conjuntos,
    vias,
    bytesLinha,
    dados,
    acessar(endereco) {
      relogio++;
      const bloco = Math.floor(endereco / bytesLinha),
        conjunto = bloco % conjuntos,
        rotulo = Math.floor(bloco / conjuntos),
        grupo = dados[conjunto];
      let via = grupo.findIndex((l) => l?.rotulo === rotulo);
      const acerto = via >= 0;
      let saiu = null;
      if (acerto) grupo[via].uso = relogio;
      else {
        via = grupo.indexOf(null);
        if (via < 0) {
          if (politica === 'aleatoria') via = sorteia() % vias;
          else {
            const chave = politica === 'fifo' ? 'entrada' : 'uso';
            via = grupo.reduce((menor, l, i) => (l[chave] < grupo[menor][chave] ? i : menor), 0);
          }
          saiu = grupo[via].bloco;
        }
        grupo[via] = { rotulo, bloco, entrada: relogio, uso: relogio };
      }
      return { endereco, bloco, conjunto, via, rotulo, acerto, saiu };
    },
  };
}

/** Matriz didática `int a[8][8]`: 4 bytes por elemento, guardada por linhas. */
export const MATRIZ = { n: 8, bytes: 4 };
export const enderecoDe = (i, j) => (i * MATRIZ.n + j) * MATRIZ.bytes;
export const elementoDe = (endereco) => {
  const k = endereco / MATRIZ.bytes;
  return [Math.floor(k / MATRIZ.n), k % MATRIZ.n];
};

/** Sequências de endereços usadas nas aulas. */
export function tracado(padrao) {
  const { n } = MATRIZ;
  if (padrao === 'linha' || padrao === 'coluna')
    return Array.from({ length: n * n }, (_, k) => {
      const a = Math.floor(k / n),
        b = k % n;
      return padrao === 'linha' ? enderecoDe(a, b) : enderecoDe(b, a);
    });
  // Dois blocos que disputam a mesma linha no mapeamento direto.
  if (padrao === 'conflito') return Array.from({ length: 16 }, (_, k) => enderecoDe(k % 2 ? 2 : 0, 0));
  // A volta sempre em A, intercalada com blocos novos do mesmo conjunto: separa LRU de FIFO.
  if (padrao === 'rodizio') {
    const linhas = [0, 1, 0, 2, 0, 3, 0, 4];
    return Array.from({ length: 16 }, (_, k) => enderecoDe(linhas[k % 8], 0));
  }
  throw Error('padrão desconhecido: ' + padrao);
}

export const LATENCIA_ACERTO = nivel('l1').ciclos;
export const PENALIDADE = nivel('ram').ciclos;

/** Executa os `passos` primeiros acessos (só L1 e RAM) e resume o estado. */
export function simularCache({ padrao = 'linha', vias = 1, politica = 'lru', passos = 0 } = {}) {
  const enderecos = tracado(padrao),
    cache = criarCache({ vias, politica }),
    n = Math.max(0, Math.min(enderecos.length, Math.round(passos))),
    historico = [];
  for (let i = 0; i < n; i++) historico.push(cache.acessar(enderecos[i]));
  const acertos = historico.filter((h) => h.acerto).length,
    falhas = n - acertos;
  return {
    cache,
    historico,
    total: enderecos.length,
    passos: n,
    ultimo: historico.at(-1) ?? null,
    acertos,
    falhas,
    taxa: n ? acertos / n : 0,
    // Tempo médio de acesso = acerto + taxa de falha × penalidade.
    medio: n ? LATENCIA_ACERTO + (falhas / n) * PENALIDADE : 0,
  };
}

/* ================= Coerência MESI ================= */

/** Protocolo MESI em barramento com escuta (snooping), sem estado O/F. */
export function criarMesi(nucleos = 2) {
  const caches = Array.from({ length: nucleos }, () => ({ estado: 'I', valor: null }));
  let memoria = 0;
  return {
    caches,
    get memoria() {
      return memoria;
    },
    operar(p, op, valor) {
      const eu = caches[p],
        outros = caches.map((c, i) => ({ c, i })).filter((o) => o.i !== p && o.c.estado !== 'I'),
        antes = eu.estado;
      const passo = { nucleo: p, op, barramento: null, origem: 'própria cache', escreveuMemoria: false };
      // Quem tem a linha modificada grava na memória antes de outro usá-la.
      const despejar = () => {
        for (const { c, i } of outros)
          if (c.estado === 'M') {
            memoria = c.valor;
            passo.escreveuMemoria = true;
            passo.origem = 'P' + i;
          }
      };
      if (op === 'ler') {
        if (antes === 'I') {
          passo.barramento = 'BusRd';
          passo.origem = 'RAM';
          despejar();
          if (outros.length && !passo.escreveuMemoria) passo.origem = 'P' + outros[0].i;
          for (const { c } of outros) c.estado = 'S';
          eu.estado = outros.length ? 'S' : 'E';
          eu.valor = memoria;
        }
      } else {
        if (antes === 'I') {
          passo.barramento = 'BusRdX';
          passo.origem = 'RAM';
          despejar();
          if (outros.length && !passo.escreveuMemoria) passo.origem = 'P' + outros[0].i;
        } else if (antes === 'S') passo.barramento = 'BusUpgr';
        for (const { c } of outros) c.estado = 'I';
        eu.estado = 'M';
        eu.valor = valor;
      }
      passo.invalidou = caches
        .map((c, i) => i)
        .filter((i) => i !== p && caches[i].estado === 'I' && outros.some((o) => o.i === i));
      passo.estados = caches.map((c) => c.estado);
      passo.valores = caches.map((c) => c.valor);
      passo.memoria = memoria;
      return passo;
    },
  };
}

/** Roteiro de aula: dois núcleos usando a mesma variável x. */
export const ROTEIRO_MESI = [
  [0, 'ler'],
  [1, 'ler'],
  [0, 'escrever', 7],
  [1, 'ler'],
  [1, 'escrever', 9],
  [0, 'escrever', 3],
];

export function simularMesi(passos = 0) {
  const m = criarMesi(2),
    n = Math.max(0, Math.min(ROTEIRO_MESI.length, Math.round(passos))),
    historico = ROTEIRO_MESI.slice(0, n).map((op) => m.operar(...op));
  return {
    passos: n,
    historico,
    ultimo: historico.at(-1) ?? null,
    estados: m.caches.map((c) => c.estado),
    valores: m.caches.map((c) => c.valor),
    memoria: m.memoria,
  };
}

/* ================= Memória virtual ================= */

export const PAGINA = 4096;
/** Percurso de 4 níveis (x86-64) no pior caso: cada nível da tabela é um acesso à RAM. */
export const CUSTO = { tlb: 1, percurso: 4 * nivel('ram').ciclos, disco: nivel('ssd').ciclos };

/** Paginação sob demanda com TLB e quadros substituídos por LRU. */
export function criarMemoriaVirtual({ paginas = 8, quadros = 4, entradasTlb = 2, residentes = [], naTlb = [] } = {}) {
  let relogio = 0;
  const tabela = Array.from({ length: paginas }, () => ({ quadro: null, suja: false, uso: 0 }));
  const ocupados = Array.from({ length: quadros }, () => null);
  const tlb = [];
  residentes.forEach((p, q) => {
    tabela[p] = { quadro: q, suja: false, uso: ++relogio };
    ocupados[q] = p;
  });
  const guardar = (pagina) => {
    const entrada = { pagina, quadro: tabela[pagina].quadro, uso: relogio };
    if (tlb.length < entradasTlb) return tlb.push(entrada);
    tlb[tlb.reduce((m, e, i) => (e.uso < tlb[m].uso ? i : m), 0)] = entrada;
  };
  naTlb.forEach((p) => {
    relogio++;
    guardar(p);
  });
  return {
    tabela,
    quadros: ocupados,
    tlb,
    acessar(endereco, escrita = false) {
      const pagina = Math.floor(endereco / PAGINA),
        deslocamento = endereco % PAGINA;
      if (pagina < 0 || pagina >= paginas) throw Error('endereço fora do espaço virtual');
      relogio++;
      const passo = {
        endereco,
        pagina,
        deslocamento,
        escrita,
        acertoTlb: false,
        falta: false,
        vitima: null,
        gravou: false,
      };
      const entrada = tlb.find((e) => e.pagina === pagina);
      let ciclos = CUSTO.tlb;
      if (entrada) {
        passo.acertoTlb = true;
        entrada.uso = relogio;
      } else {
        ciclos += CUSTO.percurso;
        if (tabela[pagina].quadro === null) {
          passo.falta = true;
          let q = ocupados.indexOf(null);
          if (q < 0) {
            q = ocupados.reduce((m, p, i) => (tabela[p].uso < tabela[ocupados[m]].uso ? i : m), 0);
            passo.vitima = ocupados[q];
            if (tabela[passo.vitima].suja) {
              passo.gravou = true;
              ciclos += CUSTO.disco;
            }
            tabela[passo.vitima] = { quadro: null, suja: false, uso: 0 };
            const velha = tlb.findIndex((e) => e.pagina === passo.vitima);
            if (velha >= 0) tlb.splice(velha, 1);
          }
          ocupados[q] = pagina;
          tabela[pagina] = { quadro: q, suja: false, uso: relogio };
          ciclos += CUSTO.disco;
        }
        guardar(pagina);
      }
      tabela[pagina].uso = relogio;
      if (escrita) tabela[pagina].suja = true;
      passo.quadro = tabela[pagina].quadro;
      passo.fisico = passo.quadro * PAGINA + deslocamento;
      passo.ciclos = ciclos;
      return passo;
    },
  };
}

/** Roteiro de aula: acerto na TLB, falha na TLB, falta com quadro livre, falta com substituição e reuso. */
export const ROTEIRO_VIRTUAL = [[0x0010], [0x1020, true], [0x5030], [0x6040], [0x6048]];

export function simularVirtual(passos = 0) {
  const mv = criarMemoriaVirtual({ residentes: [0, 1, 2], naTlb: [0] }),
    n = Math.max(0, Math.min(ROTEIRO_VIRTUAL.length, Math.round(passos))),
    historico = ROTEIRO_VIRTUAL.slice(0, n).map((a) => mv.acessar(...a));
  return { mv, passos: n, historico, ultimo: historico.at(-1) ?? null };
}
