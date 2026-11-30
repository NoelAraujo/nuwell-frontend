/* =======================================================================
   particles.ts — sistema de partículas para as transições temáticas.

   O motor cria um POOL fixo de elementos `.fx-particle` numa camada
   própria; os presets nunca criam DOM, só animam o pool. Isso mantém o
   contrato portável: no React, a camada é um <div> e o pool nasce do
   mesmo `createFlowEngine`.

   Cada perfil devolve uma trajetória em coordenadas NORMALIZADAS
   (0..1 em relação ao palco), que `release()` converte em px. Assim o
   perfil não precisa saber o tamanho da tela e sobrevive a um resize.

   O gerador é semeado pelo índice da partícula — a mesma transição
   produz exatamente a mesma coreografia, o que torna qualquer ajuste
   verificável em vez de "aleatório".
   ======================================================================= */

import type { Timeline, TweenVars } from './timeline.ts';

const TAU = Math.PI * 2;

interface ParticleVars {
  nx?: number;
  ny?: number;
  scale?: number;
  opacity?: number;
  rotation?: number;
  f?: number;
  ease?: string;
}

interface ParticlePath {
  from: ParticleVars;
  steps: ParticleVars[];
}

interface ParticleProfile {
  ratio?: number;
  stagger?: number;
  seed?: number;
  ease?: string;
  dur: (random: () => number) => number;
  path: (random: () => number, index: number, count: number) => ParticlePath;
}

interface ParticleContext {
  particles?: HTMLElement[];
  viewportWidth?: number;
  viewportHeight?: number;
}

/** PRNG determinístico: mesma partícula, mesma trajetória. */
function seeded(seed: number): () => number {
  let s = (Math.floor(seed * 1000) + 1) & 0x7fffffff;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
}

function toVars(v: ParticleVars, w: number, h: number): TweenVars {
  const out: TweenVars = {};
  if (v.nx !== undefined) out.x = (v.nx - 0.5) * w;
  if (v.ny !== undefined) out.y = (v.ny - 0.5) * h;
  if (v.scale !== undefined) out.scale = v.scale;
  if (v.opacity !== undefined) out.opacity = v.opacity;
  if (v.rotation !== undefined) out.rotation = v.rotation;
  return out;
}

/* ── Perfis ────────────────────────────────────────────────────────────
   `ratio`   fração do pool usada
   `stagger` espalhamento máximo do início, em segundos
   `seed`    desloca o PRNG (para dois perfis não coincidirem)
   `dur(r)`  duração total de uma partícula
   `path(r, i, count)` devolve { from, steps } em coordenadas normalizadas.
   O último passo PRECISA terminar com opacity 0, senão a partícula fica
   pendurada na tela depois da transição. */
