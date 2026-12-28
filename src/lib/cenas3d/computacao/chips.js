// Dados e modelos puros dos chips reais (sem DOM/Three). Fontes: docs/COMPUTACAO-FONTES.md.
// Todo número daqui tem fonte lá; o que é hipótese didática está dito no comentário.

/** AMD Ryzen 9 9950X ("Granite Ridge"). */
export const RYZEN = {
  nucleos: 16,
  threads: 32,
  ccds: 2,
  nucleosPorCcd: 8,
  l3PorCcdMB: 32,
  l2PorNucleoMB: 1,
  baseGHz: 4.3,
  turboGHz: 5.7,
  areaCcdMm2: 70.6,
  areaIodMm2: 122,
  ddr5MTs: 5600,
  barramentoBits: 128,
  pcieVias: 28,
  ifLeituraB: 32,
  ifEscritaB: 16,
  dramNs: 70, // medida de terceiro, com DDR5-6000
};

/** Banda de pico da DDR5 em GB/s: transferências/s × bytes por transferência. */
export const bandaDdr5 = () => (RYZEN.ddr5MTs * 1e6 * (RYZEN.barramentoBits / 8)) / 1e9;

/** Núcleo Zen 5 (AMD, Hot Chips 2024). */
export const ZEN5 = {
  l1iKB: 32,
  uopCache: '6K',
  despacho: 8,
  alu: 6,
  agu: 4,
  pipesFp: 4,
  regsInt: 240,
  regsVet: 384,
  rob: 448,
  l1dKB: 48,
  l1dCiclos: 4,
  l2Ciclos: 14,
  faddCiclos: 2,
};

/** NVIDIA AD102 completo e a versão vendida como GeForce RTX 4090. */
export const AD102 = {
  completa: { gpcs: 12, tpcs: 72, l2MB: 96 },
  rtx4090: { gpcs: 11, tpcs: 64, l2MB: 72 },
};
export const SM = {
  particoes: 4,
  fp32: 128,
  tensor: 4,
  rt: 1,
  tex: 4,
  regsKB: 256,
  l1KB: 128,
  threadsPorWarp: 32,
};
export const totaisGpu = (versao) => {
  const c = AD102[versao] || AD102.completa;
  const sms = c.tpcs * 2;
  return { ...c, sms, cuda: sms * SM.fp32 };
};

/** TPCs ligados em cada um dos 12 GPCs. Quais ficam desligados varia: a posição é esquemática. */
export function tpcsPorGpc(versao) {
  return versao === 'rtx4090' ? [6, 6, 6, 6, 6, 5, 6, 6, 6, 6, 5, 0] : Array(12).fill(6);
}

/**
 * Caminho de uma instrução pelo Zen 5, na ordem lógica. `ciclos` só aparece onde a AMD publica a latência;
 * os passos do front-end não são contagem de ciclos.
 */
export function caminhoZen5(instrucao = 'soma', via = 'uop') {
  const fp = instrucao === 'vetor';
  const frente =
    via === 'decod'
      ? [
          ['l1i', 'Busca no L1I', 'Os bytes x86 saem do cache de instruções de 32 KB.'],
          ['decod', 'Decodificação', 'Dois decodificadores de 4 instruções traduzem x86 em micro-ops.'],
        ]
      : [['uop', 'Cache de micro-ops', 'Já decodificada: pula o decodificador (até 2 × 6 por ciclo).']];
  const meio = fp
    ? [
        ['renfp', 'Renomeação vetorial', 'O destino zmm0 ganha um registrador físico de 512 bits.'],
        ['escfp', 'Escalonador FP', 'Espera zmm1 e zmm2 ficarem prontos.'],
        ['fpu', 'Soma vetorial', '16 somas de 32 bits de uma vez: FADD em 2 ciclos.', ZEN5.faddCiclos],
      ]
    : [
        ['renint', 'Renomeação', 'rax ganha um registrador físico novo: some a falsa dependência.'],
        ['escint', 'Escalonador inteiro', 'A micro-op espera operandos e uma unidade livre.'],
        ['agu', 'Endereço (AGU)', 'Uma das 4 AGUs calcula o endereço apontado por rsi.'],
        ['lsq', 'Fila de load/store', 'O load entra na fila que mantém a ordem da memória.'],
        ['l1d', 'Leitura no L1D', 'Acerto no cache de dados: 4 ciclos.', ZEN5.l1dCiclos],
        ['alu', 'Soma (ALU)', 'Uma das 6 ALUs soma o valor lido a rax: 1 ciclo.', 1],
      ];
  return [
    ['prev', 'Previsão de desvios', 'Decide de onde buscar antes de saber o resultado dos desvios.'],
    ...frente,
    ['desp', 'Despacho', 'Até 8 micro-ops por ciclo seguem para os dois lados do núcleo.'],
    ...meio,
    ['rob', 'Retirada em ordem', 'O resultado só vira oficial na ordem do programa (fila de 448).'],
  ].map(([bloco, nome, texto, ciclos]) => ({ bloco, nome, texto, ciclos }));
}

