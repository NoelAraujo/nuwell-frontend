/**
 * QR Code gerado no navegador, sem dependência externa.
 *
 * Modo byte e correção de erros L nas versões 1 a 5 (até 106 caracteres, o que
 * cabe no link de entrada da sessão). A matriz devolvida já vem com padrões de
 * função, codewords, correção Reed-Solomon, máscara escolhida por penalidade e
 * informações de formato — pronta para virar SVG.
 */

/** Codewords de dados das versões 1–5 no nível de correção L. */
const DADOS_POR_VERSAO: readonly number[] = [19, 34, 55, 80, 108];
/** Codewords de correção Reed-Solomon das versões 1–5 no nível L (um bloco por versão). */
const CORRECAO_POR_VERSAO: readonly number[] = [7, 10, 15, 20, 26];
/** Centros dos padrões de alinhamento, por versão (a 1 não tem). */
const ALINHAMENTO_POR_VERSAO: readonly (readonly number[])[] = [[], [6, 18], [6, 22], [6, 26], [6, 30]];
const INDICADOR_L = 0b01;
const MASCARA_PADRAO = 0;
const PENALIDADE_N1 = 3;
const PENALIDADE_N2 = 3;
const PENALIDADE_N3 = 40;
const PENALIDADE_N4 = 10;

/** Multiplicação em GF(256) com o polinômio primitivo 0x11D. */
function multiplicar(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z & 0xff;
}

/** Divisor de Reed-Solomon para `grau` codewords de correção. */
function divisorReedSolomon(grau: number): number[] {
  const resultado = new Array<number>(grau).fill(0);
  resultado[grau - 1] = 1;
  let raiz = 1;
  for (let i = 0; i < grau; i++) {
    for (let j = 0; j < resultado.length; j++) {
      resultado[j] = multiplicar(resultado[j]!, raiz);
      if (j + 1 < resultado.length) resultado[j]! ^= resultado[j + 1]!;
    }
    raiz = multiplicar(raiz, 0x02);
  }
  return resultado;
}

/** Resto da divisão dos dados pelo divisor: exatamente os codewords de correção. */
function restoReedSolomon(dados: readonly number[], grau: number): number[] {
  const divisor = divisorReedSolomon(grau);
  const resultado = new Array<number>(divisor.length).fill(0);
  for (const codeword of dados) {
    const fator = codeword ^ resultado.shift()!;
    resultado.push(0);
    divisor.forEach((coeficiente, indice) => {
      resultado[indice]! ^= multiplicar(coeficiente, fator);
    });
  }
  return resultado;
}

/** Bits das informações de formato (15, incluindo o XOR fixo) para a máscara pedida. */
function bitsDeFormato(mascara: number): number {
  const dados = (INDICADOR_L << 3) | mascara;
  let resto = dados;
  for (let i = 0; i < 10; i++) resto = (resto << 1) ^ ((resto >>> 9) * 0x537);
  return ((dados << 10) | resto) ^ 0x5412;
}

/** Matriz só com os padrões de função (achados, sincronização e alinhamento). */
function desenharPadroes(tamanho: number, versao: number): { modulos: (boolean | null)[][]; funcao: boolean[][] } {
  const modulos: (boolean | null)[][] = Array.from({ length: tamanho }, () =>
    new Array<boolean | null>(tamanho).fill(null),
  );
  const funcao: boolean[][] = Array.from({ length: tamanho }, () => new Array<boolean>(tamanho).fill(false));
  const definir = (x: number, y: number, escuro: boolean) => {
    if (x < 0 || y < 0 || x >= tamanho || y >= tamanho) return;
    modulos[y]![x] = escuro;
    funcao[y]![x] = true;
  };
  // Sincronização primeiro: os achados sobrescrevem os trechos que passam por eles.
  for (let i = 0; i < tamanho; i++) {
    definir(6, i, i % 2 === 0);
    definir(i, 6, i % 2 === 0);
  }
  for (const [centroX, centroY] of [
    [3, 3],
    [tamanho - 4, 3],
    [3, tamanho - 4],
  ] as const) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const distancia = Math.max(Math.abs(dx), Math.abs(dy));
        definir(centroX + dx, centroY + dy, distancia !== 2 && distancia !== 4);
      }
    }
  }
  const centros = ALINHAMENTO_POR_VERSAO[versao - 1]!;
  const ultimo = centros.length - 1;
  for (let i = 0; i < centros.length; i++) {
    for (let j = 0; j < centros.length; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === ultimo) || (i === ultimo && j === 0)) continue;
      const centroX = centros[i]!;
      const centroY = centros[j]!;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++)
          definir(centroX + dx, centroY + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    }
  }
  return { modulos, funcao };
}

