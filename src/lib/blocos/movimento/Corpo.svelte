<script lang="ts">
  import type { CorpoMovimento } from './modelo';
  import { spriteDoCorpo } from './sprites';

  /**
   * O corpo em movimento, desenhado em torno do próprio centro e virado para a direita.
   * `rolado` é a distância percorrida em pixels: rodas e bolas giram o tanto que andaram.
   */
  let {
    tipo,
    uid,
    rolado = 0,
    impulso = false,
  }: { tipo: CorpoMovimento; uid: string; rolado?: number; impulso?: boolean } = $props();

  const baseUrl = import.meta.env.BASE_URL ?? '/';
  const sprite = $derived(spriteDoCorpo(tipo));
  const giro = (raio: number) => ((rolado / raio) * 180) / Math.PI;
  const marcha = (fase: number) => Math.sin(rolado / 9 + fase) * 13;
</script>

{#if sprite}
  {@const angulo = (sprite.rotBase ?? 0) + (sprite.gira ? giro(sprite.largura / 2) : 0)}
  <g transform={angulo ? `rotate(${angulo.toFixed(1)})` : undefined}>
    <image
      href={`${baseUrl}assets/movimento/${sprite.arquivo}`}
      x={-sprite.largura / 2}
      y={-sprite.altura / 2}
      width={sprite.largura}
      height={sprite.altura}
      preserveAspectRatio="xMidYMid meet"
    >
      {#if sprite.credito}<title>{sprite.credito}</title>{/if}
    </image>
  </g>
{:else if tipo === 'carrinho'}
  <path d="M-20 -6 L-12 -18 Q-10 -20 -7 -20 H7 Q10 -20 12 -18 L21 -6 Z" fill="url(#{uid}-corpo)" />
  <path
    d="M-15.5 -7 L-9.5 -16 Q-9 -16.6 -8 -16.6 H-1.6 V-7 Z M1.6 -7 V-16.6 H6.6 Q7.8 -16.6 8.6 -15.6 L15 -7 Z"
    class="vidro"
  />
  <path d="M-34 6 V-1 Q-34 -7 -28 -7 H22 Q34 -5 35 3 V6 Q35 9 32 9 H-31 Q-34 9 -34 6 Z" fill="url(#{uid}-corpo)" />
  <path d="M-32 1 H33" class="friso" />
  <rect x="30" y="-2.5" width="5" height="4" rx="1.6" class="farol" />
  <rect x="-34.5" y="-2.5" width="3.4" height="4" rx="1.2" class="lanterna" />
  {#each [-19, 19] as x (x)}
    <g transform="translate({x} 11) rotate({giro(9)})">
      <circle r="9" class="pneu" />
      <circle r="5" class="aro" />
      <path d="M0 -4.6 V4.6 M-4.6 0 H4.6" class="raio-roda" />
    </g>
  {/each}
{:else if tipo === 'bola'}
  <g transform="rotate({giro(20)})">
    <circle r="20" class="couro" />
    <path d="M0 -7.6 L7.2 -2.3 L4.5 6.1 H-4.5 L-7.2 -2.3 Z" class="gomo" />
    {#each [0, 72, 144, 216, 288] as a (a)}
      <g transform="rotate({a})">
        <path d="M0 -7.6 V-13.4" class="costura" />
        <path d="M0 -13.4 L-5.2 -16.4 Q0 -21 5.2 -16.4 Z" class="gomo" />
      </g>
    {/each}
  </g>
  <circle r="20" fill="url(#{uid}-luz)" />
{:else if tipo === 'barata'}
  {#each [-13, 0, 13] as x, i (x)}
    <path d="M{x} 3 l{-3 + marcha(i * 2.1) * 0.35} 8 l{-3 + marcha(i * 2.1) * 0.4} 8" class="pata" />
    <path d="M{x + 4} 3 l{3 - marcha(i * 2.1) * 0.35} 8 l{1 - marcha(i * 2.1) * 0.4} 8" class="pata" />
  {/each}
  <path d="M27 -3 Q38 -15 50 -14 M27 -1 Q40 -8 53 -4" class="antena-barata" />
  <path d="M-33 5 Q-28 -13 2 -13 Q20 -12 22 0 Q21 8 6 9 H-14 Q-28 10 -33 5 Z" class="casca" />
  <path d="M-32 4 Q-10 -9 19 -4" class="asa" />
  <path d="M10 -11 Q17 -4 14 7" class="asa" />
  <ellipse cx="24" cy="0" rx="8" ry="7.2" class="cabeca-barata" />
  <circle cx="27" cy="-2" r="1.9" class="olho" />
{:else if tipo === 'foguete'}
  {#if impulso}
    <path d="M-25 -6 Q-50 0 -25 6 Z" class="chama" />
    <path d="M-25 -3.4 Q-38 0 -25 3.4 Z" class="chama-dentro" />
  {/if}
  <path d="M-10 -9 L-26 -19 L-22 -7 Z M-10 9 L-26 19 L-22 7 Z" fill="url(#{uid}-corpo)" />
  <path d="M-23 -9 H8 Q26 -7 35 0 Q26 7 8 9 H-23 Q-26 0 -23 -9 Z" class="fuselagem" />
  <path d="M15 -8 Q28 -5 35 0 Q28 5 15 8 Q18 0 15 -8 Z" fill="url(#{uid}-corpo)" />
  <circle cx="3" r="4.8" class="vigia" />
  <path d="M-22 0 L-9 0" class="friso-escuro" />
{:else if tipo === 'caixa'}
  <rect x="-22" y="-20" width="44" height="40" rx="3.5" fill="url(#{uid}-corpo)" />
  <rect x="-17" y="-15" width="34" height="30" rx="1.5" class="moldura-caixa" />
  <path d="M-17 -15 L17 15 M17 -15 L-17 15" class="moldura-caixa" />
{:else if tipo === 'satelite'}
  <path d="M0 -13 V-17 M0 13 V17" class="haste" />
  {#each [-1, 1] as lado (lado)}
    <g transform="translate(0 {lado * 30})">
      <rect x="-10" y="-14" width="20" height="28" rx="1.5" class="painel" />
      <path d="M0 -14 V14 M-10 -4.7 H10 M-10 4.7 H10" class="grade-painel" />
    </g>
  {/each}
  <rect x="-13" y="-13" width="26" height="26" rx="4" fill="url(#{uid}-corpo)" />
  <path d="M13 0 H19" class="haste" />
  <path d="M27 -9 Q14 0 27 9" class="prato" />
{:else if tipo === 'disco'}
  <path d="M-26 -3 V4 A26 6 0 0 0 26 4 V-3 Z" class="lado-disco" />
  <ellipse cy="-3" rx="26" ry="6.5" fill="url(#{uid}-corpo)" />
  <ellipse cy="-3.4" rx="16" ry="3.6" class="friso" />
{:else}
  <circle r="20" fill="url(#{uid}-esfera)" />
{/if}

<style>
  .vidro {
    fill: color-mix(in oklab, #cfe8f7 88%, var(--mov-corpo));
  }
  .friso {
    fill: none;
    stroke: #fff;
    stroke-opacity: 0.38;
    stroke-width: 1.4;
  }
  .friso-escuro {
    stroke: #64748b;
    stroke-width: 1.6;
    stroke-linecap: round;
  }
  .farol {
    fill: #ffe9a3;
  }
  .lanterna {
    fill: #e5484d;
  }
  .pneu {
    fill: #20242c;
  }
  .aro {
    fill: #d5dbe3;
  }
  .raio-roda {
    stroke: #7b8595;
    stroke-width: 1.5;
  }
  .couro {
    fill: #f6f7f9;
    stroke: #aab2bd;
    stroke-width: 0.8;
  }
  .gomo {
    fill: #2a2f38;
    stroke: #2a2f38;
    stroke-width: 1;
    stroke-linejoin: round;
  }
  .costura {
    stroke: #8a93a0;
    stroke-width: 1.1;
  }
  .casca {
    fill: #b4672f;
  }
  .asa {
    fill: none;
    stroke: #7a4119;
    stroke-width: 1.4;
    stroke-linecap: round;
  }
  .cabeca-barata {
    fill: #7f441b;
  }
  .olho {
    fill: #fff;
  }
  .pata,
  .antena-barata {
    fill: none;
    stroke: #96562a;
    stroke-width: 2.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .antena-barata {
    stroke-width: 1.5;
  }
  .chama {
    fill: #f2762e;
  }
  .chama-dentro {
    fill: #ffd76a;
  }
  .fuselagem {
    fill: #eef1f5;
    stroke: #aeb7c3;
    stroke-width: 1;
  }
  .vigia {
    fill: #8ed0f2;
    stroke: #64748b;
    stroke-width: 1.8;
  }
  .moldura-caixa {
    fill: none;
    stroke: #fff;
    stroke-opacity: 0.42;
    stroke-width: 2;
  }
  .haste {
    stroke: #8d97a5;
    stroke-width: 3;
  }
  .painel {
    fill: #24457f;
    stroke: #9fb2cf;
    stroke-width: 1.2;
  }
  .grade-painel {
    stroke: #7f9ac6;
    stroke-width: 0.9;
  }
  .prato {
    fill: #dfe4ea;
    stroke: #8d97a5;
    stroke-width: 1.4;
  }
  .lado-disco {
    fill: color-mix(in oklab, var(--mov-corpo) 68%, #000);
  }
</style>