/** Onde o dado foi encontrado: trecho percorrido no CCD e custo publicado. */
export const ACESSOS = {
  l1: { nome: 'L1D', ate: 1, custo: '4 ciclos' },
  l2: { nome: 'L2', ate: 2, custo: '14 ciclos' },
  l3: { nome: 'L3', ate: 3, custo: 'dezenas de ciclos' },
  dram: { nome: 'DRAM', ate: 4, custo: '≈ 70 ns (≈ 400 ciclos a 5,7 GHz)' },
};

/** Programa do exemplo no CVA6: a soma depende do load; a subtração não depende de ninguém. */
export const PROGRAMA_CVA6 = [
  { texto: 'ld  x5, 0(x10)', curto: 'ld', escreve: 'x5', le: ['x10'], ex: 3 },
  { texto: 'add x6, x5, x7', curto: 'add', escreve: 'x6', le: ['x5', 'x7'], ex: 1 },
  { texto: 'sub x8, x9, x7', curto: 'sub', escreve: 'x8', le: ['x9', 'x7'], ex: 1 },
];
export const ESTAGIOS_CVA6 = ['PC', 'IF', 'ID', 'Issue', 'EX', 'Commit'];

/**
 * Modelo didático do pipeline do CVA6: emissão única e em ordem, load de 3 ciclos (acerto no cache de dados),
 * resultado adiantado ao terminar o EX, um commit por ciclo, sem faltas nem desvios.
 * Devolve, para cada ciclo, onde está cada instrução e se ela está parada.
 */
export function simularCva6(programa = PROGRAMA_CVA6) {
  const tempos = programa.map(() => ({}));
  const pronto = {};
  let emissaoAnterior = 0,
    commitAnterior = 0;
  programa.forEach((ins, i) => {
    const t = tempos[i];
    t.PC = i ? tempos[i - 1].IF : 1;
    t.IF = Math.max(t.PC + 1, i ? tempos[i - 1].ID : 0);
    t.ID = Math.max(t.IF + 1, i ? tempos[i - 1].Issue : 0);
    t.Issue = Math.max(t.ID + 1, i ? tempos[i - 1].EX : 0);
    // Sai do Issue quando os operandos existem e a anterior já saiu.
    const operandos = Math.max(0, ...ins.le.map((r) => pronto[r] || 0));
    t.EX = Math.max(t.Issue + 1, operandos, emissaoAnterior + 1);
    emissaoAnterior = t.EX;
    pronto[ins.escreve] = t.EX + ins.ex;
    t.Commit = Math.max(t.EX + ins.ex, commitAnterior + 1);
    commitAnterior = t.Commit;
  });
  const total = commitAnterior;
  return Array.from({ length: total }, (_, k) => {
    const ciclo = k + 1;
    return tempos.map((t, i) => {
      if (ciclo < t.PC || ciclo > t.Commit) return null;
      let e = 0;
      while (e < 5 && ciclo >= t[ESTAGIOS_CVA6[e + 1]]) e++;
      const nome = ESTAGIOS_CVA6[e];
      const desde = t[nome];
      const util = nome === 'EX' ? programa[i].ex : 1;
      return { estagio: e, parado: ciclo - desde >= util };
    });
  });
}

/** Passos de um warp no SM (modelo didático: 32 threads em um caminho de 16 faixas levam 2 ciclos). */
export const PASSOS_WARP = [
  { nome: 'Escolhe o warp', texto: 'O escalonador pega um warp pronto: 32 threads, a mesma instrução.', faixa: null },
  { nome: 'Lê registradores', texto: 'Os operandos saem do banco de 64 KB desta partição.', faixa: null },
  { nome: 'Threads 0 a 15', texto: 'Primeira metade do warp nas 16 unidades FP32.', faixa: 0 },
  { nome: 'Threads 16 a 31', texto: 'Segunda metade no ciclo seguinte, nas mesmas 16 unidades.', faixa: 1 },
  { nome: 'Acesso à memória', texto: 'O próximo load passa pelas unidades LSU até o L1 e espera.', faixa: null },
  { nome: 'Troca de warp', texto: 'Enquanto um espera a memória, outro warp é emitido.', faixa: null },
];
