import type { Armazenamento } from '../windows/armazenamento';
import type { EntornoDoDeck } from '../deck/configuracoesDeck';

const PREFERENCES_KEY = 'nuwell-novo-frontend:presentation-surround';
const IMAGE_KEY = 'nuwell-novo-frontend:presentation-surround-image';
export const MAX_PRESENTATION_IMAGE_BYTES = 512 * 1024;
const MAX_IMAGE_DATA_URL_LENGTH = Math.ceil(MAX_PRESENTATION_IMAGE_BYTES / 3) * 4 + 64;
const IMAGE_DATA_URL_PATTERN = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const POSITIONS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const;

export type PresentationImagePosition = (typeof POSITIONS)[number];

interface PresentationSurroundSettings {
  intensity: number;
  imageSize: number;
  imageOpacity: number;
  imagePosition: PresentationImagePosition;
}

const DEFAULTS: PresentationSurroundSettings = {
  intensity: 100,
  imageSize: 12,
  imageOpacity: 25,
  imagePosition: 'top-right',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function boundedInteger(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.min(max, Math.round(value)))
    : fallback;
}

function isPosition(value: unknown): value is PresentationImagePosition {
  return typeof value === 'string' && POSITIONS.some((position) => position === value);
}

function readSettings(storage: Armazenamento): PresentationSurroundSettings {
  const raw = storage.ler(PREFERENCES_KEY);
  if (!raw) return { ...DEFAULTS };
  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value)) return { ...DEFAULTS };
    return {
      intensity: boundedInteger(value.intensity, 0, 100, DEFAULTS.intensity),
      imageSize: boundedInteger(value.imageSize, 4, 30, DEFAULTS.imageSize),
      imageOpacity: boundedInteger(value.imageOpacity, 0, 100, DEFAULTS.imageOpacity),
      imagePosition: isPosition(value.imagePosition) ? value.imagePosition : DEFAULTS.imagePosition,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

function validarImagem(value: unknown): string | null {
  return typeof value === 'string' && value.length <= MAX_IMAGE_DATA_URL_LENGTH && IMAGE_DATA_URL_PATTERN.test(value)
    ? value
    : null;
}

function readImage(storage: Armazenamento): string | null {
  return validarImagem(storage.ler(IMAGE_KEY));
}

export class PresentationSurroundPreferences {
  intensity = $state(DEFAULTS.intensity);
  imageSize = $state(DEFAULTS.imageSize);
  imageOpacity = $state(DEFAULTS.imageOpacity);
  imagePosition = $state<PresentationImagePosition>(DEFAULTS.imagePosition);
  image = $state<string | null>(null);

  constructor(private readonly storage: Armazenamento | null = null) {
    if (storage) {
      const settings = readSettings(storage);
      this.intensity = settings.intensity;
      this.imageSize = settings.imageSize;
      this.imageOpacity = settings.imageOpacity;
      this.imagePosition = settings.imagePosition;
      this.image = readImage(storage);
    }
  }

  get color() {
    return `color-mix(in srgb, var(--n-900) ${100 - this.intensity}%, var(--accent) ${this.intensity}%)`;
  }

  setIntensity(value: number) {
    this.update({ intensity: boundedInteger(value, 0, 100, this.intensity) });
  }

  setImageSize(value: number) {
    this.update({ imageSize: boundedInteger(value, 4, 30, this.imageSize) });
  }

  setImageOpacity(value: number) {
    this.update({ imageOpacity: boundedInteger(value, 0, 100, this.imageOpacity) });
  }

  setImagePosition(value: string) {
    if (!isPosition(value)) throw new Error('Invalid presentation image position');
    this.update({ imagePosition: value });
  }

  setImage(value: string | null) {
    if (value !== null && (value.length > MAX_IMAGE_DATA_URL_LENGTH || !IMAGE_DATA_URL_PATTERN.test(value))) {
      throw new Error('Invalid presentation image');
    }
    if (this.storage) {
      if (value === null) this.storage.remover(IMAGE_KEY);
      else this.storage.gravar(IMAGE_KEY, value);
      if (this.storage.ler(IMAGE_KEY) !== value) throw new Error('Could not persist presentation image');
    }
    this.image = value;
  }

  aplicarDoDeck(cfg?: EntornoDoDeck) {
    this.intensity = boundedInteger(cfg?.intensidade, 0, 100, DEFAULTS.intensity);
    this.imageSize = boundedInteger(cfg?.tamanhoImagem, 4, 30, DEFAULTS.imageSize);
    this.imageOpacity = boundedInteger(cfg?.opacidadeImagem, 0, 100, DEFAULTS.imageOpacity);
    this.imagePosition = isPosition(cfg?.posicaoImagem) ? cfg.posicaoImagem : DEFAULTS.imagePosition;
    this.image = validarImagem(cfg?.imagem ?? null);
  }

  private update(patch: Partial<PresentationSurroundSettings>) {
    const next = {
      intensity: patch.intensity ?? this.intensity,
      imageSize: patch.imageSize ?? this.imageSize,
      imageOpacity: patch.imageOpacity ?? this.imageOpacity,
      imagePosition: patch.imagePosition ?? this.imagePosition,
    };
    if (this.storage) {
      const encoded = JSON.stringify(next);
      this.storage.gravar(PREFERENCES_KEY, encoded);
      if (this.storage.ler(PREFERENCES_KEY) !== encoded) throw new Error('Could not persist presentation settings');
    }
    this.intensity = next.intensity;
    this.imageSize = next.imageSize;
    this.imageOpacity = next.imageOpacity;
    this.imagePosition = next.imagePosition;
  }
}

export function createPresentationSurroundPreferences(storage?: Armazenamento) {
  return new PresentationSurroundPreferences(storage ?? null);
}

export const presentationSurround = createPresentationSurroundPreferences();
