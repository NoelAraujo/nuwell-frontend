import { armazenamentoLocal, type Armazenamento } from '../windows/armazenamento';
import {
  gravarProporcaoApresentacao,
  lerProporcaoApresentacao,
  PRESENTATION_PROPORTION_DEFAULT,
  type PresentationProportionMode,
} from './presentationProportion';

export class PresentationProportionPreferences {
  mode = $state<PresentationProportionMode>(PRESENTATION_PROPORTION_DEFAULT);

  constructor(private readonly storage: Armazenamento = armazenamentoLocal()) {
    this.mode = lerProporcaoApresentacao(storage);
  }

  setMode(value: string) {
    this.mode = gravarProporcaoApresentacao(this.storage, value);
  }
}

export function createPresentationProportionPreferences(storage?: Armazenamento) {
  return new PresentationProportionPreferences(storage);
}

export const presentationProportion = createPresentationProportionPreferences();
