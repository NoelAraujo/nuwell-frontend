<script lang="ts">
  import type { BlockType } from '../types';
  import { categoriaDoTipo } from './insercao';

  /**
   * Ícone de um tipo de bloco nos menus de inserir, no estilo "tinta + cor":
   * o traço (1,5, como o resto do editor) segue a tinta do tema (`--ink`) e só
   * os detalhes sólidos levam a cor da categoria, tirada dos acentos do site. Os desenhos vêm de mockups/icones-inserir-blocos*.
   * `figura-*` são as origens do submenu da Figura e usam a cor da figura.
   */
  type OrigemDaFigura = 'figura-arquivo' | 'figura-url' | 'figura-tikz' | 'figura-mermaid';
  let { tipo }: { tipo: BlockType | OrigemDaFigura } = $props();

  const categoria = $derived(tipo.startsWith('figura-') ? 'figura' : categoriaDoTipo(tipo as BlockType));
  const BALAO = 'M5 4h14a2 2 0 0 1 2 2v9.5a2 2 0 0 1-2 2h-7.2L7.5 21v-3.5H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z';
  const ALERTA = 'M10.3 4.8a2 2 0 0 1 3.4 0l7.4 12.8a2 2 0 0 1-1.7 3H4.6a2 2 0 0 1-1.7-3Z';
</script>

