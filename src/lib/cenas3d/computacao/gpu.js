/**
 * Modelos puros da GPU (sem DOM nem Three): escalonador de warps, divergência, transações de memória,
 * teto de largura de banda (roofline) e o mesmo trabalho na CPU e na GPU.
 *
 * Fontes dos números (documentação pública da NVIDIA):
 * - H100 SXM5, página do produto: 67 TFLOPS em FP32 e 3,35 TB/s. https://www.nvidia.com/en-us/data-center/h100/
 * - "NVIDIA Hopper Architecture In-Depth": 132 SMs, 128 núcleos FP32 por SM, PCIe Gen5 de 64 GB/s por sentido.
 *   https://developer.nvidia.com/blog/nvidia-hopper-architecture-in-depth/
 * - CUDA Programming Guide, tabela de capacidades 9.0: 64 warps e 2048 threads residentes por SM; warp de 32
 *   threads; memória global em transações de 32 bytes.
 *   https://docs.nvidia.com/cuda/cuda-programming-guide/05-appendices/compute-capabilities.html
 *   https://docs.nvidia.com/cuda/cuda-programming-guide/02-basics/writing-cuda-kernels.html
 * - Apresentação "CUDA Programming and Optimization" (NVIDIA): 4 escalonadores de warp por SM.
 *   https://developer.nvidia.com/blog/wp-content/uploads/2024/08/CUDA-Programming-and-Optimization.pdf
 *
 * Latências, o processador de comparação e o custo de lançamento são hipóteses didáticas, não medições.
 */

/** NVIDIA H100 SXM5. */
export const H100 = Object.freeze({
  sms: 132,
  nucleosPorSM: 128,
  warpsPorSM: 64,
  threadsPorWarp: 32,
  escalonadoresPorSM: 4,
  tflops: 67,
  bandaGBs: 3350,
  pcieGBs: 64,
});

/** CPU hipotética de mesa: 8 núcleos, 3,5 GHz, 32 FLOP FP32 por ciclo cada; DDR5-4800 em dois canais. */
export const CPU = Object.freeze({
  nucleos: 8,
  ghz: 3.5,
  flopPorCiclo: 32,
  tflops: (8 * 3.5 * 32) / 1000,
  bandaGBs: (4800e6 * 8 * 2) / 1e9,
});

/** Custo fixo, suposto, para lançar um kernel e sincronizar. */
export const LANCAMENTO_S = 10e-6;

export const totais = () => ({
  nucleos: H100.sms * H100.nucleosPorSM,
  warps: H100.sms * H100.warpsPorSM,
  threads: H100.sms * H100.warpsPorSM * H100.threadsPorWarp,
});

/* ---------------------------------------------------------------- escalonador */

/**
 * Um escalonador com `warps` warps. Cada warp repete: `calculo` instruções (uma por ciclo) e uma leitura da
 * memória que leva `latencia` ciclos. Só um warp emite por ciclo; o escalonador fica no mesmo warp até ele
 * pedir memória e depois passa ao próximo pronto, em rodízio.
 * Devolve `emitiu[t]` (warp ou -1) e `estados[w][t]`: 'exec', 'mem' (esperando dado) ou 'pronto' (na fila).
 */
export function escalonar({ warps = 1, calculo = 4, latencia = 20, ciclos = 48 } = {}) {
  const w = Array.from({ length: warps }, () => ({ resta: calculo, pronto: 0 }));
  const emitiu = [],
    estados = w.map(() => []);
  let atual = -1,
    ultimo = warps - 1;
  for (let t = 0; t < ciclos; t++) {
    if (atual < 0)
      for (let i = 1; i <= warps; i++) {
        const c = (ultimo + i) % warps;
        if (w[c].pronto <= t) {
          atual = c;
          break;
        }
      }
    emitiu.push(atual);
    w.forEach((x, i) => estados[i].push(i === atual ? 'exec' : x.pronto > t ? 'mem' : 'pronto'));
    if (atual >= 0 && --w[atual].resta === 0) {
      w[atual] = { resta: calculo, pronto: t + 1 + latencia };
      ultimo = atual;
      atual = -1;
    }
  }
  return { emitiu, estados };
}

/** Fração dos ciclos com instrução emitida, em regime (descarta o começo). */
export function ocupacao({ warps, calculo = 4, latencia = 20 }) {
  const periodo = Math.max(calculo + latencia, warps * calculo);
  const inicio = 4 * periodo,
    ciclos = inicio + 4 * periodo;
  const { emitiu } = escalonar({ warps, calculo, latencia, ciclos });
  return emitiu.slice(inicio).filter((x) => x >= 0).length / (ciclos - inicio);
}

/** Menor número de warps que esconde toda a latência. */
export const warpsParaEncher = (calculo, latencia) => Math.ceil((calculo + latencia) / calculo);

/* ---------------------------------------------------------------- divergência */

