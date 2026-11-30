/**
 * O backend entrega `questionHtml`/`promptHtml` sem tratar o conteúdo: quem desenha na tela do aluno limpa. Lista de permissão:
 * só estas tags e atributos sobrevivem; o resto é desembrulhado (o texto fica) ou descartado (script, estilo, objetos).
 */
const TAGS_PERMITIDAS = new Set([
  'p',
  'br',
  'h2',
  'h3',
  'strong',
  'b',
  'em',
  'i',
  'u',
  'ul',
  'ol',
  'li',
  'blockquote',
  'cite',
  'pre',
  'code',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'figure',
  'figcaption',
  'img',
  'span',
  'div',
]);
const TAGS_DESCARTADAS = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'link',
  'meta',
  'base',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'svg',
  'math',
  'template',
  'noscript',
  'audio',
  'video',
  'source',
  'track',
  'canvas',
  'applet',
  'frame',
  'frameset',
]);

/** Imagens raster em `data:` ou caminho local `/api/...` sem path traversal (`..`) nem protocol-relative (`//`). */
const IMAGEM_RASTER_OU_API =
  /^(?:data:image\/(?:png|jpe?g|gif|webp)(?:;charset=[\w-]+)?(?:;base64)?,[a-z0-9+/=%._,-]+|\/api\/(?!\/)(?!.*\.\.)[a-z0-9/_.-]+)$/i;
