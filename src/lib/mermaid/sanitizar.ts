/**
 * Allowlist estrita para o SVG do Mermaid.
 *
 * Roda sem DOM (Node puro, teste) e de novo no navegador depois do DOMPurify:
 * qualquer tag/atributo fora da lista é descartado. Elementos perigosos
 * (`script`, `foreignObject`, `iframe`, `image`…) somem com a subárvore; `a`
 * perde a tag mas mantém o texto. Handlers `on*`, `href`/`xlink:href` sem `#`
 * e CSS com `@import`/`javascript:`/`url()` remoto não passam.
 */

const TAGS_PERMITIDAS = new Set([
  'svg',
  'g',
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'textpath',
  'defs',
  'marker',
  'clippath',
  'mask',
  'pattern',
  'lineargradient',
  'radialgradient',
  'stop',
  'filter',
  'fegaussianblur',
  'feoffset',
  'feblend',
  'fecolormatrix',
  'fecomponenttransfer',
  'fefuncr',
  'fefuncg',
  'fefuncb',
  'fefunca',
  'fedropshadow',
  'femerge',
  'femergenode',
  'feflood',
  'fecomposite',
  'feturbulence',
  'fedisplacementmap',
  'femorhology',
  'feconvolvematrix',
  'fediffuselighting',
  'fespecularlighting',
  'fedistantlight',
  'fepointlight',
  'fespotlight',
  'symbol',
  'use',
  'title',
  'desc',
  'style',
  'animate',
  'animatetransform',
  'animatemotion',
  'set',
]);

/** Tags cujo conteúdo inteiro é descartado (não basta remover a tag). */
const TAGS_COM_SUBARVORE_DESCARTADA = new Set([
  'script',
  'foreignobject',
  'iframe',
  'object',
  'embed',
  'audio',
  'video',
  'canvas',
  'image',
  'img',
  'picture',
  'source',
  'math',
  'form',
  'input',
  'button',
  'select',
  'textarea',
  'template',
  'noscript',
]);

const ATRIBUTOS_PERMITIDOS = new Set([
  'd',
  'x',
  'y',
  'dx',
  'dy',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'width',
  'height',
  'viewbox',
  'preserveaspectratio',
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'stroke-opacity',
  'opacity',
  'transform',
  'transform-origin',
  'text-anchor',
  'dominant-baseline',
  'alignment-baseline',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'font-variant',
  'font-stretch',
  'letter-spacing',
  'word-spacing',
  'text-decoration',
  'text-rendering',
  'white-space',
  'direction',
  'unicode-bidi',
  'writing-mode',
  'class',
  'id',
  'style',
  'version',
  'xmlns',
  'xmlns:xlink',
  'marker-start',
  'marker-mid',
  'marker-end',
  'markerwidth',
  'markerheight',
  'markerunits',
  'orient',
  'refx',
  'refy',
  'points',
  'offset',
  'stop-color',
  'stop-opacity',
  'gradientunits',
  'gradienttransform',
  'spreadmethod',
  'patternunits',
  'patterncontentunits',
  'patterntransform',
  'clip-path',
  'clip-rule',
  'mask',
  'filter',
  'filterunits',
  'primitiveunits',
  'in',
  'in2',
  'stddeviation',
  'result',
  'mode',
  'values',
  'type',
  'tablevalues',
  'slope',
  'intercept',
  'amplitude',
  'exponent',
  'basefrequency',
  'numoctaves',
  'seed',
  'scale',
  'xchannelselector',
  'ychannelselector',
  'aria-label',
  'role',
  'focusable',
  'overflow',
  'paint-order',
  'vector-effect',
  'shape-rendering',
  'color-interpolation',
  'color-interpolation-filters',
  'flood-color',
  'flood-opacity',
  'lighting-color',
  'surfacescale',
  'specularconstant',
  'specularexponent',
  'kernelmatrix',
  'order',
  'divisor',
  'bias',
  'targetx',
  'targety',
  'edgemode',
  'rotate',
  'dur',
  'begin',
  'end',
  'repeatcount',
  'keytimes',
  'keysplines',
  'calcmode',
  'attributename',
  'additive',
  'accumulate',
  'from',
  'to',
  'by',
  'path',
  'keypoints',
  'systemlanguage',
  'lengthadjust',
  'textlength',
  'startoffset',
  'method',
  'spacing',
  'side',
]);

const ATRIBUTOS_URL = new Set(['href', 'xlink:href']);
const VALOR_ID = /^[A-Za-z0-9_.:-]+$/;
const VALOR_CLASSE = /^[A-Za-z0-9_\s.:-]+$/;
const VALOR_HREF = /^#[A-Za-z0-9_.:-]+$/;
/** Compacta espaços/controles antes de procurar esquemas perigosos. */
// eslint-disable-next-line no-control-regex -- remoção intencional de controles/espaços em sanitização.
const compactar = (valor: string) => valor.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
const temEsquemaPerigoso = (valor: string) => /(?:javascript|vbscript|data:text\/html|file):/i.test(compactar(valor));

