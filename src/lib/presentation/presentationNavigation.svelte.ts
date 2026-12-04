/** Preferência de navegação da apresentação atual (salva em `deck.ndjson` → `cfg.rolarAntesDeAvancar`). */
export { persistScrollBeforeAdvance, readScrollBeforeAdvance } from './presentationNavigationPreferences';

class PresentationNavigation {
  scrollBeforeAdvance = $state(false);

  setScrollBeforeAdvance(value: boolean) {
    if (this.scrollBeforeAdvance === value) return;
    this.scrollBeforeAdvance = Boolean(value);
  }

  toggleScrollBeforeAdvance() {
    this.setScrollBeforeAdvance(!this.scrollBeforeAdvance);
  }

  aplicarDoDeck(value?: boolean) {
    this.scrollBeforeAdvance = Boolean(value);
  }
}

export const presentationNavigation = new PresentationNavigation();
