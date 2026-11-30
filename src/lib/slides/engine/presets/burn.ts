/* =======================================================================
   Preset — burn
   A página queimada se consome e dá lugar à próxima, em vez de as duas se
   cruzarem num fade.

   COMO O EFEITO FUNCIONA (e por que ele não é um tween de peças)
   --------------------------------------------------------------
   Os outros presets movem `piecesOf(scene)`. Aqui não: o que troca é o
   PAPEL. Duas coisas trabalham juntas, no mesmo relógio:

   1. uma MÁSCARA ruidosa é aplicada na camada que sai (`from`), e a linha
      de queima varre essa máscara via `mask-position`. Onde a máscara
      chegou, a camada fica TRANSPARENTE de verdade — e o que aparece por
      baixo é a cena viva, que a engine já deixou visível. A troca é feita
      pela máscara, não por opacidade: é isso que faz ler como "o slide
      antigo sumiu" e não como "os dois se misturaram";
   2. um SHADER WebGL desenha as chamas, as brasas, as fagulhas e a borda
      carbonizada em cima da MESMA linha — a irregularidade por coluna é
      compartilhada com a máscara, então as duas não podem desalinhar.

   O `from` é o clone congelado e o `to` é a cena viva; o CSS do app já
   empilha a SAÍDA ACIMA, que é o que o efeito precisa.

   O PAPEL DO CLONE
   ----------------
   O CSS do app deixa as superfícies do clone transparentes, para o fluxo
   não pintar um retângulo opaco por cima do slide que entra. Aqui isso
   seria o efeito inteiro: sem papel opaco não há o que consumir. O preset
   devolve a opacidade a essas superfícies copiando a cor do papel do slide
   VIVO — o efeito acompanha o tema em vez de fixar um branco.

   Onde está o resto: `burn/geometry.ts` (a linha), `burn/mask.ts` (a
   máscara), `burn/palette.ts` (a cor do destaque), `burn/stage.ts` (o
   canvas e o shader) e `burn/shader.ts` (o GLSL).
   ======================================================================= */

import { easeProgress, maskOffsetY } from '../burn/geometry.ts';
import { applyMask, clearMask, pickVariant, setMaskOffset, variantsFor } from '../burn/mask.ts';
import type { BurnVariant } from '../burn/mask.ts';
import { paletteFor } from '../burn/palette.ts';
import {
  acquireStage,
  drawBurn,
  hideStage,
  randomFire,
  resizeStage,
  setPalette,
  setRaggedness,
  setStageVisible,
} from '../burn/stage.ts';
import type { BurnStage, FirePersonality } from '../burn/stage.ts';
import type { FlowTimeline, PresetContext } from '../preset-types.ts';

export const timing = { beat: 0, travel: 0.95, ease: 'none' };

/** Duração padrão, caso o core não mande ritmo. */
const DEFAULT_TRAVEL = 0.95;
/** Piso de duração: abaixo disso a queima não chega a ser lida. */
const MIN_TRAVEL = 0.2;

/** Superfícies que o CSS do clone deixa transparentes e que aqui viram papel. */
const SHEET_SELECTOR = '.slide-surface, .slide-body, .slides-workspace';
const SHEET_FALLBACK = '#ffffff';

/**
 * O conteúdo que ENTRA precisa estar pronto e visível já no primeiro
 * quadro: a engine esconde as peças do destino para evitar flash, e quem
 * faz a troca aqui é a máscara — não um fade. Sem isto, a área consumida
 * revelaria papel vazio.
 */
function revealIncoming(tl: FlowTimeline, to: HTMLElement, piecesOf: PresetContext['piecesOf']): void {
  tl.set(piecesOf(to), { opacity: 1, filter: 'none', x: 0, y: 0, scale: 1 }, 0);
}

/** Sem máscara possível (jsdom, canvas indisponível): dissolve. */
function dissolveFallback(tl: FlowTimeline, from: HTMLElement, travel: number): void {
  tl.to(from, { opacity: 0, duration: travel, ease: 'power1.inOut' }, 0);
}

/**
 * Devolve o papel ao clone. O CSS do app zera o fundo das superfícies da
 * camada de saída; aqui é justamente esse retângulo que precisa queimar.
 */
function restoreSheet(from: HTMLElement, to: HTMLElement): void {
  try {
    const live = to.querySelector(SHEET_SELECTOR);
    const computed = live ? getComputedStyle(live).backgroundColor : '';
    const isOpaque = computed && computed !== 'rgba(0, 0, 0, 0)' && computed !== 'transparent';
    const paper = isOpaque ? computed : SHEET_FALLBACK;

    from.querySelectorAll<HTMLElement>(SHEET_SELECTOR).forEach((el) => {
      el.style.setProperty('background', paper, 'important');
      el.style.setProperty('box-shadow', 'none', 'important');
      el.style.setProperty('border-color', 'transparent', 'important');
    });
  } catch {
    /* Sem DOM real (testes) não há papel para restaurar. */
  }
}

