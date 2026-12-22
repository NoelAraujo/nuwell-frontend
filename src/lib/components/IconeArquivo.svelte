<script lang="ts" module>
  export type NomeIconeArquivo =
    | 'abrir'
    | 'metadados'
    | 'nova'
    | 'duplicar'
    | 'armazenamento'
    | 'grupo'
    | 'importar'
    | 'beamer'
    | 'codigo-fonte'
    | 'abrir-arquivo'
    | 'limpar'
    | 'restaurar'
    | 'pacote'
    | 'markdown'
    | 'ndjson'
    | 'pdf'
    | 'html';

  /** Cada seção do menu Arquivo toma a cor de uma categoria do menu Inserir. */
  const SECAO: Record<NomeIconeArquivo, 'texto' | 'stem' | 'interativo' | 'figura' | 'midia'> = {
    abrir: 'texto',
    metadados: 'texto',
    nova: 'texto',
    duplicar: 'texto',
    armazenamento: 'texto',
    grupo: 'texto',
    importar: 'stem',
    beamer: 'stem',
    'codigo-fonte': 'stem',
    'abrir-arquivo': 'stem',
    limpar: 'figura',
    restaurar: 'interativo',
    pacote: 'midia',
    markdown: 'midia',
    ndjson: 'midia',
    pdf: 'figura',
    html: 'midia',
  };
</script>

<script lang="ts">
  /**
   * Ícones do menu Arquivo no mesmo estilo "tinta + cor" do `IconeBloco` (menu
   * Inserir): traço 1,5 na tinta do tema e só os detalhes sólidos na cor da seção.
   */
  let { nome }: { nome: NomeIconeArquivo } = $props();

  const DOC = 'M14 3H7a2.5 2.5 0 0 0-2.5 2.5v13A2.5 2.5 0 0 0 7 21h10a2.5 2.5 0 0 0 2.5-2.5V8.5Z';
  const DOBRA = 'M14 3v3.5A2 2 0 0 0 16 8.5h3.5Z';
</script>

