<script lang="ts">
  import { CODE_THEMES } from '../blocos/codigo/temas';
  import type { ModoLoteCodigo, RegrasLoteCodigo } from '../blocos/codigo/loteCodigo';
  import { idioma } from '../state/idioma.svelte';
  import Icon from './Icon.svelte';

  const SINTAXE_PREVIA_TEMA: Readonly<Record<string, readonly [string, string, string, string]>> = {
    default: ['#2563eb', '#059669', '#d97706', '#64748b'],
    dark: ['#60a5fa', '#34d399', '#f59e0b', '#94a3b8'],
    nord: ['#88c0d0', '#a3be8c', '#ebcb8b', '#81a1c1'],
    dracula: ['#ff79c6', '#50fa7b', '#8be9fd', '#bd93f9'],
    solarized: ['#268bd2', '#859900', '#b58900', '#2aa198'],
  };

  interface Props {
    modo: 'editor' | 'dashboard';
    tituloApresentacao: string;
    tituloPadrao: string;
    regras: RegrasLoteCodigo;
    erro: string;
    ontitulo: (valor: string) => void;
    onmodo: (modo: ModoLoteCodigo) => void;
    ontitulodonome: (valor: boolean) => void;
  }

  let { modo, tituloApresentacao, tituloPadrao, regras, erro, ontitulo, onmodo, ontitulodonome }: Props = $props();

  const pt = $derived(idioma.atual === 'pt-BR');
  const label = (textoPt: string, textoEn: string) => (pt ? textoPt : textoEn);
</script>

