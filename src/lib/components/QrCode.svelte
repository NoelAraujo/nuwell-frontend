<script lang="ts">
  import { matrizQr } from '../presentation/qr';

  interface Props {
    /** Conteúdo codificado no QR (o link de entrada da sessão). */
    texto: string;
    /** Rótulo acessível do desenho. */
    rotulo?: string;
  }
  let { texto, rotulo = 'QR Code' }: Props = $props();

  /** 4 módulos de margem clara: o leitor precisa dela para achar os cantos. */
  const QUIET_ZONE = 4;

  const matriz = $derived.by(() => {
    try {
      return matrizQr(texto);
    } catch {
      return null;
    }
  });
  const tamanho = $derived(matriz?.length ?? 21);
  const caminho = $derived.by(() => {
    if (!matriz) return '';
    const partes: string[] = [];
    matriz.forEach((linha, y) => {
      linha.forEach((escuro, x) => {
        if (escuro) partes.push(`M${x} ${y}h1v1h-1z`);
      });
    });
    return partes.join('');
  });
</script>

<svg
  class="qr-code"
  viewBox={`${-QUIET_ZONE} ${-QUIET_ZONE} ${tamanho + QUIET_ZONE * 2} ${tamanho + QUIET_ZONE * 2}`}
  role="img"
  aria-label={rotulo}
  shape-rendering="crispEdges"
>
  <rect x={-QUIET_ZONE} y={-QUIET_ZONE} width={tamanho + QUIET_ZONE * 2} height={tamanho + QUIET_ZONE * 2} fill="#fff"
  ></rect>
  <path d={caminho} fill="#000"></path>
</svg>
