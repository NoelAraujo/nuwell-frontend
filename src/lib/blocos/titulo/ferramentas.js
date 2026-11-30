// Dados e utilitários estáticos do editor de título (não dependem de estado).

export const esc = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
  );
export const normalize = (value) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
export const paths = {
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  undo: '<path d="M8 4 3 9l5 5M3 9h11a6 6 0 0 1 0 12"/>',
  redo: '<path d="m16 4 5 5-5 5M21 9H10a6 6 0 0 0 0 12"/>',
  minus: '<path d="M5 12h14"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  alert: '<path d="m12 3 10 18H2zM12 9v5M12 17v.1"/>',
  pin: '<path d="m9 3 6 0-1 6 4 4H6l4-4zM12 13v8"/>',
  arrow: '<path d="m9 5 7 7-7 7"/>',
  left: '<path d="M4 5h16M4 10h10M4 15h16M4 20h10"/>',
  center: '<path d="M4 5h16M7 10h10M4 15h16M7 20h10"/>',
  right: '<path d="M4 5h16M10 10h10M4 15h16M10 20h10"/>',
  accent: '<path d="m5 18 7-15 7 15M8 12h8M4 22h16"/>',
  highlight:
    '<path d="m11 8 6-6 5 5-6 6zM11 8l-2 3 4 4 3-2M10 12l-5 5v3h3l5-5M5 17l3 3"/><path d="m14 5 5 5"/><rect x="2" y="22" width="20" height="2" rx=".5" fill="var(--marker-color, #eee5d2)" stroke="none"/>',
  clear: '<path d="m4 14 9-10 8 7-9 10H7zM8 10l9 8M12 21h9"/>',
  content: '<path d="M5 5h14M5 10h14M5 15h9M5 20h7"/>',
  colors:
    '<path d="M12 3a9 9 0 1 0 0 18h1.2a1.8 1.8 0 0 0 1.2-3.1 1.8 1.8 0 0 1 1.2-3.1H18a3 3 0 0 0 3-3c0-4.9-4-8.8-9-8.8Z"/><circle cx="7.5" cy="10" r=".8"/><circle cx="11" cy="7" r=".8"/><circle cx="15.5" cy="8" r=".8"/>',
  layout:
    '<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2" fill="var(--panel)"/><circle cx="15" cy="12" r="2" fill="var(--panel)"/><circle cx="8" cy="18" r="2" fill="var(--panel)"/>',
  styles: '<rect x="5" y="5" width="14" height="15" rx="2"/><path d="M9 9h6M9 13h6M9 17h3M8 3h8"/>',
  finish:
    '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8m7.2 7.2 2.8 2.8m0-12.8-2.8 2.8m-7.2 7.2-2.8 2.8"/><circle cx="12" cy="12" r="3"/>',
  convert: '<path d="M4 7h12m0 0-3-3m3 3-3 3M20 17H8m0 0 3-3m-3 3 3 3"/>',
  read: '<path d="M12 6c-2-2-5-2-8-1v14c3-1 6-1 8 1m0-14c2-2 5-2 8-1v14c-3-1-6-1-8 1m0-14v14"/>',
};
export const icon = (name) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.arrow}</svg>`;
export const groupIcons = {
  Conteúdo: 'content',
  'Cores e contraste': 'colors',
  Disposição: 'layout',
  'Estilos reutilizáveis': 'styles',
  Acabamento: 'finish',
  Transformar: 'convert',
  Leitura: 'read',
};
export const tools = [
  {
    id: 'subtitle',
    group: 'Conteúdo',
    name: 'Mostrar subtítulo',
    terms: 'subtitulo ocultar esconder mostrar visivel texto',
  },
  {
    id: 'breaks',
    group: 'Conteúdo',
    name: 'Quebras de linha',
    terms: 'quebras linhas equilibrar balancear palavra sozinha viuva cortar texto longo',
  },
  {
    id: 'emphasis',
    group: 'Conteúdo',
    name: 'Destaque de palavras',
    terms: 'negrito trecho selecionar selecao palavras grifar marca texto destaque',
  },
  {
    id: 'titleColor',
    group: 'Cores e contraste',
    name: 'Cor do título',
    terms: 'cores cor titulo contraste legibilidade texto apagado dificil ler',
  },
  {
    id: 'subtitleColor',
    group: 'Cores e contraste',
    name: 'Cor do subtítulo',
    terms: 'cores cor subtitulo contraste legibilidade texto apagado dificil ler',
  },
  {
    id: 'background',
    group: 'Cores e contraste',
    name: 'Fundo do bloco',
    terms: 'fundo background cor transparencia opacidade',
  },
  {
    id: 'palettes',
    group: 'Cores e contraste',
    name: 'Combinações de cores',
    terms: 'paleta combinacao combinacoes cores tema contraste harmonizar',
  },
  {
    id: 'align',
    group: 'Disposição',
    name: 'Alinhamento',
    terms: 'alinhamento esquerda direita centro centralizar',
  },
  {
    id: 'gap',
    group: 'Disposição',
    name: 'Espaço até o subtítulo',
    terms: 'espaco espacamento distancia gap respiro mais espaco',
  },
  {
    id: 'vertical',
    group: 'Disposição',
    name: 'Posição vertical',
    terms: 'posicao vertical topo meio base altura alinhamento',
  },
  {
    id: 'padding',
    group: 'Disposição',
    name: 'Margens internas',
    terms: 'margens internas padding bordas respiro mais espaco',
  },
  {
    id: 'typography',
    group: 'Disposição',
    name: 'Entrelinha e respiro',
    terms: 'entrelinha linhas altura compacto padrao arejado espaco espaçamento cortar',
  },
  {
    id: 'styles',
    group: 'Estilos reutilizáveis',
    name: 'Salvar e reutilizar aparência',
    terms: 'estilo estilos salvar copiar aparencia reutilizar aplicar outros titulos secao',
  },
  {
    id: 'opacity',
    group: 'Acabamento',
    name: 'Opacidade do bloco',
    terms: 'opacidade transparencia transparente contraste apagado',
  },
  {
    id: 'radius',
    group: 'Acabamento',
    name: 'Cantos arredondados',
    terms: 'cantos raio arredondados arredondamento',
  },
  {
    id: 'border',
    group: 'Acabamento',
    name: 'Contorno',
    terms: 'contorno borda linha',
  },
  {
    id: 'convert',
    group: 'Transformar',
    name: 'Converter bloco',
    terms: 'converter transformar conversao tipo texto caixa',
  },
  {
    id: 'description',
    group: 'Leitura',
    name: 'Descrição acessível',
    terms: 'acessibilidade descricao leitor tela leitura alternativa',
  },
];