function sanitizarCss(css: string): string {
  return (
    css
      // eslint-disable-next-line no-control-regex -- remoção intencional de controles em CSS sanitizado.
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
      .replace(/&#(?:x[0-9a-f]+|[0-9]+);?/gi, '')
      .replace(/@import[\s\S]*?(?:;|$)/gi, '')
      .replace(/@namespace[\s\S]*?(?:;|$)/gi, '')
      .replace(/expression\s*\(/gi, '')
      .replace(/(?:java|vb)script\s*:/gi, '')
      .replace(/-moz-binding\s*:/gi, '')
      .replace(/\bbehavior\s*:/gi, '')
      .replace(/https?:\/\/[^\s)'";]*/gi, '')
      .replace(/\/\/[^\s)'";]*/g, '')
      .replace(/</g, '')
      .replace(/url\(\s*(['"]?)([^)'"]*)\1\s*\)/gi, (achado, _aspas: string, url: string) =>
        /^\s*#/.test(url) ? achado : 'none',
      )
  );
}

function escaparTexto(texto: string): string {
  // `&` fica como veio: entidades existentes continuam válidas e, em posição de
  // texto, uma entidade que decodifique para `<` não vira markup.
  return texto.replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escaparAtributo(valor: string): string {
  return valor.replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function copiarAteFimDaTag(svg: string, inicio: number): number {
  let aspa = '';
  for (let i = inicio; i < svg.length; i += 1) {
    const caractere = svg[i]!;
    if (aspa) {
      if (caractere === aspa) aspa = '';
      continue;
    }
    if (caractere === '"' || caractere === "'") aspa = caractere;
    else if (caractere === '>') return i;
  }
  return -1;
}

interface AtributoLido {
  nome: string;
  valor: string;
}

function lerAtributos(fonte: string): AtributoLido[] {
  const atributos: AtributoLido[] = [];
  let i = 0;
  while (i < fonte.length) {
    while (i < fonte.length && /\s/.test(fonte[i]!)) i += 1;
    if (i >= fonte.length) break;
    const inicio = i;
    while (i < fonte.length && !/[\s=/>]/.test(fonte[i]!)) i += 1;
    const nome = fonte.slice(inicio, i);
    if (!nome) {
      i += 1;
      continue;
    }
    while (i < fonte.length && /\s/.test(fonte[i]!)) i += 1;
    if (fonte[i] !== '=') {
      atributos.push({ nome, valor: '' });
      continue;
    }
    i += 1;
    while (i < fonte.length && /\s/.test(fonte[i]!)) i += 1;
    const aspa = fonte[i];
    if (aspa === '"' || aspa === "'") {
      i += 1;
      const inicioValor = i;
      while (i < fonte.length && fonte[i] !== aspa) i += 1;
      atributos.push({ nome, valor: fonte.slice(inicioValor, i) });
      if (fonte[i] === aspa) i += 1;
    } else {
      const inicioValor = i;
      while (i < fonte.length && !/[\s>]/.test(fonte[i]!)) i += 1;
      atributos.push({ nome, valor: fonte.slice(inicioValor, i) });
    }
  }
  return atributos;
}

function filtrarAtributo({ nome, valor }: AtributoLido): string | null {
  const chave = nome.toLowerCase();
  if (chave.startsWith('on') || !ATRIBUTOS_PERMITIDOS.has(chave)) return null;
  if (valor.includes('&#') || temEsquemaPerigoso(valor)) return null;
  if (ATRIBUTOS_URL.has(chave)) {
    if (!VALOR_HREF.test(valor.trim())) return null;
    return `${nome}="${escaparAtributo(valor.trim())}"`;
  }
  if (chave === 'id' && !VALOR_ID.test(valor)) return null;
  if (chave === 'class' && !VALOR_CLASSE.test(valor)) return null;
  if (chave === 'style') {
    const css = sanitizarCss(valor).trim();
    return css ? `${nome}="${escaparAtributo(css)}"` : null;
  }
  return `${nome}="${escaparAtributo(valor)}"`;
}

function fimDaSubarvore(svg: string, inicio: number, alvo: string): number {
  let profundidade = 1;
  let i = inicio;
  while (i < svg.length) {
    const lt = svg.indexOf('<', i);
    if (lt < 0) return svg.length;
    if (svg.startsWith('<!--', lt)) {
      const fim = svg.indexOf('-->', lt + 4);
      i = fim < 0 ? svg.length : fim + 3;
      continue;
    }
    const gt = copiarAteFimDaTag(svg, lt + 1);
    if (gt < 0) return svg.length;
    const bruto = svg.slice(lt + 1, gt).trim();
    if (bruto.startsWith('/')) {
      const nome = /^\/\s*([A-Za-z][\w:.-]*)/.exec(bruto)?.[1]?.toLowerCase();
      if (nome === alvo) {
        profundidade -= 1;
        if (profundidade === 0) return gt + 1;
      }
    } else {
      const nome = /^([A-Za-z][\w:.-]*)/.exec(bruto)?.[1]?.toLowerCase();
      if (nome === alvo && !/\/\s*$/.test(bruto)) profundidade += 1;
    }
    i = gt + 1;
  }
  return svg.length;
}

/** Remove tudo que não está na allowlist. Devolve uma string SVG/XML. */
export function sanitizarSvg(svg: string): string {
  const pilha: Array<{ nome: string; minusculo: string }> = [];
  const saida: string[] = [];
  let i = 0;

  while (i < svg.length) {
    const lt = svg.indexOf('<', i);
    if (lt < 0) {
      saida.push(escaparTexto(svg.slice(i)));
      break;
    }
    if (lt > i) saida.push(escaparTexto(svg.slice(i, lt)));

    if (svg.startsWith('<!--', lt)) {
      const fim = svg.indexOf('-->', lt + 4);
      i = fim < 0 ? svg.length : fim + 3;
      continue;
    }
    if (svg.startsWith('<![CDATA[', lt)) {
      const fim = svg.indexOf(']]>', lt + 9);
      saida.push(escaparTexto(svg.slice(lt + 9, fim < 0 ? svg.length : fim)));
      i = fim < 0 ? svg.length : fim + 3;
      continue;
    }
    if (svg.startsWith('<?', lt) || svg.startsWith('<!', lt)) {
      const fim = copiarAteFimDaTag(svg, lt + 1);
      i = fim < 0 ? svg.length : fim + 1;
      continue;
    }

    const gt = copiarAteFimDaTag(svg, lt + 1);
    if (gt < 0) break;
    const bruto = svg.slice(lt + 1, gt).trim();
    const fechamento = bruto.startsWith('/');
    const corpo = fechamento ? bruto.slice(1).trim() : bruto;
    const autoFechado = !fechamento && /\/\s*$/.test(corpo);
    const semBarra = autoFechado ? corpo.replace(/\/\s*$/, '').trim() : corpo;
    const nome = /^([A-Za-z][\w:.-]*)/.exec(semBarra)?.[1];

    if (!nome) {
      i = gt + 1;
      continue;
    }
    const minusculo = nome.toLowerCase();

    if (fechamento) {
      const indice = pilha.map((item) => item.minusculo).lastIndexOf(minusculo);
      if (indice >= 0) {
        while (pilha.length > indice) {
          const aberto = pilha.pop()!;
          saida.push(`</${aberto.nome}>`);
        }
      }
      i = gt + 1;
      continue;
    }

    if (TAGS_COM_SUBARVORE_DESCARTADA.has(minusculo)) {
      i = autoFechado ? gt + 1 : fimDaSubarvore(svg, gt + 1, minusculo);
      continue;
    }
    if (!TAGS_PERMITIDAS.has(minusculo)) {
      // Tags desconhecidas (inclusive HTML) não viram markup: a tag some e o
      // conteúdo continua sendo analisado (texto fica, tag perigosa já caiu acima).
      i = gt + 1;
      continue;
    }

    if (minusculo === 'style') {
      const restante = svg.slice(gt + 1);
      const fechamentoStyle = /<\/style\s*>/i.exec(restante);
      const css = fechamentoStyle ? restante.slice(0, fechamentoStyle.index) : restante;
      saida.push(`<${nome}>${sanitizarCss(css)}</${nome}>`);
      i = fechamentoStyle ? gt + 1 + fechamentoStyle.index + fechamentoStyle[0].length : svg.length;
      continue;
    }

    const atributos = lerAtributos(semBarra.slice(nome.length))
      .map(filtrarAtributo)
      .filter((atributo): atributo is string => atributo !== null);
    saida.push(`<${nome}${atributos.length ? ` ${atributos.join(' ')}` : ''}${autoFechado ? '/' : ''}>`);
    if (!autoFechado) pilha.push({ nome, minusculo });
    i = gt + 1;
  }

  while (pilha.length) {
    const aberto = pilha.pop()!;
    saida.push(`</${aberto.nome}>`);
  }
  return saida.join('');
}

/** Configuração do DOMPurify (segunda camada, só no navegador). */
export const CONFIG_DOMPURIFY = {
  USE_PROFILES: { svg: true, svgFilters: true },
  FORBID_TAGS: [
    'script',
    'foreignObject',
    'iframe',
    'object',
    'embed',
    'audio',
    'video',
    'canvas',
    'image',
    'img',
    'a',
  ],
  FORBID_ATTR: ['src', 'href', 'xlink:href', 'formaction', 'action', 'poster', 'background', 'srcdoc'],
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: true,
  KEEP_CONTENT: false,
  RETURN_TRUSTED_TYPE: false,
} as const;
