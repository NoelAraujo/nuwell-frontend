/* Ícones das ferramentas dos estúdios. Compartilhados por navegação de opções,
   catálogo e headers de ferramenta — um desenho por id, tomado do mesmo traço. */

const P = (d) => d;

const ICONES = {
  /* genéricos */
  content: ["M5 5h14M5 10h14M5 15h9M5 20h7"],
  edit: ["M12 20h9", "M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z"],
  color: [
    "M12 3a9 9 0 1 0 0 18h1.2a1.8 1.8 0 0 0 1.2-3.1 1.8 1.8 0 0 1 1.2-3.1H18a3 3 0 0 0 3-3c0-4.9-4-8.8-9-8.8Z",
    "M7.5 8h.01",
    "M6 12h.01",
    "M9 16h.01",
  ],
  spacing: ["M4 6h16M4 12h10M4 18h16M17 10l3 2-3 2"],
  convert: ["M4 7h12m0 0-3-3m3 3-3 3", "M20 17H8m0 0 3-3m-3 3 3 3"],
  align: ["M4 6h16M7 10h10M4 14h16M7 18h10"],
  style: ["M4 6h16M4 12h10M4 18h16"],
  link: [
    "m10 13 4-4m-6 7-2 2a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0m2 1 2-2a4 4 0 0 1 6 6l-5 5a4 4 0 0 1-6 0",
  ],
  items: ["M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"],
  markers: ["M5 6h.01M9 6h12M5 12h.01M9 12h12M5 18h.01M9 18h12"],
  highlight: [
    "M12 3a9 9 0 1 0 0 18h1.2a1.8 1.8 0 0 0 1.2-3.1 1.8 1.8 0 0 1 1.2-3.1H18a3 3 0 0 0 3-3c0-4.9-4-8.8-9-8.8Z",
    "M7.5 8h.01",
    "M6 12h.01",
    "M9 16h.01",
  ],
  reorder: ["M8 6h13M8 12h13M8 18h13M3 6l1 1 2-2M3 12l1 1 2-2M3 18l1 1 2-2"],
  reveal: ["M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z", "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z"],
  padding: ["M4 4h16v16H4zM8 8h8v8H8z"],
  language: ["M4 5h16v14H4zM8 9l2 6m-4 0 2-6m7 0 3 6m-4-2h3"],
  run: ["m8 5 12 7-12 7z"],
  input: ["M4 6h16M4 12h10M4 18h16"],
  output: ["M4 4h16v16H4zM8 9l3 3-3 3m5 0h3"],
  source: ["M7 4H4v16h3M17 4h3v16h-3M10 8l-2 4 2 4m4-8 2 4-2 4"],
  diagnosis: ["M12 3 2 21h20L12 3Zm0 6v5m0 3v.1"],
  author: ["M20 21a8 8 0 0 0-16 0M12 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z"],
  format: ["M6 4h7a4 4 0 0 1 0 8H6zM6 12h8a4 4 0 0 1 0 8H6z"],
  value: ["M4 19V5m0 14h16M8 15l3-4 3 2 5-7"],
  progress: ["M4 7h16v10H4zM6 12h8"],
  count: ["M3 12a9 9 0 1 0 2.6-6.4M3 4v5h5"],

  /* título (produção + estúdio) */
  subtitle: ["M4 6h16", "M4 12h12", "M4 18h8"],
  breaks: ["M8 6h8M6 12h12M8 18h8", "M12 3v4M12 17v4"],
  emphasis: ["M6 4h8a4 4 0 0 1 0 8H6zM6 12h9a4 4 0 0 1 0 8H6zM3 8h2M3 16h2"],
  titleColor: [
    "M12 3a9 9 0 1 0 0 18h1.2a1.8 1.8 0 0 0 1.2-3.1 1.8 1.8 0 0 1 1.2-3.1H18a3 3 0 0 0 3-3c0-4.9-4-8.8-9-8.8Z",
    "M7.5 8h.01M6 12h.01M9 16h.01",
  ],
  subtitleColor: [
    "M12 3a9 9 0 1 0 0 18h1.2a1.8 1.8 0 0 0 1.2-3.1 1.8 1.8 0 0 1 1.2-3.1H18a3 3 0 0 0 3-3c0-4.9-4-8.8-9-8.8Z",
    "M8 9h.01M7 13h.01M10 17h.01",
  ],
  background: ["M4 5h16v14H4z", "M4 15l5-5 4 4 3-3 4 4"],
  palettes: ["M4 6h16M4 12h16M4 18h16", "M8 6v12M14 6v12"],
  gap: ["M4 5h16M4 19h16M12 9v6M10 11l-2 2 2 2M14 11l2 2-2 2"],
  vertical: ["M12 3v18", "M5 8h14M5 16h14", "M8 5l4-3 4 3M8 19l4 3 4-3"],
  typography: ["M4 6h16M4 12h12M4 18h8", "M18 15v5M16 17h4"],
  styles: ["M4 6h16v4H4zM4 14h16v4H4z", "M8 8h.01M8 16h.01"],
  opacity: ["M4 6h16M4 12h16M4 18h16", "M8 12h8"],
  radius: ["M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"],
  border: ["M5 5h14v14H5z", "M8 8h8v8H8z"],
  description: ["M4 6h16M4 12h16M4 18h10", "M16 18h4"],

  /* figura */
  replace: ["M4 7h4l2-2h4l2 2h4v12H4z", "M9 13h6M12 10v6"],
  crop: ["M6 2v14a2 2 0 0 0 2 2h14", "M2 6h14a2 2 0 0 1 2 2v14"],
  perspective: ["M4 8l8-4 8 4v8l-8 4-8-4z", "M4 8l8 4 8-4M12 12v8"],
  loupe: ["M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z", "m16 16 5 5", "M11 8v6M8 11h6"],
  adjust: ["M4 8h10M18 8h2M4 16h4M12 16h8", "M14 5v6M8 13v6"],
  caption: ["M4 6h16v12H4z", "M8 10h8M8 14h5"],

  /* tabela */
  structure: ["M3 4h18v16H3z", "M3 10h18M9 4v16M15 4v16"],
  sort: ["M8 6h12M8 12h8M8 18h4", "M3 6l1 1 2-2M3 12l1 1 2-2M3 18l1 1 2-2"],
  filter: ["M4 5h16l-6 8v5l-4 2v-7z"],
  chart: ["M4 3v17h17M7 16l4-7 4 4 5-8"],
  heatmap: ["M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"],
  insert: ["M4 6h16v12H4z", "M12 9v6M9 12h6"],

  /* equação */
  latex: ["M19 4H5l8 8-8 8h14"],
  plot: ["M4 3v17h17M7 16l4-7 4 4 5-8"],
  figure: ["M4 5h16v14H4z", "M7 15l3-3 2 2 3-4 2 3"],
  steps: ["M4 6h16M4 12h12M4 18h8", "M16 16l2 2 4-4"],
  matrix: ["M7 4H4v16h3M17 4h3v16h-3", "M8 8h8M8 12h8M8 16h5"],
};

/* mapa de sinônimos: ids de um estúdio para o desenho canônico */
const ALIAS = {
  colors: "color",
  mark: "highlight",
  annotate: "caption",
  notes: "caption",
  finish: "convert",
  read: "reveal",
};

export function iconeFerramenta(id) {
  const paths = ICONES[id] || ICONES[ALIAS[id]] || ICONES.content;
  const list = Array.isArray(paths) ? paths : [paths];
  return (
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    list.map((d) => `<path d="${P(d)}"/>`).join("") +
    "</svg>"
  );
}

export function caminhoIcone(id) {
  return ICONES[id] || ICONES[ALIAS[id]] || ICONES.content;
}

export default ICONES;

/* Acesso global para scripts clássicos (estudios que não são modules). */
if (typeof window !== "undefined") {
  window.NuwellStudioIcons = Object.freeze({
    icone: iconeFerramenta,
    caminho: caminhoIcone,
    ICONES,
  });
}
