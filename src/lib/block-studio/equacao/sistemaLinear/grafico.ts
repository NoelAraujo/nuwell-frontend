/**
 * Método gráfico: cada equação vira uma reta (2 incógnitas) ou um plano (3). A solução é a
 * interseção de todas. Aqui ficam a geometria, a classificação do sistema e os passos
 * (eixos → uma equação por vez → interseção). O desenho em SVG está em `graficoSvg.ts`.
 * Puro: sem DOM e sem Svelte.
 */
import { formatarFracao, numeroLatex, quaseZero } from './formatacao.ts';

export type Vetor3 = [number, number, number];
export type ClasseSistema = 'unica' | 'nenhuma' | 'infinita';

export interface InfoSistema {
  incognitas: number;
  postoA: number;
  postoAumentada: number;
  classe: ClasseSistema;
  /** Dimensão do conjunto de soluções (0 = ponto, 1 = reta, 2 = plano). */
  dimensao: number;
  /** O ponto da solução única, se houver. */
  ponto: number[] | null;
}

export interface PassoGrafico {
  tipo: 'eixos' | 'equacao' | 'reta12' | 'intersecao';
  /** Quantas equações já estão desenhadas. */
  k: number;
  /** A equação que acabou de entrar (−1 = nenhuma). */
  atual: number;
  selo: string;
  latex: string;
  texto: string;
}

export interface ResultadoGrafico {
  passos: PassoGrafico[];
  /** Por que o gráfico não se aplica (≠ 2 ou 3 incógnitas, equações demais). */
  aviso: string;
  info: InfoSistema | null;
  /** Meia-largura dos eixos. */
  limite: number;
  incognitas: number;
  aumentada: number[][];
}

export const NOMES_EIXOS = ['x', 'y', 'z'] as const;

// ───────── álgebra vetorial ─────────
const dot = (a: Vetor3, b: Vetor3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vetor3, b: Vetor3): Vetor3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const sub = (a: Vetor3, b: Vetor3): Vetor3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const soma = (a: Vetor3, b: Vetor3): Vetor3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const escala = (a: Vetor3, k: number): Vetor3 => [a[0] * k, a[1] * k, a[2] * k];
const norma = (a: Vetor3): number => Math.sqrt(dot(a, a));
export { dot };

// ───────── classificação ─────────
/** Posto (rank) por eliminação com tolerância. */
export function postoDe(m: number[][]): number {
  const a = m.map((l) => [...l]);
  const linhas = a.length;
  const colunas = a[0]?.length ?? 0;
  let r = 0;
  for (let c = 0; c < colunas && r < linhas; c += 1) {
    let p = r;
    for (let i = r + 1; i < linhas; i += 1) if (Math.abs(a[i]![c]!) > Math.abs(a[p]![c]!)) p = i;
    if (Math.abs(a[p]![c]!) < 1e-10) continue;
    [a[r], a[p]] = [a[p]!, a[r]!];
    for (let i = r + 1; i < linhas; i += 1) {
      const f = a[i]![c]! / a[r]![c]!;
      for (let k = c; k < colunas; k += 1) a[i]![k]! -= f * a[r]![k]!;
    }
    r += 1;
  }
  return r;
}

/** Quantas soluções o sistema tem. `solucaoUnica` vem do motor (Gauss) quando existe. */
export function classificar(aumentada: number[][], solucaoUnica: number[] | null): InfoSistema {
  const nv = (aumentada[0]?.length ?? 1) - 1;
  const postoA = postoDe(aumentada.map((l) => l.slice(0, nv)));
  const postoAumentada = postoDe(aumentada);
  const classe: ClasseSistema = postoA < postoAumentada ? 'nenhuma' : postoA === nv ? 'unica' : 'infinita';
  return {
    incognitas: nv,
    postoA,
    postoAumentada,
    classe,
    dimensao: nv - postoA,
    ponto: classe === 'unica' ? solucaoUnica : null,
  };
}

// ───────── escalas bonitas ─────────
/** Menor valor "bonito" ≥ x (para o limite dos eixos). */
export function arredondarAcima(x: number): number {
  const e = 10 ** Math.floor(Math.log10(x));
  const f = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((c) => c * e >= x - 1e-12) ?? 10;
  return f * e;
}
/** Passo "bonito" da grade (1, 2 ou 5 × 10^k) perto de x. */
export function passoDaGrade(x: number): number {
  const e = 10 ** Math.floor(Math.log10(x));
  const f = x / e;
  return (f <= 1.5 ? 1 : f <= 3.5 ? 2 : f <= 7 ? 5 : 10) * e;
}
/** Meia-largura dos eixos: cobre as interseções com os eixos e a solução, com folga. */
export function limiteDosEixos(aumentada: number[][], ponto: number[] | null): number {
  const nv = (aumentada[0]?.length ?? 1) - 1;
  const valores = [3];
  if (nv === 3 && ponto) return arredondarAcima(Math.max(3, ...ponto.map(Math.abs)) * 1.8); // 3D: eixos curtos, perto da solução
  for (const linha of aumentada)
    for (let i = 0; i < nv; i += 1) if (!quaseZero(linha[i]!)) valores.push(Math.abs(linha[nv]! / linha[i]!));
  if (ponto) for (const v of ponto) valores.push(Math.abs(v));
  return arredondarAcima(Math.min(Math.max(...valores.filter(Number.isFinite)) * 1.3, 1000));
}