/** Infiltra os dois conjuntos de informações de formato e o módulo escuro fixo. */
function desenharFormato(modulos: (boolean | null)[][], funcao: boolean[][], mascara: number) {
  const tamanho = modulos.length;
  const bits = bitsDeFormato(mascara);
  const definir = (x: number, y: number, escuro: boolean) => {
    modulos[y]![x] = escuro;
    funcao[y]![x] = true;
  };
  const bit = (indice: number) => ((bits >>> indice) & 1) !== 0;
  for (let i = 0; i <= 5; i++) definir(8, i, bit(i));
  definir(8, 7, bit(6));
  definir(8, 8, bit(7));
  definir(7, 8, bit(8));
  for (let i = 9; i < 15; i++) definir(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) definir(tamanho - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) definir(8, tamanho - 15 + i, bit(i));
  definir(8, tamanho - 8, true);
}

/** Coloca os codewords em zigue-zague da direita para a esquerda, pulando a coluna 6. */
function desenharCodewords(modulos: (boolean | null)[][], funcao: boolean[][], codewords: readonly number[]) {
  const tamanho = modulos.length;
  let indice = 0;
  for (let direita = tamanho - 1; direita >= 1; direita -= 2) {
    if (direita === 6) direita = 5;
    for (let vertical = 0; vertical < tamanho; vertical++) {
      for (let coluna = 0; coluna < 2; coluna++) {
        const x = direita - coluna;
        const subindo = ((direita + 1) & 2) === 0;
        const y = subindo ? tamanho - 1 - vertical : vertical;
        if (!funcao[y]![x] && indice < codewords.length * 8) {
          modulos[y]![x] = ((codewords[indice >>> 3]! >>> (7 - (indice & 7))) & 1) !== 0;
          indice++;
        }
      }
    }
  }
}

/** A condição da máscara, na ordem oficial 0–7. */
function condicaoDaMascara(mascara: number, x: number, y: number): boolean {
  switch (mascara) {
    case 0:
      return (x + y) % 2 === 0;
    case 1:
      return y % 2 === 0;
    case 2:
      return x % 3 === 0;
    case 3:
      return (x + y) % 3 === 0;
    case 4:
      return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
    case 5:
      return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6:
      return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    default:
      return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
  }
}

function aplicarMascara(modulos: (boolean | null)[][], funcao: boolean[][], mascara: number) {
  for (let y = 0; y < modulos.length; y++) {
    for (let x = 0; x < modulos.length; x++) {
      if (funcao[y]![x]) continue;
      if (condicaoDaMascara(mascara, x, y)) modulos[y]![x] = !modulos[y]![x];
    }
  }
}

const PADRAO_ACHADO = [true, false, true, true, true, false, true, false, false, false, false] as const;
const PADRAO_ACHADO_INVERTIDO = [...PADRAO_ACHADO].reverse();

/** Penalidade das quatro regras: equilíbrio entre módulos escuros e claros e padrões que confundem o leitor. */
function penalidade(modulos: boolean[][]): number {
  const tamanho = modulos.length;
  let pontos = 0;
  const contarSequencia = (comprimento: number) => {
    if (comprimento >= 5) pontos += PENALIDADE_N1 + (comprimento - 5);
  };
  for (let y = 0; y < tamanho; y++) {
    let cor = modulos[y]![0]!;
    let comprimento = 1;
    for (let x = 1; x < tamanho; x++) {
      const atual = modulos[y]![x]!;
      if (atual === cor) comprimento++;
      else {
        contarSequencia(comprimento);
        cor = atual;
        comprimento = 1;
      }
    }
    contarSequencia(comprimento);
  }
  for (let x = 0; x < tamanho; x++) {
    let cor = modulos[0]![x]!;
    let comprimento = 1;
    for (let y = 1; y < tamanho; y++) {
      const atual = modulos[y]![x]!;
      if (atual === cor) comprimento++;
      else {
        contarSequencia(comprimento);
        cor = atual;
        comprimento = 1;
      }
    }
    contarSequencia(comprimento);
  }
  for (let y = 0; y < tamanho - 1; y++) {
    for (let x = 0; x < tamanho - 1; x++) {
      const cor = modulos[y]![x]!;
      if (modulos[y]![x + 1] === cor && modulos[y + 1]![x] === cor && modulos[y + 1]![x + 1] === cor) {
        pontos += PENALIDADE_N2;
      }
    }
  }
  const casaPadrao = (ler: (indice: number) => boolean, indice: number, padrao: readonly boolean[]) => {
    for (let i = 0; i < padrao.length; i++) if (ler(indice + i) !== padrao[i]) return false;
    return true;
  };
  const varrer = (ler: (indice: number) => boolean, limite: number) => {
    for (let i = 0; i + PADRAO_ACHADO.length <= limite; i++) {
      if (casaPadrao(ler, i, PADRAO_ACHADO) || casaPadrao(ler, i, PADRAO_ACHADO_INVERTIDO)) pontos += PENALIDADE_N3;
    }
  };
  for (let y = 0; y < tamanho; y++) varrer((indice) => modulos[y]![indice]!, tamanho);
  for (let x = 0; x < tamanho; x++) varrer((indice) => modulos[indice]![x]!, tamanho);
  let escuros = 0;
  for (const linha of modulos) for (const escuro of linha) if (escuro) escuros++;
  const total = tamanho * tamanho;
  pontos += Math.floor(Math.abs(escuros * 20 - total * 10) / total) * PENALIDADE_N4;
  return pontos;
}

