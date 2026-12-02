<script lang="ts">
  import { onDestroy } from 'svelte';
  import EnunciadoAluno from './EnunciadoAluno.svelte';
  import { TIPOS_IMAGEM_RESPOSTA_ABERTA, validarImagemRespostaAberta } from '../formatacao';
  import { compactarFotoAlunoParaWebp } from '../midiaDoEnunciado';
  import type { OpenResponseActivityProgress } from '../../../backend/liveActivity';

  interface Props {
    progresso: OpenResponseActivityProgress;
    /** Texto já enviado, recuperado do servidor ao recarregar a página. */
    textoInicial?: string;
    /** Já enviou ao menos uma vez nesta atividade. */
    enviado?: boolean;
    enviando?: boolean;
    erro?: string | null;
    finalizada?: boolean;
    /** O professor pausou a sessão: o envio fica bloqueado. */
    pausada?: boolean;
    /** O aluno está digitando (já limitado pelo contêiner). */
    ondigitar?: (texto: string) => void;
    onenviar: (texto: string, imagem: File | null) => void;
  }
  let {
    progresso,
    textoInicial = '',
    enviado = false,
    enviando = false,
    erro = null,
    finalizada = false,
    pausada = false,
    ondigitar,
    onenviar,
  }: Props = $props();

  const payload = $derived(progresso.activity.payload);
  const maximo = $derived(payload.maxLength);
  const aceitaImagem = $derived(payload.allowImage);
  const aceitaTexto = $derived(payload.allowText !== false);
  // Valor inicial vindo do servidor (ex.: depois de recarregar); o aluno pode digitar por cima.
  let texto = $derived(textoInicial);
  let imagem = $state<File | null>(null);
  let previa = $state<string | null>(null);
  let erroImagem = $state<string | null>(null);

  const restante = $derived(maximo - Array.from(texto).length);
  const vazio = $derived((aceitaTexto ? !texto.trim() : true) && !imagem);

  async function escolherImagem(evento: Event & { currentTarget: HTMLInputElement }) {
    const arquivo = evento.currentTarget.files?.[0] ?? null;
    evento.currentTarget.value = '';
    erroImagem = null;
    if (!arquivo) return;
    const motivo = validarImagemRespostaAberta(arquivo);
    if (motivo) {
      erroImagem = motivo;
      return;
    }
    try {
      const compactada = await compactarFotoAlunoParaWebp(arquivo);
      removerImagem();
      imagem = compactada;
      previa = URL.createObjectURL(compactada);
    } catch (e) {
      erroImagem = e instanceof Error ? e.message : 'Não foi possível processar a imagem.';
    }
  }
  function removerImagem() {
    if (previa) URL.revokeObjectURL(previa);
    imagem = null;
    previa = null;
  }
  onDestroy(removerImagem);
</script>

