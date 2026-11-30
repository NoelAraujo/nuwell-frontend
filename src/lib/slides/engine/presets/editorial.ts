/* =======================================================================
   Preset — editorial  (PADRÃO)
   =======================================================================

   A ideia: a "página" é uma superfície contínua e compartilhada. O que se
   move é só o CONTEÚDO, na ordem de leitura. Câmera e fundo ficam parados.

   Correções em relação à primeira versão (que não funcionava):

   1. A SAÍDA ERA INVISÍVEL. Cada cena trazia seu próprio cartão opaco, e a
      cena de destino ficava por cima — a animação de saída rodava atrás de
      um painel 96% opaco. Aqui a superfície é uma camada compartilhada
      (`#paper`), então a saída acontece À VISTA, sobre o mesmo papel.
      Isso é responsabilidade do CSS/estrutura, não deste arquivo.

   2. AS DUAS TRILHAS COMEÇAVAM NO MESMO INSTANTE. Saída e entrada usavam
      o mesmo `c.i * beat`, então a página nunca esvaziava: o texto novo
      entrava por cima do antigo ainda saindo — sopa de fantasmas. Agora a
      entrada só começa depois de HANDOFF do tempo de saída.

   3. A CÂMERA DAVA UM "POP". O preset antigo fazia `tl.set(camera, neutro)`
      no tempo 0, um corte seco vindo de um preset com pose não-neutra.
      Agora ela é ANIMADA de volta ao neutro.
   ======================================================================= */

import type { PieceElement } from '../config.ts';
import type { FlowTimeline, PresetContext } from '../preset-types.ts';
import { tweenBackgroundToNeutral, tweenCameraToNeutral } from '../motion.ts';

/* Ritmo próprio: mais rápido que o padrão do motor. Um fluxo editorial é
   coreografia de conteúdo, não troca de slide — mas 1,1 s (o valor antigo)
   deixava a apresentação arrastada, ainda mais com o input coalescido. */
export const timing = {
  beat: 0.035,
  travel: 0.42,
  ease: 'power2.inOut',
};

/**
 * Fração do tempo de saída que roda ANTES de a entrada começar.
 *
 * 1.0 = totalmente sequencial (a página esvazia, depois a nova entra)
 * 0.0 = totalmente sobreposto (o defeito da versão anterior)
 *
 * 0.62 deixa a página visivelmente "meio limpa" quando o conteúdo novo
 * começa — há sobreposição suficiente para não parecer lento, e pouca o
 * bastante para o olho não ler duas camadas de texto ao mesmo tempo.
 */
const HANDOFF = 0.62;

/** Local line motion rides on the whole block's existing travel. */
function animateLines(
  tl: FlowTimeline,
  piece: PieceElement,
  sign: number,
  travel: number,
  start: number,
  entering: boolean,
): void {
  piece.querySelectorAll<HTMLElement>('.flow-line, .latex-math').forEach((line, index) => {
    const progress = Math.min(index, 8) / 8;
    const delay = travel * 0.16 * progress;
    const duration = travel * (0.55 + 0.25 * progress);
    const distance = 22 + 18 * progress;
    if (entering) {
      tl.fromTo(
        line,
        { x: sign * distance, y: 5 + progress * 5, opacity: 0 },
        { x: 0, y: 0, opacity: 1, duration, ease: 'power2.out' },
        start + delay,
      );
    } else {
      tl.to(
        line,
        { x: -sign * distance, y: -3 - progress * 4, opacity: 0, duration, ease: 'power2.in' },
        start + delay,
      );
    }
  });
}

export function run(
  tl: FlowTimeline,
  {
    from,
    to,
    sign,
    travelX,
    timing: t,
    cueOf,
    maxCueOf,
    piecesOf,
    camera,
    background,
  }: Pick<
    PresetContext,
    'from' | 'to' | 'sign' | 'travelX' | 'timing' | 'cueOf' | 'maxCueOf' | 'piecesOf' | 'camera' | 'background'
  >,
): void {
  const { beat, travel } = t;

  /* Câmera e fundo: voltam ao neutro ANIMADOS (não com `set`), para que
     trocar de um preset com pose não-neutra não dê um salto. */
  tweenCameraToNeutral(tl, camera, travel);
  tweenBackgroundToNeutral(tl, background, travel);

  const outPieces = piecesOf(from);
  const inPieces = piecesOf(to);

  /* ── Saída: a página se desfaz na ordem de leitura ──────────────────
     Acelerando para fora (`power2.in`): o conteúdo "sai de cena" em vez de
     flutuar. O blur cresce junto com a opacidade caindo, o que lê como
     desfoque de movimento e não como um fade chapado. */
  outPieces.forEach((piece) => {
    const cue = cueOf(piece.dataset.role);
    tl.to(
      piece,
      {
        x: -sign * travelX,
        y: cue.yOut,
        rotationZ: cue.rOut * sign,
        opacity: 0,
        filter: 'blur(10px)',
        duration: travel,
        ease: 'power2.in',
      },
      cue.i * beat,
    );
    animateLines(tl, piece, sign, travel, cue.i * beat, false);
  });

  /* Fim real da saída = o instante em que a última peça termina de sair. */
  const exitEnd = outPieces.length ? maxCueOf(outPieces) * beat + travel : 0;
  const enterAt = exitEnd * HANDOFF;

  /* ── Entrada: a página nova se compõe na ordem de leitura ───────────
     Desacelerando (`power2.out`) e vindo do lado oposto ao da saída — o
     movimento é um fluxo contínuo numa direção só, como virar uma página. */
  inPieces.forEach((piece) => {
    const cue = cueOf(piece.dataset.role);
    tl.fromTo(
      piece,
      { x: sign * travelX, y: cue.yIn, opacity: 0, filter: 'blur(10px)' },
      {
        x: 0,
        y: 0,
        opacity: 1,
        filter: 'blur(0px)',
        duration: travel,
        ease: 'power2.out',
      },
      enterAt + cue.i * beat,
    );
    animateLines(tl, piece, sign, travel, enterAt + cue.i * beat, true);
  });
}

export default { timing, run };
