/** Parte de um KeyboardEvent que importa aqui; facilita testar sem navegador. */
export interface TeclaPressionada {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

export interface Pedido {
  comando: string;
  /** Passo ou graus, quando o comando aceita. */
  valor?: number;
}

const PASSO = 1;
const PASSO_GRANDE = 10;
const GRAU = 1;
const GRAU_FINO = 0.1;

const COMANDO_DA_LETRA: Record<string, string> = {
  d: 'duplicar',
  c: 'copiar',
  v: 'colar',
  a: 'selecionarTudo',
};
const MOVER_COM_SETA: Record<string, string> = {
  ArrowLeft: 'moverEsquerda',
  ArrowRight: 'moverDireita',
  ArrowUp: 'moverFundo',
  ArrowDown: 'moverFrente',
};

function comControle(tecla: TeclaPressionada): Pedido | null {
  const letra = tecla.key.toLowerCase();
  if (letra === 'z') return { comando: tecla.shiftKey ? 'refazer' : 'desfazer' };
  if (letra === 'y') return { comando: 'refazer' };
  const comando = COMANDO_DA_LETRA[letra];
  return comando && !tecla.shiftKey ? { comando } : null;
}

/** Traduz uma tecla em um comando do editor; `null` quando a tecla não é nossa (ou há Alt, que fica para o navegador). */
export function resolverTecla(tecla: TeclaPressionada, temSelecao: boolean): Pedido | null {
  if (tecla.altKey) return null;
  if (tecla.ctrlKey || tecla.metaKey) return comControle(tecla);
  const { key, shiftKey } = tecla;
  if (key === 'Delete' || key === 'Backspace') return { comando: 'excluir' };
  if (key === 'F2') return { comando: 'renomear' };
  if (key === '[' || key === '{') return { comando: 'girarAntiHorario', valor: shiftKey ? GRAU_FINO : GRAU };
  if (key === ']' || key === '}') return { comando: 'girarHorario', valor: shiftKey ? GRAU_FINO : GRAU };
  if (key === 'PageUp') return { comando: 'subir', valor: shiftKey ? PASSO_GRANDE : PASSO };
  if (key === 'PageDown') return { comando: 'descer', valor: shiftKey ? PASSO_GRANDE : PASSO };
  const letra = key.toLowerCase();
  if (!shiftKey && letra === 'l') return { comando: 'travar' };
  if (!shiftKey && letra === 'h') return { comando: 'ocultar' };
  if (!shiftKey && letra === 'f') return { comando: 'centralizar' };
  if (!(key in MOVER_COM_SETA)) return null;
  if (!temSelecao) {
    if (key === 'ArrowLeft') return { comando: 'etapaAnterior' };
    return key === 'ArrowRight' ? { comando: 'etapaSeguinte' } : null;
  }
  return { comando: MOVER_COM_SETA[key]!, valor: shiftKey ? PASSO_GRANDE : PASSO };
}

/** Elementos em que as teclas são do próprio elemento: texto, números, listas, menus, abas. */
const SELETOR_PROPRIO =
  'input, textarea, select, [contenteditable="true"], [popover], [role="dialog"], [role="menu"], [role="spinbutton"], [role="slider"], [role="textbox"], [role="combobox"]';
const SELETOR_SETAS =
  '[role="menu"], [role="listbox"], [role="tablist"], [role="radiogroup"], [data-cena3d-setas], [role="spinbutton"], [role="slider"]';

/** O alvo do evento cuida da tecla sozinho (campo de texto, lista com setas, menu…)? */
export function teclaEDoAlvo(alvo: EventTarget | null, tecla: string): boolean {
  if (!(alvo instanceof Element)) return false;
  if (alvo.closest(SELETOR_PROPRIO)) return true;
  return tecla.startsWith('Arrow') && !!alvo.closest(SELETOR_SETAS);
}

/** Lista da folha de atalhos: teclas e o que fazem. */
export const LISTA_DE_ATALHOS: { grupo: [string, string]; itens: { teclas: string; texto: [string, string] }[] }[] = [
  {
    grupo: ['Na cena', 'In the scene'],
    itens: [
      { teclas: 'Clique', texto: ['Escolher uma peça ou marca', 'Choose a part or mark'] },
      { teclas: 'Shift + clique', texto: ['Somar ou tirar da escolha', 'Add to or remove from the choice'] },
      { teclas: 'Duplo clique', texto: ['Abrir o desenho de uma camada', 'Open a layer drawing'] },
      { teclas: 'Esc', texto: ['Soltar a marcação, o desenho, o menu e a escolha', 'Release marking, drawing, menu and choice'] },
    ],
  },
  {
    grupo: ['Mover e girar', 'Move and turn'],
    itens: [
      { teclas: '← → ↑ ↓', texto: ['Mover a escolha (Shift: 10)', 'Move the choice (Shift: 10)'] },
      { teclas: 'PageUp · PageDown', texto: ['Subir e descer (Shift: 10)', 'Raise and lower (Shift: 10)'] },
      { teclas: '[  ]', texto: ['Girar 1° (Shift: 0,1°)', 'Turn 1° (Shift: 0.1°)'] },
      { teclas: 'Ctrl + arrastar', texto: ['Girar a peça com o mouse', 'Turn the part with the mouse'] },
      { teclas: 'Ctrl + roda', texto: ['Mudar o tamanho da peça', 'Resize the part'] },
      { teclas: 'F', texto: ['Centralizar na peça', 'Center on the part'] },
    ],
  },
  {
    grupo: ['Editar', 'Edit'],
    itens: [
      { teclas: 'Ctrl + Z · Ctrl + Shift + Z', texto: ['Desfazer e refazer', 'Undo and redo'] },
      { teclas: 'Ctrl + C · Ctrl + V', texto: ['Copiar e colar peças', 'Copy and paste parts'] },
      { teclas: 'Ctrl + D', texto: ['Duplicar', 'Duplicate'] },
      { teclas: 'Ctrl + A', texto: ['Selecionar todas as peças', 'Select all parts'] },
      { teclas: 'Del', texto: ['Excluir', 'Delete'] },
      { teclas: 'L · H', texto: ['Travar e ocultar', 'Lock and hide'] },
      { teclas: 'F2', texto: ['Renomear', 'Rename'] },
      { teclas: '← →', texto: ['Sem nada escolhido: etapa anterior e seguinte', 'With nothing chosen: previous and next step'] },
    ],
  },
];