<svg class="icone-bloco cat-{categoria}" viewBox="0 0 24 24" aria-hidden="true" data-tipo={tipo}>
  {#if tipo === 'texto'}
    <path class="s" d="M3.5 18.5 8 5.5l4.5 13M5.2 14h5.6" />
    <circle class="s" cx="17" cy="15.3" r="3.2" />
    <path class="s" d="M20.2 12v6.5" />
  {:else if tipo === 'titulo'}
    <path class="s" d="M5.5 5h13M12 5v10" />
    <rect class="m" x="5.5" y="17.6" width="13" height="2.4" rx="1.2" />
  {:else if tipo === 'lista'}
    <circle class="f" cx="5.5" cy="6.5" r="1.7" />
    <circle class="f" cx="5.5" cy="12" r="1.7" />
    <circle class="f" cx="5.5" cy="17.5" r="1.7" />
    <path class="s" d="M10 6.5h9.5M10 12h9.5M10 17.5h6" />
  {:else if tipo === 'citacao'}
    <circle class="f" cx="7.4" cy="12.2" r="2.7" />
    <path class="s" d="M4.8 12.4C4.8 8.6 6.4 6.3 9.4 5.3" />
    <circle class="f" cx="15.4" cy="12.2" r="2.7" />
    <path class="s" d="M12.8 12.4c0-3.8 1.6-6.1 4.6-7.1" />
    <rect class="m" x="11" y="17.8" width="9" height="2.2" rx="1.1" />
  {:else if tipo === 'caixa'}
    <path class="s" d={ALERTA} />
    <path class="s" d="M12 9.5v4.3" />
    <circle class="f" cx="12" cy="16.8" r="1.25" />
  {:else if tipo === 'equacao'}
    <path class="s" d="M4 9.5l7 9M11 9.5l-7 9" />
    <path class="s" d="M14.5 6.4a1.8 1.8 0 1 1 3 1.4L14.5 11h3.8" />
  {:else if tipo === 'codigo'}
    <rect class="s" x="2.5" y="4" width="19" height="16" rx="3" />
    <path class="s" d="M7 9.5l3 2.5-3 2.5M12.5 15.5h4.5" />
  {:else if tipo === 'tabela'}
    <path class="f" d="M3 7a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v2.2H3Z" />
    <rect class="s" x="3" y="4" width="18" height="16" rx="3" />
    <path class="s" d="M3 14.6h18M12 9.2V20" />
  {:else if tipo === 'indicador'}
    <path class="s" d="M4 10l4.5-4 3.5 2.5L18 4" />
    <path class="s" d="M15 4h3v3" />
    <rect class="f" x="3" y="14.5" width="12" height="4.5" rx="2.25" />
  {:else if tipo === 'fonte'}
    <path class="s" d="M3 6.5h6M6 6.5V16M10.5 10h4M10.5 10v8.5h4M10.5 14.2h3.3M16 6.5l5 9.5M21 6.5l-5 9.5" />
  {:else if tipo === 'atividade'}
    <path class="s" d={BALAO} />
    <path class="s" d="m8.4 10.9 2.5 2.5 4.8-5" />
  {:else if tipo === 'relogio'}
    <path class="m" d="M12 13.5V8a5.5 5.5 0 0 1 5.5 5.5Z" />
    <circle class="s" cx="12" cy="13.5" r="7.3" />
    <path class="s" d="M9.8 2.8h4.4M12 2.8v2.9M18.3 6.6l1.3-1.3M12 13.5 15.2 10.3" />
    <circle class="f" cx="12" cy="13.5" r="1.5" />
  {:else if tipo === 'timeline'}
    <path class="f" d="M3 7.5A2.5 2.5 0 0 1 5.5 5h13A2.5 2.5 0 0 1 21 7.5V10H3Z" />
    <rect class="s" x="3" y="5" width="18" height="15.5" rx="2.5" />
    <path class="s" d="M8 3v4M16 3v4" />
    <circle class="f" cx="8" cy="14" r="1.2" />
    <circle class="f" cx="12" cy="14" r="1.2" />
    <circle class="m" cx="16" cy="14" r="1.2" />
    <circle class="m" cx="8" cy="17.3" r="1.2" />
  {:else if tipo === 'figura'}
    <path class="f" d="M3 16.5l5.5-5 3.5 3.5 3-3 6 5v.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17Z" />
    <circle class="f" cx="15.8" cy="8.6" r="1.8" />
    <rect class="s" x="3" y="4.5" width="18" height="15" rx="2.5" />
  {:else if tipo === 'video'}
    <rect class="s" x="2.5" y="5" width="19" height="14" rx="3.5" />
    <path class="f" d="M10 8.9v6.2a.6.6 0 0 0 .9.5l5.1-3.1a.6.6 0 0 0 0-1l-5.1-3.1a.6.6 0 0 0-.9.5Z" />
  {:else if tipo === 'objeto3d'}
    <polygon class="m" points="12,3.5 19.5,7.75 12,12 4.5,7.75" />
    <polygon class="f" points="4.5,7.75 12,12 12,20.5 4.5,16.25" />
    <path class="s" d="M12 3.5 19.5 7.75v8.5L12 20.5l-7.5-4.25v-8.5Z M12 12v8.5M12 12l7.5-4.25" />
  {:else if tipo === 'dispositivo'}
    <rect class="s" x="3" y="5" width="11.5" height="9.5" rx="1.6" />
    <path class="s" d="M1.8 18h13" />
    <rect class="f" x="16" y="8.5" width="6.2" height="12" rx="1.6" />
    <rect class="tela" x="17.2" y="10.3" width="3.8" height="7.6" rx=".6" />
  {:else if tipo === 'comparacao'}
    <path class="s" d="M4 8.5h14M14.5 5 18 8.5 14.5 12" />
    <path class="s apagado" d="M20 15.5H6M9.5 12 6 15.5 9.5 19" />
  {:else if tipo === 'vazado'}
    <path
      class="f"
      fill-rule="evenodd"
      d="M5.5 4.5h13A2.5 2.5 0 0 1 21 7v10a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17V7a2.5 2.5 0 0 1 2.5-2.5Z M7 7.5h10v3h-3.5v6.5h-3v-6.5H7Z"
    />
  {:else if tipo === 'dinamico'}
    <path class="f" d="M11 3l1.8 5.2L18 10l-5.2 1.8L11 17l-1.8-5.2L4 10l5.2-1.8Z" />
    <path class="m" d="M18 13.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9Z" />
    <circle class="f" cx="5" cy="19" r="1.2" />
  {:else if tipo === 'grafos'}
    <path class="s" d="M5 7 18 5 12 19 5 7 20 15" />
    {#each [[5, 7], [18, 5], [12, 19], [20, 15]] as ponto (ponto[0])}
      <circle class="s" cx={ponto[0]} cy={ponto[1]} r="2.4" />
    {/each}
  {:else if tipo === 'cena3d'}
    <path class="s" d="M12 3 20 7.5v9L12 21l-8-4.5v-9Z" />
    <path class="m" d="M4 7.5 12 12l8-4.5M12 12v9" />
  {:else if tipo === 'artigo'}
    <rect class="s" x="5" y="3.5" width="14" height="17" rx="1.8" />
    <path class="s" d="M8.5 8h7M8.5 11.5h7" />
    <rect class="f" x="8" y="14" width="8" height="3.2" rx="0.8" />
  {:else if tipo === 'formas'}
    <circle class="m" cx="8.6" cy="15.2" r="5" />
    <path class="f" d="M15.4 3.6l5.4 9.4H10Z" />
    <rect class="s" x="13.8" y="14.6" width="6.6" height="6.6" rx="1.4" />
  {:else if tipo === 'movimento'}
    <path class="s" d="M4 18C6.5 8 13.5 8 19 15" stroke-dasharray="2.5 2.5" />
    <circle class="f" cx="11.5" cy="9.5" r="2.6" />
    <path class="sc" d="M11.5 9.5h6.5m-2.2-2.2 2.2 2.2-2.2 2.2" />
  {:else if tipo === 'figura-arquivo'}
    <rect class="s" x="2.5" y="4" width="19" height="12.5" rx="2" />
    <path class="s" d="M12 16.5V20M8 20h8" />
    <path class="sc" d="M12 13.2V7.6M9.4 10.1 12 7.5l2.6 2.6" />
  {:else if tipo === 'figura-url'}
    <path class="s" d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1" />
    <path class="sc" d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1" />
  {:else if tipo === 'figura-tikz'}
    <path class="s apagado" d="M4.5 18.5 9 9.5M19.5 5.5 15 14.5" />
    <path class="s" d="M4.5 18.5C8 10 16 14 19.5 5.5" />
    <rect class="f" x="2.5" y="16.5" width="4" height="4" rx="1" />
    <rect class="f" x="17.5" y="3.5" width="4" height="4" rx="1" />
    <circle class="m" cx="9" cy="9.5" r="1.6" />
    <circle class="m" cx="15" cy="14.5" r="1.6" />
  {:else if tipo === 'figura-mermaid'}
    <rect class="f" x="3" y="3.5" width="7" height="5" rx="1.5" />
    <rect class="s" x="14" y="3.5" width="7" height="5" rx="1.5" />
    <rect class="m" x="8.5" y="15.5" width="7" height="5" rx="1.5" />
    <path class="s" d="M10 6h4M6.5 8.5V12H12v3.5M17.5 8.5V12H12" />
  {/if}
</svg>

<style>
  .icone-bloco {
    --icone-tinta: var(--ink);
    display: block;
    flex: 0 0 auto;
    overflow: visible;
  }
  /* Os tons "deep" dos acentos do site (tokens.css); no escuro, os tons 300. */
  .cat-texto {
    --icone-cor: #326fd2;
  }
  .cat-stem {
    --icone-cor: #0e8073;
  }
  .cat-interativo {
    --icone-cor: #b85510;
  }
  .cat-figura {
    --icone-cor: #d03b3b;
  }
  .cat-midia {
    --icone-cor: #8155e4;
  }
  :global(html[data-theme='dark']) .cat-texto {
    --icone-cor: #7eb3ff;
  }
  :global(html[data-theme='dark']) .cat-stem {
    --icone-cor: #5eead4;
  }
  :global(html[data-theme='dark']) .cat-interativo {
    --icone-cor: #fdba74;
  }
  :global(html[data-theme='dark']) .cat-figura {
    --icone-cor: #fca5a5;
  }
  :global(html[data-theme='dark']) .cat-midia {
    --icone-cor: #c4b5fd;
  }
  .s,
  .sc {
    fill: none;
    stroke: var(--icone-tinta);
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .sc {
    stroke: var(--icone-cor);
  }
  .apagado {
    opacity: 0.6;
  }
  .f {
    fill: var(--icone-cor);
  }
  .m {
    fill: var(--icone-cor);
    opacity: 0.4;
  }
  .tela {
    fill: var(--panel);
  }
</style>