export const PROFILES: Record<string, ParticleProfile> = {
  /* Halloween: brasas subindo, tremulando e apagando. */
  ember: {
    ratio: 0.8,
    stagger: 0.6,
    ease: 'none',
    dur: (r) => 1.4 + r() * 1.2,
    path(r) {
      const x0 = 0.08 + r() * 0.84;
      const drift = (r() - 0.5) * 0.22;
      const s = 0.45 + r() * 0.85;
      return {
        from: { nx: x0, ny: 0.94, scale: s, opacity: 0 },
        steps: [
          { nx: x0 + drift * 0.4, ny: 0.6, scale: s, opacity: 0.95, f: 0.32, ease: 'power1.out' },
          { nx: x0 + drift * 0.8, ny: 0.24, scale: s * 0.72, opacity: 0.55, f: 0.38 },
          { nx: x0 + drift * 1.4, ny: -0.06, scale: s * 0.35, opacity: 0, f: 0.3, ease: 'power1.in' },
        ],
      };
    },
  },

  /* Natal: neve caindo devagar, oscilando. */
  snow: {
    ratio: 1,
    stagger: 1.2,
    ease: 'none',
    dur: (r) => 2.0 + r() * 1.6,
    path(r) {
      const x0 = 0.05 + r() * 0.9;
      const sway = (r() - 0.5) * 0.18;
      const s = 0.35 + r() * 0.7;
      return {
        from: { nx: x0, ny: -0.08, scale: s, opacity: 0, rotation: 0 },
        steps: [
          { nx: x0 + sway, ny: 0.34, scale: s, opacity: 0.9, rotation: 130, f: 0.32 },
          { nx: x0 - sway, ny: 0.68, scale: s, opacity: 0.9, rotation: 280, f: 0.34 },
          { nx: x0 + sway * 0.6, ny: 1.08, scale: s * 0.9, opacity: 0, rotation: 430, f: 0.34 },
        ],
      };
    },
  },

  /* Carnaval: confete estourando do centro e caindo com gravidade. */
  confetti: {
    ratio: 1,
    stagger: 0.22,
    ease: 'power2.out',
    dur: (r) => 1.1 + r() * 0.9,
    path(r) {
      const angle = r() * TAU;
      const reach = 0.24 + r() * 0.34;
      const s = 0.6 + r() * 0.9;
      const spin = (r() - 0.5) * 900;
      return {
        from: { nx: 0.5, ny: 0.5, scale: s * 0.7, opacity: 0, rotation: 0 },
        steps: [
          {
            nx: 0.5 + Math.cos(angle) * reach,
            ny: 0.5 + Math.sin(angle) * reach * 0.7,
            scale: s,
            opacity: 1,
            rotation: spin * 0.5,
            f: 0.45,
            ease: 'power2.out',
          },
          {
            nx: 0.5 + Math.cos(angle) * reach * 1.3,
            ny: 1.1,
            scale: s * 0.9,
            opacity: 0,
            rotation: spin,
            f: 0.55,
            ease: 'power1.in',
          },
        ],
      };
    },
  },

  /* Festa Junina: bandeirinhas descem numa fileira e balançam. */
  flags: {
    ratio: 0.8,
    stagger: 0.45,
    ease: 'power2.out',
    dur: (r) => 1.0 + r() * 0.5,
    path(r, i, count) {
      const x0 = (i + 0.5) / count;
      const s = 0.7 + r() * 0.6;
      const rest = 0.14 + r() * 0.07;
      return {
        from: { nx: x0, ny: -0.12, scale: s, opacity: 0, rotation: -10 },
        steps: [
          { nx: x0, ny: rest, scale: s, opacity: 1, rotation: 7, f: 0.55, ease: 'power2.out' },
          { nx: x0, ny: rest + 0.03, scale: s, opacity: 1, rotation: -5, f: 0.25, ease: 'sine.inOut' },
          { nx: x0, ny: rest + 0.03, scale: s, opacity: 0, rotation: 0, f: 0.2, ease: 'power1.in' },
        ],
      };
    },
  },

  /* Ano Novo: fogos explodindo de três pontos, com gravidade. */
  sparks: {
    ratio: 0.95,
    stagger: 0.9,
    ease: 'power2.out',
    dur: (r) => 0.9 + r() * 0.8,
    path(r, i) {
      const origins = [
        [0.28, 0.36],
        [0.7, 0.28],
        [0.5, 0.62],
      ];
      const [ox, oy] = origins[i % origins.length];
      const angle = r() * TAU;
      const reach = 0.1 + r() * 0.22;
      const s = 0.5 + r() * 0.8;
      return {
        from: { nx: ox, ny: oy, scale: s, opacity: 0 },
        steps: [
          {
            nx: ox + Math.cos(angle) * reach,
            ny: oy + Math.sin(angle) * reach,
            scale: s,
            opacity: 1,
            f: 0.25,
            ease: 'power3.out',
          },
          {
            nx: ox + Math.cos(angle) * reach * 1.5,
            ny: oy + Math.sin(angle) * reach * 1.5 + 0.2,
            scale: s * 0.35,
            opacity: 0,
            f: 0.75,
            ease: 'power2.in',
          },
        ],
      };
    },
  },
  /* História / Geografia: poeira fina atravessando o quadro devagar. */
  dust: {
    ratio: 0.9,
    stagger: 1.4,
    ease: 'none',
    dur: (r) => 2.2 + r() * 1.6,
    path(r) {
      const x0 = 0.02 + r() * 0.2;
      const y0 = 0.12 + r() * 0.76;
      const drift = 0.5 + r() * 0.45;
      const s = 0.3 + r() * 0.6;
      return {
        from: { nx: x0, ny: y0, scale: s, opacity: 0 },
        steps: [
          { nx: x0 + drift * 0.35, ny: y0 - 0.06, opacity: 0.8, scale: s, f: 0.3 },
          { nx: x0 + drift * 0.7, ny: y0 + 0.05, opacity: 0.55, scale: s * 0.9, f: 0.4 },
          { nx: x0 + drift, ny: y0 - 0.03, opacity: 0, scale: s * 0.7, f: 0.3 },
        ],
      };
    },
  },

  /* Química: bolhas subindo com oscilação e crescendo ao soltar. */
  bubbles: {
    ratio: 0.8,
    stagger: 0.9,
    ease: 'sine.out',
    dur: (r) => 1.3 + r() * 1.2,
    path(r) {
      const x0 = 0.1 + r() * 0.8;
      const wob = (r() - 0.5) * 0.07;
      const s = 0.5 + r() * 1.1;
      return {
        from: { nx: x0, ny: 1.06, scale: s * 0.5, opacity: 0 },
        steps: [
          { nx: x0 + wob, ny: 0.62, opacity: 0.9, scale: s * 0.8, f: 0.4 },
          { nx: x0 - wob, ny: 0.28, opacity: 0.9, scale: s, f: 0.35 },
          { nx: x0 + wob * 0.5, ny: -0.08, opacity: 0, scale: s * 1.15, f: 0.25 },
        ],
      };
    },
  },

  /* Biologia: esporos/sementes caindo devagar, girando e derivando. */
  seeds: {
    ratio: 0.85,
    stagger: 1,
    ease: 'none',
    dur: (r) => 1.8 + r() * 1.4,
    path(r) {
      const x0 = 0.06 + r() * 0.88;
      const drift = (r() - 0.5) * 0.3;
      const s = 0.5 + r() * 0.8;
      const spin = (r() - 0.5) * 240;
      return {
        from: { nx: x0, ny: -0.1, scale: s, opacity: 0, rotation: 0 },
        steps: [
          { nx: x0 + drift * 0.5, ny: 0.35, opacity: 0.9, scale: s, rotation: spin, f: 0.4 },
          { nx: x0 + drift, ny: 0.72, opacity: 0.7, scale: s * 0.95, rotation: spin * 1.8, f: 0.35 },
          { nx: x0 + drift * 1.3, ny: 1.08, opacity: 0, scale: s * 0.8, rotation: spin * 2.4, f: 0.25 },
        ],
      };
    },
  },

  /* Física / Astronomia: corpos em órbita que escapam pela tangente. */
  orbiters: {
    ratio: 0.7,
    stagger: 0.6,
    ease: 'none',
    dur: (r) => 1.4 + r() * 1.0,
    path(r) {
      const radius = 0.16 + r() * 0.24;
      const start = r() * TAU;
      const turns = 0.7 + r() * 0.7;
      const s = 0.4 + r() * 0.7;
      const at = (k: number) => ({
        nx: 0.5 + Math.cos(start + turns * TAU * k) * radius,
        ny: 0.5 + Math.sin(start + turns * TAU * k) * radius * 0.72,
      });
      return {
        from: { ...at(0), scale: s, opacity: 0 },
        steps: [
          { ...at(0.4), scale: s, opacity: 0.95, f: 0.35 },
          { ...at(0.8), scale: s * 0.9, opacity: 0.8, f: 0.35 },
          { ...at(1.25), scale: s * 0.5, opacity: 0, f: 0.3 },
        ],
      };
    },
  },
};