<section class="aberta" aria-live="polite">
  <div class="aberta-enunciado"><EnunciadoAluno html={payload.promptHtml} texto={payload.prompt} /></div>

  {#if finalizada}
    <p class="aberta-resultado" data-resultado={enviado ? 'enviada' : 'sem-resposta'}>
      {enviado
        ? 'Atividade encerrada. Sua resposta foi enviada ao professor.'
        : 'Atividade encerrada. Você não enviou resposta.'}
    </p>
  {:else}
    <form
      class="aberta-form"
      onsubmit={(evento) => {
        evento.preventDefault();
        if (!vazio && !enviando && !pausada) onenviar(aceitaTexto ? texto : '', imagem);
      }}
    >
      {#if aceitaTexto}
        <label for="aberta-texto"><b>Sua resposta</b></label>
        <textarea
          id="aberta-texto"
          rows="6"
          maxlength={maximo}
          value={texto}
          disabled={enviando}
          placeholder="Escreva aqui…"
          oninput={(evento) => {
            texto = evento.currentTarget.value;
            ondigitar?.(texto);
          }}></textarea>
        <p class="aberta-contador" class:is-baixo={restante <= 20}>{restante} caracteres restantes</p>
      {/if}

      {#if aceitaImagem}
        <div class="aberta-foto">
          {#if previa}
            <div class="aberta-previa">
              <img src={previa} alt="Pré-visualização da foto anexada" /><button
                type="button"
                onclick={removerImagem}
                disabled={enviando || pausada}
              >
                Remover foto
              </button>
            </div>
          {:else}
            <label class="aberta-anexar">
              <input
                type="file"
                accept={TIPOS_IMAGEM_RESPOSTA_ABERTA.join(',')}
                capture="environment"
                onchange={escolherImagem}
                disabled={enviando || pausada}
              />
              <span>📷 Anexar foto</span>
            </label>
          {/if}
          {#if erroImagem}<p class="aberta-erro" role="alert">{erroImagem}</p>{/if}
        </div>
      {/if}

      {#if erro}<p class="aberta-erro" role="alert">{erro}</p>{/if}
      <button type="submit" class="aberta-enviar" disabled={vazio || enviando || pausada}>
        {enviando ? 'Enviando…' : enviado ? 'Reenviar resposta' : 'Enviar resposta'}
      </button>
      {#if enviado && !enviando}<p class="aberta-resultado" data-resultado="enviada">
          Resposta enviada. Você pode reenviar até o professor encerrar.
        </p>{/if}
    </form>
  {/if}
</section>

<style>
  .aberta {
    display: flex;
    flex-direction: column;
    gap: 16px;
    width: min(100%, 640px);
    margin-inline: auto;
    padding: 16px;
    box-sizing: border-box;
  }
  .aberta-enunciado {
    padding: 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--panel);
  }
  .aberta-form {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .aberta-form textarea {
    width: 100%;
    box-sizing: border-box;
    padding: 12px;
    border: 2px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--panel);
    color: var(--ink);
    font: inherit;
    resize: vertical;
    min-height: 8em;
  }
  .aberta-form textarea:focus-visible {
    outline: 3px solid color-mix(in srgb, var(--accent) 55%, transparent);
    outline-offset: 1px;
    border-color: var(--accent);
  }
  .aberta-contador {
    margin: 0;
    font-size: 0.85em;
    text-align: end;
    color: var(--muted);
  }
  .aberta-contador.is-baixo {
    color: var(--danger);
    font-weight: 700;
  }
  .aberta-anexar {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 48px;
    padding: 8px 16px;
    border: 2px dashed var(--line);
    border-radius: var(--radius-md);
    cursor: pointer;
    font-weight: 600;
  }
  .aberta-anexar input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
  }
  .aberta-anexar:focus-within {
    outline: 3px solid color-mix(in srgb, var(--accent) 55%, transparent);
    outline-offset: 2px;
  }
  .aberta-previa {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
  }
  .aberta-previa img {
    max-width: 100%;
    max-height: 240px;
    border-radius: var(--radius-md);
    border: 1px solid var(--line);
  }
  .aberta-previa button,
  .aberta-enviar {
    min-height: 44px;
    padding: 8px 18px;
    border-radius: var(--radius-md);
    border: 1px solid var(--line);
    background: var(--panel);
    color: var(--ink);
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  .aberta-enviar {
    border-color: var(--accent);
    background: var(--accent);
    color: #fff;
    min-height: 52px;
  }
  .aberta-enviar:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .aberta-erro {
    margin: 0;
    padding: 10px 12px;
    border-radius: var(--radius-sm);
    border: 1px solid color-mix(in srgb, var(--danger) 45%, transparent);
    background: color-mix(in srgb, var(--danger) 10%, transparent);
  }
  .aberta-resultado {
    margin: 0;
    text-align: center;
    font-weight: 600;
    color: var(--muted);
  }
  .aberta-resultado[data-resultado='sem-resposta'] {
    color: var(--danger);
  }
</style>
