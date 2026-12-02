import { armazenamentoLocal } from '../windows/armazenamento';
import { persistScrollBeforeAdvance, readScrollBeforeAdvance } from './presentationNavigationPreferences';
export { persistScrollBeforeAdvance, readScrollBeforeAdvance } from './presentationNavigationPreferences';

const storage = armazenamentoLocal();

class PresentationNavigation {
  scrollBeforeAdvance = $state(readScrollBeforeAdvance(storage));

  setScrollBeforeAdvance(value: boolean) {
    if (this.scrollBeforeAdvance === value) return;
    this.scrollBeforeAdvance = value;
    persistScrollBeforeAdvance(storage, this.scrollBeforeAdvance);
  }

  toggleScrollBeforeAdvance() {
    this.setScrollBeforeAdvance(!this.scrollBeforeAdvance);
  }
}

export const presentationNavigation = new PresentationNavigation();