/**
 * Agenda um perfil de partículas na timeline de decoração.
 *
 * @param {Timeline} tl
 * @param {Object} ctx   contexto do preset (precisa de `particles`, largura e altura)
 * @param {string} name  chave de PROFILES
 * @param {number} at    instante inicial, em segundos
 */
export function release(tl: Timeline, ctx: ParticleContext | null | undefined, name: string, at = 0): void {
  const profile = PROFILES[name];
  const pool = ctx?.particles;
  const w = ctx?.viewportWidth ?? 0;
  const h = ctx?.viewportHeight ?? 0;
  if (!profile || !pool?.length || !w || !h) return;

  const count = Math.max(1, Math.round(pool.length * (profile.ratio ?? 1)));

  for (let i = 0; i < count; i++) {
    const el = pool[i];
    const r = seeded(i + (profile.seed ?? 0) + 1);
    const { from, steps } = profile.path(r, i, count);
    const dur = profile.dur(r);
    const start = at + (profile.stagger ?? 0) * r();

    tl.set(el, { ...toVars(from, w, h), autoAlpha: 1 }, start);
    tl.to(
      el,
      {
        keyframes: steps.map((step) => ({
          ...toVars(step, w, h),
          duration: dur * (step.f ?? 1 / steps.length),
          ease: step.ease ?? profile.ease ?? 'none',
        })),
      },
      start,
    );
    /* Garantia final: nada de partícula pendurada depois da transição. */
    tl.set(el, { autoAlpha: 0 }, start + dur);
  }
}
