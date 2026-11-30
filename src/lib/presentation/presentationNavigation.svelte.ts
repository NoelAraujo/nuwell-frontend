import { armazenamentoLocal } from '../windows/armazenamento';
import { persistScrollBeforeAdvance, readScrollBeforeAdvance } from './presentationNavigationPreferences';
export { persistScrollBeforeAdvance, readScrollBeforeAdvance } from './presentationNavigationPreferences';

const storage = armazenamentoLocal();

class PresentationNavigation {
  scrollBeforeAdvance = $state(readScrollBeforeAdvance(storage));

  toggleScrollBeforeAdvance() {
    this.scrollBeforeAdvance = !this.scrollBeforeAdvance;
    persistScrollBeforeAdvance(storage, this.scrollBeforeAdvance);
  }
}

export const presentationNavigation = new PresentationNavigation();