const IMAGEM_SVG_DATA = /^data:image\/svg\+xml(?:;charset=[\w-]+)?(?:;base64)?,([^\s"'<>]+)$/i;
const CLASSE_PERMITIDA = /^atv-[a-z]+$/;
const LIMITE_LATEX = 4000;

/** Comandos LaTeX do MathLive que poderiam injetar links, atributos arbitrários ou estilos CSS no DOM. */
const COMANDOS_LATEX_BLOQUEADOS =
  /\\(?:href|url|htmlData|htmlStyle|htmlId|htmlClass|includegraphics)\b\s*(?:\{[^{}]*\})?/gi;

/** Remove comandos de hiperlink/atributos HTML e esquemas executáveis de uma expressão LaTeX e limita seu tamanho. */
export function sanitizarLatexEnunciado(latex: string): string {
  if (!latex || typeof latex !== 'string') return '';
  return latex
    .slice(0, LIMITE_LATEX)
    .replace(COMANDOS_LATEX_BLOQUEADOS, '')
    .replace(/(?:javascript|vbscript|data)\s*:/gi, '');
}

function decodificarPayloadSvgDataUrl(cabecalhoEConteudo: string): string | null {
  const virgula = cabecalhoEConteudo.indexOf(',');
  if (virgula < 0) return null;
  const cabecalho = cabecalhoEConteudo.slice(0, virgula).toLowerCase();
  const carga = cabecalhoEConteudo.slice(virgula + 1);
  try {
    if (cabecalho.includes(';base64')) {
      if (typeof atob === 'function') return atob(carga);
      return Buffer.from(carga, 'base64').toString('utf-8');
    }
    return decodeURIComponent(carga);
  } catch {
    return null;
  }
}

/** Verifica se uma URL `src` de `<img>` no enunciado é segura (raster, `/api/...` limpo ou SVG vetorial sem scripts/eventos). */
export function urlDeImagemEnunciadoSegura(valor: string): boolean {
  const limpo = valor.trim();
  // eslint-disable-next-line no-control-regex -- rejeita de propósito caracteres de controle na URL.
  if (!limpo || /[\x00-\x20]/.test(limpo)) return false;
  if (IMAGEM_RASTER_OU_API.test(limpo)) return true;
  if (!IMAGEM_SVG_DATA.test(limpo)) return false;
  const svgTexto = decodificarPayloadSvgDataUrl(limpo);
  if (!svgTexto) return false;
  // Bloqueia tags ativas, eventos inline ou URIs externas dentro do SVG serializado.
  if (/<\s*(?:script|foreignobject|iframe|object|embed|use|image|a)\b/i.test(svgTexto)) return false;
  if (/\bon[a-z]+\s*=|(?:javascript|vbscript|data:text)\s*:/i.test(svgTexto)) return false;
  return true;
}

function limparNo(no: Node): void {
  for (const filho of [...no.childNodes]) {
    if (filho.nodeType === 3) continue;
    if (filho.nodeType !== 1) {
      filho.parentNode?.removeChild(filho);
      continue;
    }
    const elemento = filho as Element;
    const nome = elemento.tagName.toLowerCase();
    if (TAGS_DESCARTADAS.has(nome)) {
      elemento.remove();
      continue;
    }
    limparNo(elemento);
    if (!TAGS_PERMITIDAS.has(nome)) {
      elemento.replaceWith(...[...elemento.childNodes]);
      continue;
    }
    for (const atributo of [...elemento.attributes]) {
      const chave = atributo.name.toLowerCase();
      const valor = atributo.value;
      const aceito =
        (chave === 'class' &&
          valor.trim().length > 0 &&
          valor
            .trim()
            .split(/\s+/)
            .every((classe) => CLASSE_PERMITIDA.test(classe))) ||
        (nome === 'span' && (chave === 'data-latex' || (chave === 'data-display' && /^[01]$/.test(valor)))) ||
        (nome === 'img' && ((chave === 'src' && urlDeImagemEnunciadoSegura(valor)) || chave === 'alt'));
      if (!aceito) {
        elemento.removeAttribute(atributo.name);
      } else if (nome === 'span' && chave === 'data-latex') {
        elemento.setAttribute('data-latex', sanitizarLatexEnunciado(valor));
      }
    }
    if (nome === 'img' && !elemento.getAttribute('src')) elemento.remove();
  }
}

/**
 * Fallback puro para ambientes sem `DOMParser` (ex.: testes unitários em Node):
 * remove tags descartadas com seu conteúdo e filtra tags/atributos fora da lista de permissão.
 */
function sanitizarSemDomParser(html: string): string {
  const padraoDescartadas = new RegExp(
    `<\\s*(${[...TAGS_DESCARTADAS].join('|')})\\b[^>]*>[\\s\\S]*?<\\s*\\/\\s*\\1\\s*>|<\\s*(${[...TAGS_DESCARTADAS].join('|')})\\b[^>]*\\/?>`,
    'gi',
  );
  let texto = html.replace(/<!--[\s\S]*?-->/g, '');
  let anterior = '';
  while (texto !== anterior) {
    anterior = texto;
    texto = texto.replace(padraoDescartadas, '');
  }
  return texto.replace(/<\/?([a-zA-Z0-9-]+)([^>]*)>/g, (completo, tagRaw: string, attrsRaw: string) => {
    const nome = tagRaw.toLowerCase();
    if (TAGS_DESCARTADAS.has(nome)) return '';
    if (!TAGS_PERMITIDAS.has(nome)) return '';
    if (completo.startsWith('</')) return nome === 'br' || nome === 'img' ? '' : `</${nome}>`;
    const pares: string[] = [];
    let temSrcValido = false;
    const regexAttr = /([a-zA-Z0-9:-]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    let match: RegExpExecArray | null;
    while ((match = regexAttr.exec(attrsRaw)) !== null) {
      const chave = match[1]!.toLowerCase();
      const valor = match[2] ?? match[3] ?? match[4] ?? '';
      if (
        chave === 'class' &&
        valor.trim().length > 0 &&
        valor
          .trim()
          .split(/\s+/)
          .every((c) => CLASSE_PERMITIDA.test(c))
      ) {
        pares.push(`class="${valor.trim()}"`);
      } else if (nome === 'span' && chave === 'data-latex') {
        const limpo = sanitizarLatexEnunciado(valor)
          .replace(/&/g, '&amp;')
          .replace(/"/g, '&quot;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
        pares.push(`data-latex="${limpo}"`);
      } else if (nome === 'span' && chave === 'data-display' && /^[01]$/.test(valor)) {
        pares.push(`data-display="${valor}"`);
      } else if (nome === 'img' && chave === 'src' && urlDeImagemEnunciadoSegura(valor)) {
        temSrcValido = true;
        pares.push(`src="${valor.trim().replace(/"/g, '&quot;')}"`);
      } else if (nome === 'img' && chave === 'alt') {
        pares.push(
          `alt="${valor.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}"`,
        );
      }
    }
    if (nome === 'img' && !temSrcValido) return '';
    return `<${nome}${pares.length ? ` ${pares.join(' ')}` : ''}>`;
  });
}

/** HTML limpo e seguro para `{@html}`. Usa `DOMParser` no navegador e fallback determinístico em Node. */
export function sanitizarEnunciadoHtml(html: string): string {
  if (!html || typeof html !== 'string') return '';
  if (typeof DOMParser !== 'undefined') {
    const documento = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
    limparNo(documento.body);
    return documento.body.innerHTML;
  }
  return sanitizarSemDomParser(html);
}
