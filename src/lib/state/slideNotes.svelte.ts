import type { BlockId } from '../types';

/** Estado compartilhado do card de anotações/comentários entre o palco, a pílula do bloco e o material do aluno. */
class SlideNotesState {
  isOpen = $state(false);
  /** Quando preenchido, abre o card focado nos comentários vinculados a este bloco. */
  focusBlockId = $state<BlockId | null>(null);

  open() {
    this.isOpen = true;
  }

  openForBlock(blockId: BlockId) {
    this.focusBlockId = blockId;
    this.isOpen = true;
  }

  clearFocusBlock() {
    this.focusBlockId = null;
  }

  close() {
    this.isOpen = false;
    this.focusBlockId = null;
  }

  toggle() {
    if (this.isOpen) {
      this.close();
    } else {
      this.focusBlockId = null;
      this.isOpen = true;
    }
  }
}

export const slideNotes = new SlideNotesState();
