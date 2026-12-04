// Leitura/escrita WYSIWYG do texto de campos editáveis no DOM e agrupamento de linhas de
// código em blocos, usados pela edição inline e pelos fragmentos de código.

import { resolverCorInline, resolverParMarcador } from '../math/coresInline.ts';
import { parseRichText, type RichTextPart } from '../math/mathText.ts';
import { groupCodeLinesIntoBlocks } from '../slides/codeBlockGrouping.ts';

function escaparHtml(texto: string): string {
  return texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escaparAttr(texto: string): string {
  return escaparHtml(texto).replace(/"/g, '&quot;');
}

function textoLiteralParaHtml(texto: string): string {
  return escaparHtml(texto).replace(/\n/g, '<br>');
}

function renderizarPartesEditaveis(partes: readonly RichTextPart[]): string {
  let html = '';
  for (const parte of partes) {
    if ('formato' in parte) {
      if (parte.formato === 'cor' && parte.cor) {
        const css = resolverCorInline(parte.cor);
        const estilo = css ? ` style="color:${escaparAttr(css)}"` : '';
        html += `<span class="inline-color" data-inline-color="${escaparAttr(parte.cor)}"${estilo}>${renderizarPartesEditaveis(parte.partes)}</span>`;
        continue;
      }
      if (parte.formato === 'marcador' && parte.cor) {
        const par = resolverParMarcador(parte.cor);
        const estilo = par
          ? ` style="--mark-light:${escaparAttr(par.light)};--mark-dark:${escaparAttr(par.dark)}"`
          : '';
        html += `<mark class="inline-mark" data-inline-mark="${escaparAttr(parte.cor)}"${estilo}>${renderizarPartesEditaveis(parte.partes)}</mark>`;
        continue;
      }
      // Outros comandos (\textbf, \emph, etc.) mantêm sua sintaxe literal, mas renderizam cores internas visualmente.
      const mioloOriginal = parte.partes.map((p) => p.text).join('');
      const prefixo = parte.text.slice(0, parte.text.length - mioloOriginal.length - 1);
      html += `${textoLiteralParaHtml(prefixo)}${renderizarPartesEditaveis(parte.partes)}}`;
      continue;
    }
    html += textoLiteralParaHtml(parte.text);
  }
  return html;
}

/**
 * Converte o texto fonte em HTML editável para `contenteditable`: mostra `\textcolor`
 * e `\colorbox` já coloridos visualmente (sem expor o comando LaTeX no slide).
 */
export function textoParaHtmlEditavel(texto: string): string {
  if (!texto) return '';
  return renderizarPartesEditaveis(parseRichText(texto));
}

function lerNo(node: Node): string {
  let text = '';
  for (const child of node.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      text += child.nodeValue ?? '';
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      const el = child as HTMLElement;
      if (el.tagName === 'BR') {
        text += '\n';
      } else {
        let interno = lerNo(el);
        const cor = el.dataset.inlineColor?.trim();
        const marca = el.dataset.inlineMark?.trim();
        if (marca && interno) interno = `\\colorbox{${marca}}{${interno}}`;
        if (cor && interno) interno = `\\textcolor{${cor}}{${interno}}`;
        text += interno;
        if (el.tagName === 'DIV' || el.tagName === 'P') text += '\n';
      }
    }
  }
  return text;
}

/**
 * Texto do campo editável: `<br>` e fim de `<div>`/`<p>` viram quebra de linha, e
 * trechos coloridos (`data-inline-color` / `data-inline-mark`) voltam para `\textcolor`/`\colorbox`.
 */
export function lerTextoDoCampo(root: HTMLElement): string {
  return lerNo(root);
}

export function groupCodeLine(code: string, index: number): number {
  return groupCodeLinesIntoBlocks(code.split('\n').map((text) => ({ text })))[index];
}