/** Quais das 32 threads entram no `else` em cada padrão. */
export const NO_ELSE = {
  todos: () => false,
  uma: (i) => i === 17,
  metade: (i) => i % 2 === 1,
  todas_else: () => true,
};

/**
 * Execução SIMT de `if (c) { a instruções } else { b instruções }` por um warp. Uma instrução por ciclo para o
 * warp todo; as threads fora do caminho ficam mascaradas. Há uma instrução antes (a condição) e uma depois.
 */
export function divergencia({ padrao = 'uma', a = 4, b = 4 } = {}) {
  const outro = Array.from({ length: 32 }, (_, i) => NO_ELSE[padrao](i));
  const todos = outro.map(() => true);
  const passos = [{ tipo: 'cond', mascara: todos }];
  const seSim = outro.map((x) => !x);
  if (seSim.some(Boolean)) for (let i = 0; i < a; i++) passos.push({ tipo: 'if', mascara: seSim });
  if (outro.some(Boolean)) for (let i = 0; i < b; i++) passos.push({ tipo: 'else', mascara: outro });
  passos.push({ tipo: 'fim', mascara: todos });
  const uteis = passos.reduce((s, p) => s + p.mascara.filter(Boolean).length, 0);
  return { outro, passos, ciclos: passos.length, eficiencia: uteis / (32 * passos.length) };
}

/* ---------------------------------------------------------------- memória */

/**
 * Um warp lê um float (4 B) por thread. `passo` é a distância, em floats, entre os endereços de threads
 * vizinhas; no modo aleatório cada thread cai em um ponto qualquer de um vetor de 1 M floats (semente fixa).
 * Devolve os setores de 32 B tocados: cada um é uma transação.
 */
export function acessos({ modo = 'passo', passo = 1 } = {}) {
  let semente = 12345;
  const sorteio = () => (semente = (semente * 16807) % 2147483647);
  const enderecos = Array.from(
    { length: 32 },
    (_, i) => 4 * (modo === 'aleatorio' ? sorteio() % (1 << 20) : i * passo),
  );
  const setores = new Map();
  enderecos.forEach((e, thread) => {
    const base = Math.floor(e / 32) * 32;
    if (!setores.has(base)) setores.set(base, new Array(8).fill(-1));
    setores.get(base)[(e - base) / 4] = thread;
  });
  const transacoes = setores.size,
    eficiencia = (32 * 4) / (transacoes * 32);
  return {
    enderecos,
    setores: [...setores].sort((x, y) => x[0] - y[0]).map(([base, palavras]) => ({ base, palavras })),
    transacoes,
    eficiencia,
    /** Teto de dados úteis na H100 se todo acesso seguir este padrão. */
    bandaUtilGBs: H100.bandaGBs * eficiencia,
  };
}

/* ---------------------------------------------------------------- banda */

/** Roofline: TFLOPS atingíveis com `intensidade` em FLOP por byte lido ou escrito. */
export const teto = (maquina, intensidade) => Math.min(maquina.tflops, (intensidade * maquina.bandaGBs) / 1000);
export const joelho = (maquina) => (maquina.tflops * 1000) / maquina.bandaGBs;

/** Tarefas de exemplo, em FLOP por byte trocado com a memória (limite inferior do tráfego, sem cache). */
export const TAREFAS = {
  saxpy: { nome: 'SAXPY  y = a·x + y', intensidade: 2 / 12 },
  estencil: { nome: 'Estêncil de 7 pontos', intensidade: 13 / 8 },
  matriz: { nome: 'Matriz × matriz, n = 1024', intensidade: 1024 / 6 },
};

/* ---------------------------------------------------------------- CPU × GPU */

/**
 * SAXPY em FP32 com `n` elementos, repetido `vezes`. Por elemento e por vez: 2 FLOP e 12 B na memória.
 * Com `copiar`, x e y vão pela PCIe uma vez e y volta (12 B por elemento no total).
 */
export function corrida({ n = 1e6, copiar = true, vezes = 1 } = {}) {
  const passada = (m) => Math.max((2 * n) / (m.tflops * 1e12), (12 * n) / (m.bandaGBs * 1e9));
  const cpu = vezes * passada(CPU);
  const gpu = {
    lancamento: vezes * LANCAMENTO_S,
    copia: copiar ? (12 * n) / (H100.pcieGBs * 1e9) : 0,
    calculo: vezes * passada(H100),
  };
  gpu.total = gpu.lancamento + gpu.copia + gpu.calculo;
  return { cpu, gpu, ganho: cpu / gpu.total };
}

/** Tempo legível, com vírgula decimal. */
export function tempo(s) {
  const [v, u] = s >= 1 ? [s, 's'] : s >= 1e-3 ? [s * 1e3, 'ms'] : s >= 1e-6 ? [s * 1e6, 'µs'] : [s * 1e9, 'ns'];
  return Number(v.toPrecision(3)).toLocaleString('pt-BR') + ' ' + u;
}
