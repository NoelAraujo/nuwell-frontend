<script lang="ts">
  import { untrack } from 'svelte';
  import { nomeValido, urlDaImagem } from '../../deck/projetos.ts';
  import { mensagemDeAbrir, repassarTecla } from './palcoMockup.ts';

  /** A cena do bloco desenhada pelo próprio mockup de formas 3D, sem os painéis. */
  let {
    estudio,
    etapa,
    girar,
    projeto,
    reserva,
  }: {
    estudio: Record<string, unknown>;
    etapa: number;
    girar: boolean;
    projeto: string;
    /** Altura do cartão da etapa: a cena fica acima dele. */
    reserva: number;
  } = $props();

  let quadro = $state<HTMLIFrameElement>();
  let aberta = $state(false);
  let mostrada = -1;

  const enviar = (mensagem: object) => quadro?.contentWindow?.postMessage(mensagem, location.origin);

  function abrir() {
    mostrada = untrack(() => etapa);
    enviar(mensagemDeAbrir(estudio, mostrada, (nome) => (nomeValido(projeto) ? urlDaImagem(projeto, nome) : nome)));
  }

  function mensagem({ source, data }: MessageEvent) {
    if (!quadro || source !== quadro.contentWindow || data?.fonte !== 'formas3d') return;
    if (data.tipo === 'pronto') abrir();
    else if (data.tipo === 'aberto') aberta = true;
    else if (data.tipo === 'tecla') repassarTecla(quadro, data.key);
  }

  $effect(() => {
    void estudio;
    if (untrack(() => aberta)) abrir();
  });
  $effect(() => {
    if (!aberta || etapa === mostrada) return;
    mostrada = etapa;
    enviar({ fonte: 'nuwell', tipo: 'etapa', etapa });
  });
</script>

<svelte:window onmessage={mensagem} />

<iframe
  bind:this={quadro}
  src={`${import.meta.env.BASE_URL}formas3d/index.html?palco=1`}
  title="3D"
  tabindex="-1"
  class:gira={girar}
  style:height={`calc(100% - ${reserva}px)`}
></iframe>

<style>
  iframe {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    border: 0;
    color-scheme: normal;
    pointer-events: none;
  }
  .gira {
    pointer-events: auto;
  }
</style>