/**
 * Limpa tudo que o efeito escreveu. Chamado no fim da timeline E no começo
 * de cada transição: a camada de saída é reaproveitada, e uma interrupção
 * no meio não pode deixar máscara presa.
 */
function releaseBurn(from: HTMLElement | null | undefined): void {
  if (from) clearMask(from);
  hideStage();
}

/** Tamanho do palco em px CSS, com o viewport do core como reserva. */
function sceneSize(
  from: HTMLElement,
  viewportWidth: number | undefined,
  viewportHeight: number | undefined,
): { width: number; height: number } {
  return {
    width: Math.round(from.clientWidth || viewportWidth || 0),
    height: Math.round(from.clientHeight || viewportHeight || 0),
  };
}

/**
 * Máscara no clone, papel opaco e canvas pronto. Devolve o canvas (ou
 * `null` sem WebGL) e a variante sorteada.
 */
function prepareScene({
  from,
  to,
  direction,
  variant,
  width,
  height,
  transitionLayer,
}: {
  from: HTMLElement;
  to: HTMLElement;
  direction: number;
  variant: BurnVariant;
  width: number;
  height: number;
  transitionLayer?: HTMLElement | null;
}): BurnStage | null {
  restoreSheet(from, to);
  applyMask(from, direction > 0 ? variant.urlUp : variant.urlDown);

  /* O canvas fica no contêiner das camadas, que é estável entre
     transições. */
  const stage = acquireStage(transitionLayer ?? from.parentElement ?? null);
  if (!stage) return null;

  resizeStage(stage, width, height);
  setRaggedness(stage, variant);
  /* A cor é lida AGORA: se a cor de destaque mudar no menu, a próxima
     queima já vem na cor nova. */
  setPalette(stage, paletteFor(from));
  setStageVisible(stage, true);
  return stage;
}

/**
 * A varredura: a máscara desce e o fogo desenha na mesma linha, no mesmo
 * relógio da timeline.
 */
function addBurnTimeline(
  tl: FlowTimeline,
  {
    from,
    stage,
    fire,
    direction,
    height,
    travel,
  }: {
    from: HTMLElement;
    stage: BurnStage | null;
    fire: FirePersonality;
    direction: number;
    height: number;
    travel: number;
  },
): void {
  const state = { progress: 0 };

  const paint = (rawProgress: number) => {
    const eased = easeProgress(rawProgress);
    setMaskOffset(from, maskOffsetY(direction, eased, height));
    /* Sem WebGL a máscara continua consumindo o slide; só não há chamas. */
    if (!stage) return;
    drawBurn(
      stage,
      {
        progress: eased,
        direction,
        scale: fire.scale,
        speed: fire.speed,
        lean: fire.lean,
        flare: fire.flare,
        seed: fire.seed,
      },
      performance.now() * 0.001,
    );
  };

  paint(0);

  tl.to(
    state,
    {
      progress: 1,
      duration: travel,
      ease: 'none',
      onUpdate: () => paint(state.progress),
    },
    0,
  );

  /* A camada de saída é reaproveitada: a máscara não pode ficar. */
  tl.call(() => releaseBurn(from), undefined, travel + 0.02);
}

export function run(
  tl: FlowTimeline,
  {
    from,
    to,
    sign,
    viewportWidth,
    viewportHeight,
    timing: t,
    piecesOf,
    transitionLayer,
  }: PresetContext & { transitionLayer?: HTMLElement | null },
): void {
  const direction = sign >= 0 ? 1 : -1;
  const travel = Math.max(MIN_TRAVEL, t?.travel ?? DEFAULT_TRAVEL);

  /* Interrupção: uma queima anterior pode ter parado no meio. */
  releaseBurn(from);
  revealIncoming(tl, to, piecesOf);

  const { width, height } = sceneSize(from, viewportWidth, viewportHeight);
  const variants = width > 0 && height > 0 ? variantsFor(width, height) : [];
  const variant = variants.length ? pickVariant(variants) : undefined;
  if (!variant) {
    dissolveFallback(tl, from, travel);
    return;
  }
  const stage = prepareScene({
    from,
    to,
    direction,
    variant,
    width,
    height,
    transitionLayer,
  });

  /* Sem WebGL ainda há efeito: a máscara continua consumindo o slide, só
     não há chamas. Por isso a timeline entra mesmo com `stage` nulo. */
  addBurnTimeline(tl, {
    from,
    stage,
    fire: randomFire(),
    direction,
    height,
    travel,
  });
}

export default { timing, run };