// ───────── geometria 3D (cubo [-R,R]³) ─────────
export function arestasDoCubo(R: number): Array<[Vetor3, Vetor3]> {
  const cantos: Vetor3[] = [];
  for (const x of [-R, R]) for (const y of [-R, R]) for (const z of [-R, R]) cantos.push([x, y, z]);
  const arestas: Array<[Vetor3, Vetor3]> = [];
  for (let i = 0; i < 8; i += 1) {
    for (let j = i + 1; j < 8; j += 1) {
      const diferentes = [0, 1, 2].filter((k) => cantos[i]![k] !== cantos[j]![k]).length;
      if (diferentes === 1) arestas.push([cantos[i]!, cantos[j]!]);
    }
  }
  return arestas;
}

/** O polígono em que o plano n·p = d corta o cubo (vazio se não o corta em ≥ 3 pontos). */
export function poligonoDoPlano(n: Vetor3, d: number, R: number): Vetor3[] {
  const tol = 1e-9 * Math.max(1, R);
  const pontos: Vetor3[] = [];
  const adicionar = (p: Vetor3): void => {
    if (!pontos.some((q) => norma(sub(p, q)) < tol)) pontos.push(p);
  };
  for (const [p, q] of arestasDoCubo(R)) {
    const fp = dot(n, p) - d;
    const fq = dot(n, q) - d;
    if (Math.abs(fp) < tol) adicionar(p);
    if (Math.abs(fq) < tol) adicionar(q);
    if ((fp < -tol && fq > tol) || (fp > tol && fq < -tol)) adicionar(soma(p, escala(sub(q, p), fp / (fp - fq))));
  }
  if (pontos.length < 3) return [];
  const nn = escala(n, 1 / norma(n));
  const centro = escala(pontos.reduce(soma, [0, 0, 0] as Vetor3), 1 / pontos.length);
  const e1 = ((): Vetor3 => {
    const v = cross(nn, Math.abs(nn[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]);
    return escala(v, 1 / norma(v));
  })();
  const e2 = cross(nn, e1);
  const angulo = (p: Vetor3): number => Math.atan2(dot(sub(p, centro), e2), dot(sub(p, centro), e1));
  return pontos.sort((a, b) => angulo(a) - angulo(b));
}

/** A reta em que dois planos se cortam, recortada no cubo: [p, q] ou `null` (paralelos / fora do cubo). */
export function retaDeInterseccao(n1: Vetor3, d1: number, n2: Vetor3, d2: number, R: number): [Vetor3, Vetor3] | null {
  const dir = cross(n1, n2);
  const dd = dot(dir, dir);
  if (dd < 1e-12) return null;
  const p0 = escala(cross(sub(escala(n2, d1), escala(n1, d2)), dir), 1 / dd);
  let tMin = -Infinity;
  let tMax = Infinity;
  for (let k = 0; k < 3; k += 1) {
    if (Math.abs(dir[k]!) > 1e-12) {
      const a = (-R - p0[k]!) / dir[k]!;
      const b = (R - p0[k]!) / dir[k]!;
      tMin = Math.max(tMin, Math.min(a, b));
      tMax = Math.min(tMax, Math.max(a, b));
    } else if (Math.abs(p0[k]!) > R + 1e-9) return null;
  }
  return tMin > tMax ? null : [soma(p0, escala(dir, tMin)), soma(p0, escala(dir, tMax))];
}

/** Projeção ortográfica com giro (`az`) e inclinação (`el`), em graus. Profundidade maior = mais longe. */
export function projetar(p: Vetor3, az: number, el: number): { sx: number; sy: number; prof: number } {
  const A = (az * Math.PI) / 180;
  const E = (el * Math.PI) / 180;
  const x1 = p[0] * Math.cos(A) - p[1] * Math.sin(A);
  const y1 = p[0] * Math.sin(A) + p[1] * Math.cos(A);
  return { sx: x1, sy: -(y1 * Math.sin(E) + p[2] * Math.cos(E)), prof: y1 * Math.cos(E) - p[2] * Math.sin(E) };
}

// ───────── textos ─────────
/** A equação como texto (`2x + y - z = 8`) ou LaTeX. */
export function equacaoTexto(linha: number[], latex = false): string {
  const nv = linha.length - 1;
  const fc = (v: number): string => (latex ? numeroLatex(v) : formatarFracao(v));
  let t = '';
  for (let i = 0; i < nv; i += 1) {
    const a = linha[i]!;
    if (quaseZero(a)) continue;
    const modulo = quaseZero(Math.abs(a) - 1) ? '' : fc(Math.abs(a));
    t += (t === '' ? (a < 0 ? '-' : '') : a < 0 ? ' - ' : ' + ') + modulo + NOMES_EIXOS[i];
  }
  return `${t || '0'} = ${fc(linha[nv]!)}`;
}

/** y = m·x + q em LaTeX (omite o que é zero). */
function retaLatex(m: number, q: number): string {
  const mx = quaseZero(m) ? '' : quaseZero(Math.abs(m) - 1) ? (m < 0 ? '-x' : 'x') : `${numeroLatex(m)}x`;
  if (!mx) return `y = ${numeroLatex(q)}`;
  if (quaseZero(q)) return `y = ${mx}`;
  return `y = ${mx} ${q < 0 ? '-' : '+'} ${numeroLatex(Math.abs(q))}`;
}
const pontoLatex = (p: number[]): string => `(${p.map(numeroLatex).join(',\\,')})`;
const sistemaLatex = (aumentada: number[][]): string =>
  `\\begin{cases} ${aumentada.map((l) => equacaoTexto(l, true)).join(' \\\\ ')} \\end{cases}`;
const paralelas = (l1: number[], l2: number[]): boolean => {
  const tres = (l: number[]): Vetor3 => [l[0]!, l[1]!, l.length - 1 >= 3 ? l[2]! : 0];
  return norma(cross(tres(l1), tres(l2))) < 1e-9;
};

/** Os passos do gráfico: eixos → uma equação por vez (→ reta dos 2 primeiros planos) → interseção. */
export function montarGrafico(aumentada: number[][], solucaoUnica: number[] | null): ResultadoGrafico {
  const nv = (aumentada[0]?.length ?? 1) - 1;
  const m = aumentada.length;
  const vazio: ResultadoGrafico = { passos: [], aviso: '', info: null, limite: 3, incognitas: nv, aumentada };
  if (nv < 2 || nv > 3)
    return {
      ...vazio,
      aviso: `O método gráfico só se aplica a sistemas com 2 ou 3 incógnitas (retas no plano, planos no espaço). O seu tem ${nv}.`,
    };
  if (m > 6) return { ...vazio, aviso: `O gráfico mostra até 6 equações. O seu tem ${m}.` };

  const info = classificar(aumentada, solucaoUnica);
  const limite = limiteDosEixos(aumentada, info.ponto);
  const objeto = nv === 2 ? 'reta' : 'plano';
  const normal = (i: number): Vetor3 => [aumentada[i]![0]!, aumentada[i]![1]!, nv === 3 ? aumentada[i]![2]! : 0];

  const passos: PassoGrafico[] = [
    {
      tipo: 'eixos',
      k: 0,
      atual: -1,
      selo: 'Eixos',
      latex: `\\text{Cada equação é ${nv === 2 ? 'uma reta no plano' : 'um plano no espaço'}.}\\quad \\text{A solução é onde ${nv === 2 ? 'as retas se cruzam' : 'os planos se cruzam'}.}`,
      texto:
        nv === 2
          ? 'Cada equação é uma reta no plano: ela reúne todos os pontos (x, y) que a satisfazem. A solução é o ponto onde as retas se cruzam.'
          : 'Cada equação é um plano no espaço (uma superfície reta, como uma folha de papel). A solução é o ponto onde os planos se cruzam. Arraste o gráfico para girar.',
    },
  ];

  aumentada.forEach((linha, i) => {
    let latex: string;
    const degenerada = nv === 2 && quaseZero(linha[0]!) && quaseZero(linha[1]!);
    if (nv === 2) {
      const [a, b, c] = linha as [number, number, number];
      if (degenerada)
        latex = `${equacaoTexto(linha, true)} ;\\Rightarrow; \\text{${quaseZero(c) ? 'vale para todo ponto' : 'impossível: nenhum ponto serve'}}`;
      else {
        const reduzida = !quaseZero(b) ? retaLatex(-a / b, c / b) : `x = ${numeroLatex(c / a)}`;
        const eixos = [
          !quaseZero(a) ? `(${numeroLatex(c / a)},\\,0)` : null,
          !quaseZero(b) ? `(0,\\,${numeroLatex(c / b)})` : null,
        ].filter(Boolean);
        latex = `\\begin{aligned} ${equacaoTexto(linha, true)} \\\\ ${reduzida} \\\\ \\text{cruza os eixos em } &${eixos.join(' \\text{ e } ')} \\end{aligned}`;
      }
    } else {
      const cortes = [0, 1, 2]
        .filter((k) => !quaseZero(linha[k]!))
        .map((k) => {
          const p: number[] = [0, 0, 0];
          p[k] = linha[3]! / linha[k]!;
          return pontoLatex(p);
        });
      latex = `\\begin{aligned} ${equacaoTexto(linha, true)} \\\\ \\text{cruza os eixos em } &${cortes.join(', ') || '\\text{(nenhum)}'} \\end{aligned}`;
    }
    passos.push({
      tipo: 'equacao',
      k: i + 1,
      atual: i,
      selo: `${objeto === 'reta' ? 'Reta' : 'Plano'} ${i + 1}/${m}`,
      latex,
      texto: degenerada
        ? 'Esta equação não define uma reta.'
        : `${nv === 2 ? `A reta ${i + 1} reúne todos os pontos (x, y)` : `O plano ${i + 1} reúne todos os pontos (x, y, z)`} que satisfazem ${equacaoTexto(linha)}. As bolinhas mostram onde ${nv === 2 ? 'ela cruza' : 'ele corta'} os eixos.`,
    });
    if (nv === 3 && i === 1 && norma(cross(normal(0), normal(1))) > 1e-9) {
      const direcao = cross(normal(0), normal(1));
      passos.push({
        tipo: 'reta12',
        k: 2,
        atual: -1,
        selo: 'Interseção dos planos 1 e 2',
        latex: `\\begin{aligned} \\vec d &= \\vec n_1 \\times \\vec n_2 = ${pontoLatex(direcao)} \\\\ \\pi_1 \\cap \\pi_2 &= \\text{uma reta, com direção } \\vec d \\end{aligned}`,
        texto:
          'Dois planos que não são paralelos se cruzam numa reta (a linha tracejada). Se o sistema tiver solução, ela está sobre essa reta.',
      });
    }
  });

  let latexFinal: string;
  let textoFinal: string;
  if (info.classe === 'unica' && info.ponto) {
    latexFinal = `${sistemaLatex(aumentada)} ;\\Rightarrow; (${NOMES_EIXOS.slice(0, nv).join(',\\,')}) = ${pontoLatex(info.ponto)}`;
    textoFinal =
      nv === 2
        ? 'O ponto onde todas as retas se cruzam é a solução. As linhas pontilhadas mostram o x e o y dele. Verificação em cada equação:'
        : 'O ponto onde todos os planos se cruzam é a solução. Para ler as coordenadas, siga o caminho pontilhado a partir da origem: primeiro x, depois y, depois z. Verificação em cada equação:';
  } else if (info.classe === 'nenhuma') {
    let par: [number, number] | null = null;
    for (let i = 0; i < m && !par; i += 1)
      for (let j = i + 1; j < m && !par; j += 1) if (paralelas(aumentada[i]!, aumentada[j]!)) par = [i + 1, j + 1];
    latexFinal = `${sistemaLatex(aumentada)} ;\\Rightarrow; \\text{sem solução}`;
    textoFinal = par
      ? nv === 2
        ? `As retas ${par[0]} e ${par[1]} são paralelas: nunca se cruzam.`
        : `Os planos ${par[0]} e ${par[1]} são paralelos: nunca se cruzam.`
      : nv === 2
        ? 'As retas não têm nenhum ponto em comum.'
        : 'Os planos não têm nenhum ponto em comum.';
  } else {
    latexFinal = `${sistemaLatex(aumentada)} ;\\Rightarrow; \\text{infinitas soluções}`;
    textoFinal =
      nv === 2
        ? 'As retas coincidem: todo ponto da reta é solução.'
        : info.dimensao === 1
          ? 'Os planos se cortam numa reta: todo ponto dela é solução.'
          : 'Os planos coincidem: todo ponto do plano é solução.';
  }
  passos.push({ tipo: 'intersecao', k: m, atual: -1, selo: 'Interseção', latex: latexFinal, texto: textoFinal });
  return { passos, aviso: '', info, limite, incognitas: nv, aumentada };
}

/** `2·2 + 3·1 = 7` — a equação com o ponto substituído. */
export function verificacaoTexto(linha: number[], ponto: number[], fmt: (v: number) => string): string {
  const nv = linha.length - 1;
  const par = (v: number): string => (v < 0 ? `(${fmt(v)})` : fmt(v));
  const termos: string[] = [];
  for (let i = 0; i < nv; i += 1) if (!quaseZero(linha[i]!)) termos.push(`${par(linha[i]!)}·${par(ponto[i]!)}`);
  return `${termos.join(' + ') || '0'} = ${fmt(linha[nv]!)}`;
}