function copiar(modulos: readonly (boolean | null)[][]): (boolean | null)[][] {
  return modulos.map((linha) => [...linha]);
}

/** Cache por texto: o mesmo link é redesenhado a cada abertura do popover. */
const CACHE = new Map<string, boolean[][]>();

/**
 * A matriz de módulos do QR Code para `texto` (modo byte, correção L).
 * Lança quando o texto passa da capacidade da versão 5.
 */
export function matrizQr(texto: string): boolean[][] {
  const guardado = CACHE.get(texto);
  if (guardado) return guardado;
  const bytes = new TextEncoder().encode(texto);
  let versao = 0;
  for (let candidata = 1; candidata <= DADOS_POR_VERSAO.length; candidata++) {
    const capacidade = DADOS_POR_VERSAO[candidata - 1]!;
    const necessario = Math.ceil((4 + 8 + bytes.length * 8) / 8);
    if (necessario <= capacidade) {
      versao = candidata;
      break;
    }
  }
  if (!versao) throw new Error('Texto longo demais para o QR Code local.');
  const bits: number[] = [];
  const empurrar = (valor: number, quantidade: number) => {
    for (let i = quantidade - 1; i >= 0; i--) bits.push((valor >>> i) & 1);
  };
  empurrar(0b0100, 4);
  empurrar(bytes.length, 8);
  for (const byte of bytes) empurrar(byte, 8);
  const capacidadeBits = DADOS_POR_VERSAO[versao - 1]! * 8;
  const terminador = Math.min(4, Math.max(0, capacidadeBits - bits.length));
  for (let i = 0; i < terminador; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const codewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let valor = 0;
    for (let j = 0; j < 8; j++) valor = (valor << 1) | bits[i + j]!;
    codewords.push(valor);
  }
  let preenchimento = 0;
  while (codewords.length < DADOS_POR_VERSAO[versao - 1]!) {
    codewords.push(preenchimento++ % 2 === 0 ? 0xec : 0x11);
  }
  const codewordsFinais = [...codewords, ...restoReedSolomon(codewords, CORRECAO_POR_VERSAO[versao - 1]!)];

  const tamanho = 21 + 4 * (versao - 1);
  const { modulos, funcao } = desenharPadroes(tamanho, versao);
  desenharFormato(modulos, funcao, MASCARA_PADRAO);
  desenharCodewords(modulos, funcao, codewordsFinais);
  // Os bits de resto da versão não carregam nada e ficam claros (zero).
  for (let y = 0; y < tamanho; y++) {
    for (let x = 0; x < tamanho; x++) {
      if (!funcao[y]![x] && modulos[y]![x] === null) modulos[y]![x] = false;
    }
  }

  let melhor: boolean[][] | null = null;
  let melhorPontuacao = Number.POSITIVE_INFINITY;
  for (let mascara = 0; mascara < 8; mascara++) {
    const tentativa = copiar(modulos);
    aplicarMascara(tentativa, funcao, mascara);
    desenharFormato(tentativa, funcao, mascara);
    const pontuacao = penalidade(tentativa as boolean[][]);
    if (pontuacao < melhorPontuacao) {
      melhorPontuacao = pontuacao;
      melhor = tentativa as boolean[][];
    }
  }
  if (!melhor) throw new Error('Não foi possível escolher a máscara do QR Code.');
  CACHE.set(texto, melhor);
  return melhor;
}