<section class="lote-column lote-regras" aria-labelledby="lote-regras-titulo">
  <div class="lote-section-head">
    <h3 id="lote-regras-titulo">{label('Regras do lote', 'Batch rules')}</h3>
  </div>

  {#if modo === 'dashboard'}
    <label class="lote-field">
      <span>{label('Título da apresentação', 'Presentation title')}</span>
      <input
        type="text"
        value={tituloApresentacao}
        placeholder={tituloPadrao}
        oninput={(evento) => ontitulo(evento.currentTarget.value)}
      />
    </label>
  {/if}

  <fieldset class="lote-fieldset">
    <legend>{label('Modo de geração', 'Generation mode')}</legend>
    <label class="lote-radio" class:active={regras.modo === 'arquivo'}>
      <input
        type="radio"
        name="lote-modo"
        value="arquivo"
        checked={regras.modo === 'arquivo'}
        onchange={() => onmodo('arquivo')}
      />
      <span class="lote-radio-text">
        <strong>{label('1 slide por arquivo', '1 slide per file')}</strong>
        <small>
          {label('Cada arquivo vira um slide com título e código', 'Each file becomes a slide with title and code')}
        </small>
      </span>
    </label>
    <label class="lote-radio" class:active={regras.modo === 'marcador'}>
      <input
        type="radio"
        name="lote-modo"
        value="marcador"
        checked={regras.modo === 'marcador'}
        onchange={() => onmodo('marcador')}
      />
      <span class="lote-radio-text">
        <strong>{label('Dividir por marcador', 'Split by marker')}</strong>
        <small>
          <code># --- Título</code>, <code>// --- Título</code>, <code>-- --- Título</code>
        </small>
      </span>
    </label>
    <label class="lote-radio" class:active={regras.modo === 'duplo'}>
      <input
        type="radio"
        name="lote-modo"
        value="duplo"
        checked={regras.modo === 'duplo'}
        onchange={() => onmodo('duplo')}
      />
      <span class="lote-radio-text">
        <strong>{label('2 arquivos lado a lado por slide', '2 files side by side per slide')}</strong>
        <small>{label('Grade de duas colunas, um código em cada', 'Two-column grid, one code in each')}</small>
      </span>
    </label>
  </fieldset>

  <fieldset class="lote-fieldset">
    <legend>{label('Títulos', 'Titles')}</legend>
    <div class="lote-card-group">
      <div class="lote-toggle-row">
        <div class="lote-toggle-copy">
          <span class="lote-toggle-title">
            {label('Gerar título a partir do nome do arquivo', 'Generate title from the file name')}
          </span>
          <small class="lote-toggle-hint">
            {label(
              'Ex.: slide-2-python.py → Python. Desligado, usa o nome exato do arquivo.',
              'E.g. slide-2-python.py → Python. Off, the exact file name is used.',
            )}
          </small>
        </div>
        <button
          type="button"
          class="settings-switch"
          role="switch"
          aria-checked={regras.tituloDoNome}
          aria-label={label('Gerar título a partir do nome do arquivo', 'Generate title from the file name')}
          onclick={() => ontitulodonome(!regras.tituloDoNome)}
        >
          <span></span>
        </button>
      </div>
      <div class="lote-toggle-row">
        <div class="lote-toggle-copy">
          <span class="lote-toggle-title">
            {label('Mostrar linguagem como subtítulo', 'Show language as subtitle')}
          </span>
        </div>
        <button
          type="button"
          class="settings-switch"
          role="switch"
          aria-checked={regras.mostrarLinguagem}
          aria-label={label('Mostrar linguagem como subtítulo', 'Show language as subtitle')}
          onclick={() => (regras.mostrarLinguagem = !regras.mostrarLinguagem)}
        >
          <span></span>
        </button>
      </div>
    </div>
  </fieldset>

  <fieldset class="lote-fieldset">
    <legend>{label('Padrão dos blocos de código', 'Code block defaults')}</legend>
    <div class="lote-card-group">
      <div class="lote-toggle-row">
        <div class="lote-toggle-copy">
          <span class="lote-toggle-title">{label('Permitir execução', 'Allow execution')}</span>
        </div>
        <button
          type="button"
          class="settings-switch"
          role="switch"
          aria-checked={regras.executar}
          aria-label={label('Permitir execução', 'Allow execution')}
          onclick={() => (regras.executar = !regras.executar)}
        >
          <span></span>
        </button>
      </div>
      <div class="lote-toggle-row">
        <div class="lote-toggle-copy">
          <span class="lote-toggle-title">{label('Numeração de linhas', 'Line numbers')}</span>
        </div>
        <button
          type="button"
          class="settings-switch"
          role="switch"
          aria-checked={regras.numeracao}
          aria-label={label('Numeração de linhas', 'Line numbers')}
          onclick={() => (regras.numeracao = !regras.numeracao)}
        >
          <span></span>
        </button>
      </div>
      <div class="lote-toggle-row">
        <div class="lote-toggle-copy">
          <span class="lote-toggle-title">{label('Quebra de linha', 'Soft wrap')}</span>
        </div>
        <button
          type="button"
          class="settings-switch"
          role="switch"
          aria-checked={regras.quebraDeLinha}
          aria-label={label('Quebra de linha', 'Soft wrap')}
          onclick={() => (regras.quebraDeLinha = !regras.quebraDeLinha)}
        >
          <span></span>
        </button>
      </div>
      <div class="lote-toggle-row">
        <div class="lote-toggle-copy">
          <span class="lote-toggle-title">
            {label('Modo compacto se > 20 linhas', 'Compact mode over 20 lines')}
          </span>
        </div>
        <button
          type="button"
          class="settings-switch"
          role="switch"
          aria-checked={regras.compactoAcimaDe20}
          aria-label={label('Modo compacto se > 20 linhas', 'Compact mode over 20 lines')}
          onclick={() => (regras.compactoAcimaDe20 = !regras.compactoAcimaDe20)}
        >
          <span></span>
        </button>
      </div>
      <div class="lote-theme-field">
        <span class="lote-toggle-title">{label('Tema', 'Theme')}</span>
        <div
          class="lote-theme-grid"
          role="radiogroup"
          aria-label={label('Tema dos blocos de código', 'Code block theme')}
        >
          {#each CODE_THEMES as tema (tema.id)}
            {@const selecionado = regras.tema === tema.id}
            {@const cores = SINTAXE_PREVIA_TEMA[tema.id] ?? SINTAXE_PREVIA_TEMA.default!}
            <button
              type="button"
              class="lote-theme-card"
              class:active={selecionado}
              role="radio"
              aria-checked={selecionado}
              onclick={() => (regras.tema = tema.id)}
            >
              <span
                class="lote-theme-preview"
                style:background={tema.corFundo}
                style:border-color={tema.borda === 'transparent' ? tema.corSecundaria : tema.borda}
                aria-hidden="true"
              >
                <span class="lote-swatch-row">
                  <span style:width="28%" style:background={cores[0]}></span>
                  <span style:width="44%" style:background={tema.corTexto} style:opacity="0.72"></span>
                </span>
                <span class="lote-swatch-row is-indent">
                  <span style:width="22%" style:background={cores[2]}></span>
                  <span style:width="48%" style:background={cores[1]}></span>
                </span>
                <span class="lote-swatch-row is-indent">
                  <span style:width="36%" style:background={tema.corTexto} style:opacity="0.55"></span>
                  <span style:width="24%" style:background={cores[3]}></span>
                </span>
                <span class="lote-swatch-row">
                  <span style:width="18%" style:background={cores[0]}></span>
                  <span style:width="30%" style:background={tema.corSecundaria}></span>
                </span>
                {#if selecionado}
                  <span class="lote-theme-check">
                    <Icon name="check" strokeWidth={2.4} />
                  </span>
                {/if}
              </span>
              <span class="lote-theme-name">{tema.nome}</span>
            </button>
          {/each}
        </div>
      </div>
    </div>
  </fieldset>

  {#if erro}
    <p class="lote-error" role="alert">{erro}</p>
  {/if}
</section>
