<script lang="ts">
  import Icon from '../../../components/Icon.svelte';
  import { idioma } from '../../../state/idioma.svelte';
  import type { DadosCena3d } from '../../../blocos/cena3d/modelo';
  import type { PecaMontagem } from '../../../cenas3d/tipos';
  import { editarPeca } from '../edicao';
  import { TIPOS_ACEITOS, enviarImagemDaCamada, problemaDaImagem } from '../imagemDaCamada';
  import { uiCena3d as ui } from '../ui.svelte';

  type Atualizar = (patch: Record<string, unknown>, unset?: string[]) => void;
  let {
    dados,
    atualizar,
    peca,
    projeto,
  }: { dados: DadosCena3d; atualizar: Atualizar; peca: PecaMontagem; projeto: string } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  let entrada: HTMLInputElement;
  let enviando = $state(false);
  let erro = $state('');

  async function trocarImagem(arquivo: File | undefined) {
    if (!arquivo) return;
    erro = problemaDaImagem(arquivo, pt) ?? '';
    if (erro) return;
    enviando = true;
    try {
      const imagem = await enviarImagemDaCamada(projeto, arquivo);
      ui.editar(dados, atualizar, (m) => editarPeca(m, peca.id, { imagem }));
    } catch (falha) {
      erro =
        falha instanceof Error
          ? falha.message
          : pt('Não foi possível enviar a imagem.', 'The image could not be uploaded.');
    } finally {
      enviando = false;
      entrada.value = '';
    }
  }
</script>

<div class="c3p-campo">
  <button type="button" class="c3p-grande primary" onclick={() => (ui.desenhando = peca.id)}>
    <Icon name="edit" />{pt('Desenhar nesta camada', 'Draw on this layer')}
  </button>
  <div class="c3p-linha-botoes">
    <button type="button" disabled={enviando || !projeto} onclick={() => entrada.click()}>
      <Icon name="image" />{enviando
        ? pt('Enviando…', 'Uploading…')
        : peca.imagem
          ? pt('Trocar imagem', 'Change image')
          : pt('Colocar imagem', 'Add an image')}
    </button>
    {#if peca.imagem}
      <button
        type="button"
        onclick={() => ui.editar(dados, atualizar, (m) => editarPeca(m, peca.id, { imagem: undefined }))}
      >
        {pt('Tirar imagem', 'Remove image')}
      </button>
    {/if}
  </div>
  {#if peca.imagem}<p class="c3p-nota">{peca.imagem}</p>{/if}
  {#if erro}<p class="c3p-erro" role="alert">{erro}</p>{/if}
  <input
    bind:this={entrada}
    type="file"
    hidden
    accept={TIPOS_ACEITOS}
    onchange={(e) => trocarImagem(e.currentTarget.files?.[0])}
  />
</div>
