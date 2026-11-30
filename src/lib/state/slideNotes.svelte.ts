/** Estado compartilhado do card de anotações entre a barra e o palco. */
class SlideNotesState {
  isOpen = $state(false);

  open() {
    this.isOpen = true;
  }

  close() {
    this.isOpen = false;
  }

  toggle() {
    this.isOpen = !this.isOpen;
  }
}

export const slideNotes = new SlideNotesState();
