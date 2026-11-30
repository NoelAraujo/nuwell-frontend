// Leitura do texto de campos editáveis no DOM e agrupamento de linhas de
// código em blocos, usados pela edição inline e pelos fragmentos de código.

import { groupCodeLinesIntoBlocks } from '../slides/codeBlockGrouping';

/** Texto do campo editável, com `<br>` e fim de `<div>`/`<p>` virando quebra de linha. */
export function lerTextoDoCampo(root: HTMLElement): string {
  let text = '';
  const read = (node: Node) => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) text += child.nodeValue ?? '';
      else if (child.nodeType === Node.ELEMENT_NODE) {
        const childElement = child as HTMLElement;
        if (childElement.tagName === 'BR') text += '\n';
        else {
          read(childElement);
          if (childElement.tagName === 'DIV' || childElement.tagName === 'P') text += '\n';
        }
      }
    }
  };
  read(root);
  return text;
}

export function groupCodeLine(code: string, index: number): number {
  return groupCodeLinesIntoBlocks(code.split('\n').map((text) => ({ text })))[index];
}
