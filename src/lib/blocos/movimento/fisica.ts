/**
 * Cinemática contínua do bloco `movimento`, em metros, segundos e radianos (y para cima).
 * O desenho pergunta "onde está o corpo no instante t?"; nada aqui conhece pixels nem passos.
 */
import type { DadosMovimento } from './modelo.ts';

export interface Instante {
  t: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ax: number;
  ay: number;
  /** Distância percorrida com sinal, para rodas e bolas rolarem. */
  s: number;
  /** Ângulo do fio (pêndulo, a partir da vertical) ou da volta (circular). */
  theta: number;
}

export interface Simulacao {
  /** Duração física, em segundos. */
  T: number;
  /** O fim emenda no começo: repete sem pausa. */
  ciclico: boolean;
  em(t: number): Instante;
}

/** Comprimento da rampa, em metros. */
export const RAMPA = 6;
/** Limites que o desenho comporta sem achatar a rampa. */
export const anguloRampa = (d: DadosMovimento) => (Math.max(10, Math.min(60, d.angulo)) * Math.PI) / 180;
export const raioMetros = (d: DadosMovimento) => d.raio / 100;

const DURACAO_RETA = 5;

function reta(v0: number, a: number, T: number): Simulacao {
  return {
    T,
    ciclico: false,
    em(t) {
      const x = v0 * t + (a * t * t) / 2;
      return { t, x, y: 0, vx: v0 + a * t, vy: 0, ax: a, ay: 0, s: x, theta: 0 };
    },
  };
}

function pendulo(L: number, g: number, amplitude: number): Simulacao {
  // Período exato pela média aritmético-geométrica: vale também para ângulos grandes, onde 2π√(L/g) erra.
  let a = 1;
  let b = Math.cos(amplitude / 2);
  for (let i = 0; i < 8; i++) [a, b] = [(a + b) / 2, Math.sqrt(a * b)];
  const T = (2 * Math.PI * Math.sqrt(L / g)) / a;

  const N = 720;
  const h = T / N;
  const k = -g / L;
  const tabela: [number, number][] = [[-amplitude, 0]];
  for (let i = 0; i < N; i++) {
    const [q, w] = tabela[i]!;
    const k1 = k * Math.sin(q);
    const k2 = k * Math.sin(q + (h * w) / 2);
    const k3 = k * Math.sin(q + (h * w) / 2 + (h * h * k1) / 4);
    const k4 = k * Math.sin(q + h * w + (h * h * k2) / 2);
    tabela.push([q + h * w + (h * h * (k1 + k2 + k3)) / 6, w + (h * (k1 + 2 * k2 + 2 * k3 + k4)) / 6]);
  }
  return {
    T,
    ciclico: true,
    em(t) {
      const pos = (Math.max(0, Math.min(T, t)) / T) * N;
      const i = Math.min(N - 1, Math.floor(pos));
      const f = pos - i;
      const [q0, w0] = tabela[i]!;
      const [q1, w1] = tabela[i + 1]!;
      const q = q0 + (q1 - q0) * f;
      const w = w0 + (w1 - w0) * f;
      const alfa = k * Math.sin(q);
      const sen = Math.sin(q);
      const cos = Math.cos(q);
      return {
        t,
        x: L * sen,
        y: -L * cos,
        vx: L * w * cos,
        vy: L * w * sen,
        ax: L * (alfa * cos - w * w * sen),
        ay: L * (alfa * sen + w * w * cos),
        s: L * (q + amplitude),
        theta: q,
      };
    },
  };
}

export function simular(d: DadosMovimento): Simulacao {
  const rad = (d.angulo * Math.PI) / 180;
  const g = d.gravidade;
  switch (d.cena) {
    case 'mru':
      return reta(d.v0, 0, DURACAO_RETA);
    case 'mruv': {
      // Freando: vai até parar e volta um trecho, para a inversão de sentido aparecer.
      const parada = d.aceleracao < 0 ? d.v0 / -d.aceleracao : 0;
      return reta(d.v0, d.aceleracao, parada > 0 ? Math.max(1, Math.min(10, parada * 1.5)) : DURACAO_RETA);
    }
    case 'obliquo': {
      const v0 = Math.max(1, d.v0);
      const vx = v0 * Math.cos(rad);
      const vy0 = v0 * Math.sin(rad);
      return {
        T: (2 * vy0) / g,
        ciclico: false,
        em: (t) => ({
          t,
          x: vx * t,
          y: vy0 * t - (g * t * t) / 2,
          vx,
          vy: vy0 - g * t,
          ax: 0,
          ay: -g,
          s: vx * t,
          theta: 0,
        }),
      };
    }
    case 'circular': {
      const R = raioMetros(d);
      const v = Math.max(0.2, d.v0);
      const w = v / R;
      return {
        T: (2 * Math.PI) / w,
        ciclico: true,
        em(t) {
          const q = w * t;
          const cos = Math.cos(q);
          const sen = Math.sin(q);
          return {
            t,
            x: R * cos,
            y: R * sen,
            vx: -v * sen,
            vy: v * cos,
            ax: -v * w * cos,
            ay: -v * w * sen,
            s: v * t,
            theta: q,
          };
        },
      };
    }
    case 'pendulo':
      return pendulo(raioMetros(d), g, rad);
    case 'plano-inclinado': {
      const q = anguloRampa(d);
      const a = g * Math.sin(q);
      const v0 = d.v0;
      return {
        T: (Math.sqrt(v0 * v0 + 2 * a * RAMPA) - v0) / a,
        ciclico: false,
        em(t) {
          const s = v0 * t + (a * t * t) / 2;
          const v = v0 + a * t;
          return {
            t,
            x: s * Math.cos(q),
            y: (RAMPA - s) * Math.sin(q),
            vx: v * Math.cos(q),
            vy: -v * Math.sin(q),
            ax: a * Math.cos(q),
            ay: -a * Math.sin(q),
            s,
            theta: q,
          };
        },
      };
    }
  }
}

/** Marcas redondas (1, 2 ou 5 × 10ⁿ) cobrindo o intervalo. */
export function marcasRedondas(min: number, max: number, alvo = 5): number[] {
  const vao = max - min;
  if (!(vao > 0)) return [min];
  const bruto = vao / alvo;
  const base = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 5, 10].map((m) => m * base).find((p) => p >= bruto * 0.999)!;
  const saida: number[] = [];
  for (let i = Math.ceil(min / passo - 1e-9); i * passo <= max + passo * 1e-6; i++)
    saida.push(Number((i * passo).toPrecision(12)));
  return saida;
}
