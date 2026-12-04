import type { Armazenamento } from '../windows/armazenamento';
import {
  gravarProporcaoApresentacao,
  lerProporcaoApresentacao,
  PRESENTATION_PROPORTION_DEFAULT,
  type PresentationProportionMode,
} from './presentationProportion';

function validarModo(value: unknown): PresentationProportionMode {
  return value === 'slide' ? 'slide' : PRESENTATION_PROPORTION_DEFAULT;
}

export class PresentationProportionPreferences {
  mode = $state<PresentationProportionMode>(PRESENTATION_PROPORTION_DEFAULT);

  constructor(private readonly storage: Armazenamento | null = null) {
    this.mode = storage ? lerProporcaoApresentacao(storage) : PRESENTATION_PROPORTION_DEFAULT;
  }

  setMode(value: string) {
    if (this.storage) {
      this.mode = gravarProporcaoApresentacao(this.storage, value);
    } else {
      if (value !== 'tela' && value !== 'slide') throw new Error('Invalid presentation proportion');
      this.mode = value;
    }
  }

  aplicarDoDeck(value?: string) {
    this.mode = validarModo(value);
  }
}

export function createPresentationProportionPreferences(storage?: Armazenamento) {
  return new PresentationProportionPreferences(storage ?? null);
}

export const presentationProportion = createPresentationProportionPreferences();
