<script lang="ts">
  import { tick } from 'svelte';
  import { chaveAutor, trechosDeAutoria, type MarcaAutoria } from './autoriaCodigo';

  interface Props {
    id: string;
    rotulo: string;
    value: string;
    marcas: readonly MarcaAutoria[];
    aoDigitar: (valor: string) => void;
    descritoPor?: string;
    readonly?: boolean;
    placeholder?: string;
    maxlength?: number;
    classe?: string;
    classeTextarea?: string;
    estilo?: string;
  }

  let {
    id,
    rotulo,
    value,
    marcas,
    aoDigitar,
    descritoPor,
    readonly = false,
    placeholder = '',
    maxlength,
    classe = '',
    classeTextarea = '',
    estilo = '',
  }: Props = $props();

  let area = $state<HTMLTextAreaElement | null>(null);
  let espelho = $state<HTMLPreElement | null>(null);

  const trechos = $derived(trechosDeAutoria(value, marcas));

  function sincronizarRolagem(): void {
    if (!area || !espelho) return;
    espelho.style.transform = `translate(${-area.scrollLeft}px, ${-area.scrollTop}px)`;
  }

  function aoPressionarTecla(evento: KeyboardEvent): void {
    if (evento.key !== 'Tab' || readonly || evento.ctrlKey || evento.metaKey || evento.altKey) return;
    evento.preventDefault();
    const el = evento.currentTarget as HTMLTextAreaElement;
    const atual = el.value;
    const inicio = el.selectionStart ?? 0;
    const fim = el.selectionEnd ?? inicio;

    let proximo: string;
    let novoInicio: number;
    let novoFim: number;

    if (evento.shiftKey) {
      const linhaInicio = atual.lastIndexOf('\n', Math.max(0, inicio - 1)) + 1;
      const fimEfetivo = fim > inicio && atual[fim - 1] === '\n' ? fim - 1 : fim;
      const fimLinhaBruto = atual.indexOf('\n', fimEfetivo);
      const linhaFim = fimLinhaBruto === -1 ? atual.length : fimLinhaBruto;
      const linhas = atual.slice(linhaInicio, linhaFim).split('\n');
      let totalRemovido = 0;
      let removidoPrimeira = 0;
      const novasLinhas = linhas.map((linha, indice) => {
        const match = /^(\t| {1,2})/.exec(linha);
        if (!match) return linha;
        const qtd = match[1].length;
        totalRemovido += qtd;
        if (indice === 0) removidoPrimeira = qtd;
        return linha.slice(qtd);
      });
      if (totalRemovido === 0) return;
      proximo = atual.slice(0, linhaInicio) + novasLinhas.join('\n') + atual.slice(linhaFim);
      novoInicio = Math.max(linhaInicio, inicio - removidoPrimeira);
      novoFim = Math.max(novoInicio, fim - totalRemovido);
    } else if (inicio !== fim && atual.slice(inicio, fim).includes('\n')) {
      const linhaInicio = atual.lastIndexOf('\n', Math.max(0, inicio - 1)) + 1;
      const fimEfetivo = atual[fim - 1] === '\n' ? fim - 1 : fim;
      const fimLinhaBruto = atual.indexOf('\n', fimEfetivo);
      const linhaFim = fimLinhaBruto === -1 ? atual.length : fimLinhaBruto;
      const linhas = atual.slice(linhaInicio, linhaFim).split('\n');
      const blocoIndentado = linhas.map((linha) => `\t${linha}`).join('\n');
      const candidato = atual.slice(0, linhaInicio) + blocoIndentado + atual.slice(linhaFim);
      if (maxlength !== undefined && candidato.length > maxlength) return;
      proximo = candidato;
      novoInicio = inicio + 1;
      novoFim = fim + linhas.length;
    } else {
      const candidato = `${atual.slice(0, inicio)}\t${atual.slice(fim)}`;
      if (maxlength !== undefined && candidato.length > maxlength) return;
      proximo = candidato;
      novoInicio = inicio + 1;
      novoFim = novoInicio;
    }

    el.value = proximo;
    aoDigitar(proximo);
    void tick().then(() => {
      if (!area) return;
      area.setSelectionRange(novoInicio, novoFim);
      sincronizarRolagem();
    });
  }

  // O `pre` acompanha o texto e a rolagem do `textarea`; o textarea continua
  // sendo o único elemento editável/focável.
  $effect(() => {
    void value;
    void marcas;
    void tick().then(sincronizarRolagem);
  });
</script>

<div class="editor-autoria {classe}" style={estilo} data-readonly={readonly ? 'true' : 'false'}>
  <!-- prettier-ignore -->
  <pre class="editor-autoria-espelho" bind:this={espelho} aria-hidden="true">{#each trechos as trecho, indice (indice)}{#if trecho.autor}<mark data-autor={chaveAutor(trecho.autor)}>{trecho.texto}</mark>{:else}{trecho.texto}{/if}{/each}&#10;</pre>
  <textarea
    {id}
    class="editor-autoria-textarea {classeTextarea}"
    aria-label={rotulo}
    aria-describedby={descritoPor}
    {placeholder}
    {readonly}
    {maxlength}
    spellcheck={false}
    autocapitalize="off"
    autocomplete="off"
    wrap="off"
    {value}
    bind:this={area}
    onscroll={sincronizarRolagem}
    onkeydown={aoPressionarTecla}
    oninput={(evento) => {
      aoDigitar(evento.currentTarget.value);
      sincronizarRolagem();
    }}></textarea>
</div>

<style>
  .editor-autoria {
    position: relative;
    isolation: isolate;
    display: block;
    width: 100%;
    min-width: 0;
    font-family: var(--font-mono);
    font-size: var(--autoria-fonte, 14px);
    line-height: var(--autoria-linha, 1.6);
  }

  .editor-autoria-espelho,
  .editor-autoria-textarea {
    box-sizing: border-box;
    margin: 0;
    padding: var(--autoria-padding, 14px);
    border: 1px solid var(--code-default-border);
    border-radius: var(--autoria-raio, var(--radius-md));
    font: inherit;
    font-size: inherit;
    line-height: inherit;
    letter-spacing: normal;
    tab-size: var(--autoria-tab, 2);
    white-space: pre;
    overflow-wrap: normal;
    word-break: normal;
  }

  .editor-autoria-espelho {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border-color: transparent;
    background: var(--code-default-bg);
    color: transparent;
    pointer-events: none;
    user-select: none;
  }

  .editor-autoria-espelho mark {
    color: transparent;
    background: transparent;
    border-radius: 3px;
    -webkit-box-decoration-break: clone;
    box-decoration-break: clone;
  }

  .editor-autoria-espelho mark[data-autor='professor'] {
    background: var(--autoria-professor-fundo);
  }

  .editor-autoria-espelho mark[data-autor='aluno'] {
    background: var(--autoria-aluno-fundo);
  }

  .editor-autoria-textarea {
    position: relative;
    display: block;
    width: 100%;
    min-height: var(--autoria-altura-min, 220px);
    max-height: var(--autoria-altura-max, none);
    resize: vertical;
    background: transparent;
    color: var(--code-default-fg);
    caret-color: var(--code-default-fg);
    overflow: auto;
  }

  .editor-autoria-textarea:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: var(--autoria-foco-offset, 2px);
  }

  .editor-autoria[data-readonly='true'] .editor-autoria-textarea {
    opacity: 0.86;
    cursor: default;
  }
</style>
