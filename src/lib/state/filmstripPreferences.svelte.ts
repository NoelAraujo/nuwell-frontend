import { armazenamentoLocal } from '../windows/armazenamento';

const storage = armazenamentoLocal();
const KEY = 'nuwell-novo-frontend:mesa-de-slides';

export interface FilmstripPreferences {
  height: number;
  thumbnailSize: number;
  showTitles: boolean;
  collapsed: boolean;
  maximized: boolean;
}

const DEFAULTS: FilmstripPreferences = {
  height: 184,
  thumbnailSize: 148,
  showTitles: false,
  collapsed: false,
  maximized: false,
};

function ler(): FilmstripPreferences {
  try {
    const raw: unknown = JSON.parse(storage.ler(KEY) ?? 'null');
    if (!raw || typeof raw !== 'object') return { ...DEFAULTS };
    const value = raw as Partial<FilmstripPreferences>;
    return {
      height:
        typeof value.height === 'number' && Number.isFinite(value.height)
          ? Math.max(112, Math.min(480, value.height))
          : DEFAULTS.height,
      thumbnailSize:
        typeof value.thumbnailSize === 'number' && Number.isFinite(value.thumbnailSize)
          ? Math.max(100, Math.min(220, value.thumbnailSize))
          : DEFAULTS.thumbnailSize,
      showTitles: typeof value.showTitles === 'boolean' ? value.showTitles : DEFAULTS.showTitles,
      collapsed: typeof value.collapsed === 'boolean' ? value.collapsed : DEFAULTS.collapsed,
      maximized: typeof value.maximized === 'boolean' ? value.maximized : DEFAULTS.maximized,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

const saved = storage.ler(KEY);
const initial = ler();

class Preferences {
  height = $state(initial.height);
  thumbnailSize = $state(initial.thumbnailSize);
  showTitles = $state(initial.showTitles);

  gravar(collapsed: boolean) {
    storage.gravar(
      KEY,
      JSON.stringify({
        height: this.height,
        thumbnailSize: this.thumbnailSize,
        showTitles: this.showTitles,
        collapsed,
        maximized: this.maximized,
      } satisfies FilmstripPreferences),
    );
  }
  maximized = $state(initial.maximized);
}

export const filmstripPreferences = new Preferences();
export const filmstripCollapsedInitially: boolean | null = saved === null ? null : initial.collapsed;