<svg class="icone-arquivo cat-{SECAO[nome]}" viewBox="0 0 24 24" aria-hidden="true" data-icone={nome}>
  {#if nome === 'abrir'}
    <path
      class="s"
      d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2h7.5A2.5 2.5 0 0 1 21 9.5v7a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5Z"
    />
    <path class="f" d="M10.4 10.6v5.1a.5.5 0 0 0 .75.43l4.2-2.55a.5.5 0 0 0 0-.86l-4.2-2.55a.5.5 0 0 0-.75.43Z" />
  {:else if nome === 'metadados'}
    <path
      class="s"
      d="M3.5 5.5v5.2a2 2 0 0 0 .6 1.4l7.8 7.8a2 2 0 0 0 2.8 0l5.2-5.2a2 2 0 0 0 0-2.8L12.1 4.1a2 2 0 0 0-1.4-.6H5.5a2 2 0 0 0-2 2Z"
    />
    <circle class="f" cx="8.2" cy="8.2" r="1.7" />
  {:else if nome === 'nova'}
    <rect class="s" x="3" y="4.5" width="18" height="13" rx="2.5" />
    <path class="s" d="M9 21h6" />
    <path class="sc" d="M12 8v6M9 11h6" />
  {:else if nome === 'duplicar'}
    <rect class="m" x="8.5" y="3" width="12.5" height="12.5" rx="2.5" />
    <rect class="s" x="3" y="8.5" width="12.5" height="12.5" rx="2.5" />
    <path class="sc" d="M9.25 12.25v5M6.75 14.75h5" />
  {:else if nome === 'armazenamento'}
    <ellipse class="m" cx="12" cy="6" rx="7.5" ry="2.8" />
    <path class="s" d="M4.5 6c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8-3.4-2.8-7.5-2.8S4.5 4.5 4.5 6Z" />
    <path
      class="s"
      d="M4.5 6v12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8V6M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8"
    />
    <circle class="f" cx="16" cy="17.2" r="1.1" />
  {:else if nome === 'grupo'}
    <circle class="s" cx="9" cy="8" r="3.2" />
    <path class="s" d="M3 19.5a6 6 0 0 1 12 0" />
    <circle class="f" cx="17" cy="9" r="2.4" />
    <path class="sc" d="M16 14.2a4.6 4.6 0 0 1 5 4.6" />
  {:else if nome === 'importar'}
    <path class="s" d="M4 13.5v4A2.5 2.5 0 0 0 6.5 20h11a2.5 2.5 0 0 0 2.5-2.5v-4" />
    <path class="sc" d="M12 3.5v10M8 9.5l4 4 4-4" />
  {:else if nome === 'beamer'}
    <rect class="m" x="3" y="3.5" width="9" height="7" rx="1.6" />
    <rect class="s" x="12" y="13.5" width="9" height="7" rx="1.6" />
    <path class="s" d="M15 5.5h2.5a2 2 0 0 1 2 2V10M17.5 8l2 2 2-2" />
    <path class="s" d="M9 18.5H6.5a2 2 0 0 1-2-2V14M6.5 16l-2-2-2 2" />
  {:else if nome === 'codigo-fonte'}
    <path class="s" d={DOC} />
    <path class="f" d={DOBRA} />
    <path class="sc" d="M10 12.5l-2 2 2 2M14 12.5l2 2-2 2" />
  {:else if nome === 'abrir-arquivo'}
    <path class="s" d={DOC} />
    <rect class="f" x="9.6" y="3" width="2.4" height="2.2" rx=".5" />
    <rect class="m" x="9.6" y="5.6" width="2.4" height="2.2" rx=".5" />
    <rect class="f" x="9.6" y="8.2" width="2.4" height="2.2" rx=".5" />
    <rect class="s" x="9" y="12.5" width="3.6" height="4.5" rx="1" />
  {:else if nome === 'limpar'}
    <path class="f" d="M14.4 4.6a1.5 1.5 0 0 1 2.1 0l2.9 2.9a1.5 1.5 0 0 1 0 2.1l-4 4-5-5Z" />
    <path
      class="s"
      d="M14.4 4.6a1.5 1.5 0 0 1 2.1 0l2.9 2.9a1.5 1.5 0 0 1 0 2.1L11 18H6.5l-2.4-2.4a1.5 1.5 0 0 1 0-2.1Z"
    />
    <path class="s" d="M11 18h9" />
  {:else if nome === 'restaurar'}
    <path class="s" d="M4 12a8 8 0 1 0 2.4-5.7L4 8.6" />
    <path class="s" d="M4 4v4.6h4.6" />
    <path class="f" d="M12.5 8.2l.95 2.35 2.35.95-2.35.95-.95 2.35-.95-2.35-2.35-.95 2.35-.95Z" />
  {:else if nome === 'pacote'}
    <rect class="m" x="3" y="4" width="18" height="5" rx="1.6" />
    <rect class="s" x="3" y="4" width="18" height="5" rx="1.6" />
    <path class="s" d="M4.5 9v8.5A2.5 2.5 0 0 0 7 20h10a2.5 2.5 0 0 0 2.5-2.5V9" />
    <rect class="f" x="9.5" y="12" width="5" height="2.2" rx="1.1" />
  {:else if nome === 'markdown'}
    <rect class="s" x="2.5" y="5.5" width="19" height="13" rx="2.5" />
    <path class="s" d="M6 15V9l2.5 3L11 9v6" />
    <path class="sc" d="M16.5 9v6M14.3 12.8l2.2 2.2 2.2-2.2" />
  {:else if nome === 'ndjson'}
    <path class="s" d="M8 4H7.5a2 2 0 0 0-2 2v4l-2 2 2 2v4a2 2 0 0 0 2 2H8" />
    <path class="s" d="M16 4h.5a2 2 0 0 1 2 2v4l2 2-2 2v4a2 2 0 0 1-2 2H16" />
    <rect class="f" x="9.3" y="7.6" width="5.4" height="1.9" rx=".95" />
    <rect class="m" x="9.3" y="11.05" width="5.4" height="1.9" rx=".95" />
    <rect class="f" x="9.3" y="14.5" width="5.4" height="1.9" rx=".95" />
  {:else if nome === 'pdf'}
    <!-- A folha com a faixa vermelha "PDF" saltando pela esquerda, como o
         ícone de arquivo PDF que todo mundo reconhece. -->
    <path class="s" d={DOC} />
    <path class="s" d="M14 3v3.5A2 2 0 0 0 16 8.5h3.5" />
    <rect class="f" x="1.5" y="11.3" width="15.5" height="7.4" rx="1.5" />
    <text class="rotulo" x="9.25" y="17.05" text-anchor="middle">PDF</text>
  {:else if nome === 'html'}
    <path class="f" d="M2.5 6.5A2.5 2.5 0 0 1 5 4h14a2.5 2.5 0 0 1 2.5 2.5v2h-19Z" />
    <rect class="s" x="2.5" y="4" width="19" height="16" rx="2.5" />
    <path class="s" d="M10 12.2l-2.2 2.2 2.2 2.2M14 12.2l2.2 2.2-2.2 2.2" />
  {/if}
</svg>

<style>
  .icone-arquivo {
    --icone-tinta: var(--ink);
    display: block;
    flex: 0 0 auto;
    overflow: visible;
  }
  /* Mesmas cores de categoria do IconeBloco (tons "deep" no claro, 300 no escuro). */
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
  .f {
    fill: var(--icone-cor);
  }
  .m {
    fill: var(--icone-cor);
    opacity: 0.4;
  }
  .rotulo {
    fill: #fff;
    font-family: var(--font-sans, system-ui, sans-serif);
    font-size: 5.6px;
    font-weight: 800;
    letter-spacing: 0.1px;
  }
  :global(html[data-theme='dark']) .rotulo {
    fill: #3a0d0d;
  }
</style>
