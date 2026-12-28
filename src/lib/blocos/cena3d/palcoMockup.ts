// O que o slide e o HTML exportado dizem ao mockup em modo palco (mockups/formas-3d/src/core/embed.js).

interface Estudio {
  layers: { objects?: { fixture?: string; imagem?: string }[] }[];
  steps: { current: number };
  diagrama?: boolean;
}

export function mensagemDeAbrir(
  estudio: Record<string, unknown>,
  etapa: number,
  enderecoDaImagem: (arquivo: string) => string,
) {
  const { diagrama = false, ...cena } = JSON.parse(JSON.stringify(estudio)) as Estudio;
  const imagens = new Set<string>();
  const objetos = cena.layers.flatMap((l) => l.objects ?? []);
  for (const o of objetos) {
    if (!o.imagem) continue;
    o.imagem = enderecoDaImagem(o.imagem);
    imagens.add(o.imagem);
  }
  cena.steps.current = etapa;
  return {
    fonte: 'nuwell',
    tipo: 'abrir',
    cena: JSON.stringify(cena),
    imagens: [...imagens],
    mesa: objetos.some((o) => o.fixture === 'opt-mesa'),
    diagrama,
  };
}

/** Teclas apertadas com o foco dentro do iframe voltam para a apresentação. */
export function repassarTecla(quadro: HTMLIFrameElement, key: string) {
  quadro.blur();
  quadro.parentElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
}
