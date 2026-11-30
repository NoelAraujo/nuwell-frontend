export type TemaMermaid = 'claro' | 'escuro';

/** O app marca `<html data-theme="dark">`; ausência é o tema claro. */
export function temaAtual(): TemaMermaid {
  if (typeof document === 'undefined') return 'claro';
  return document.documentElement.dataset.theme === 'dark' ? 'escuro' : 'claro';
}

const PALETA: Record<TemaMermaid, Record<string, string>> = {
  claro: {
    painel: '#ffffff',
    canvas: '#f2f4f7',
    tinta: '#1e242b',
    linha: '#c7ced6',
    acento: '#0f6d8c',
  },
  escuro: {
    painel: '#171b20',
    canvas: '#0d0f12',
    tinta: '#eef1f5',
    linha: '#3b444d',
    acento: '#4fb3d4',
  },
};

function lerVariavel(nome: string, padrao: string): string {
  if (typeof document === 'undefined') return padrao;
  try {
    const valor = getComputedStyle(document.documentElement).getPropertyValue(nome).trim();
    return valor || padrao;
  } catch {
    return padrao;
  }
}

export function fonteMermaid(): string {
  return lerVariavel('--font-ui', 'system-ui, sans-serif');
}

/**
 * Variáveis de tema do Mermaid lidas dos tokens CSS do app. O diagrama fica com
 * o mesmo papel, tinta, linha e acento do slide claro/escuro.
 */
export function variaveisTema(tema: TemaMermaid): Record<string, string> {
  const paleta = PALETA[tema];
  const painel = lerVariavel('--panel', paleta.painel);
  const tinta = lerVariavel('--ink', paleta.tinta);
  const linha = lerVariavel('--line', paleta.linha);
  const acento = lerVariavel('--accent', paleta.acento);
  const canvas = lerVariavel('--canvas', paleta.canvas);
  return {
    background: 'transparent',
    primaryColor: painel,
    primaryTextColor: tinta,
    primaryBorderColor: linha,
    secondaryColor: painel,
    secondaryTextColor: tinta,
    secondaryBorderColor: linha,
    tertiaryColor: painel,
    tertiaryTextColor: tinta,
    tertiaryBorderColor: linha,
    mainBkg: painel,
    nodeBkg: painel,
    nodeBorder: linha,
    nodeTextColor: tinta,
    clusterBkg: canvas,
    clusterBorder: linha,
    lineColor: tinta,
    textColor: tinta,
    titleColor: tinta,
    edgeLabelBackground: painel,
    labelBoxBkgColor: painel,
    labelBoxBorderColor: linha,
    labelTextColor: tinta,
    actorBkg: painel,
    actorBorder: linha,
    actorTextColor: tinta,
    actorLineColor: linha,
    signalColor: tinta,
    signalTextColor: tinta,
    loopTextColor: tinta,
    noteBkgColor: canvas,
    noteTextColor: tinta,
    noteBorderColor: linha,
    classText: tinta,
    altBackground: canvas,
    compositeBackground: canvas,
    compositeBorder: linha,
    accent: acento,
  };
}
