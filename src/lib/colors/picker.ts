import './picker.css';

interface ColorPickerRuntime {
  closeColorPickerFor(root: Element): void;
}

type PickerWindow = Window & { NuwellStudioColors?: ColorPickerRuntime };
let loading: Promise<ColorPickerRuntime> | undefined;

/** Uma única roda de cores para componentes Svelte e estúdios com delegação DOM. */
export function loadColorPicker(): Promise<ColorPickerRuntime> {
  const runtime = (window as PickerWindow).NuwellStudioColors;
  if (runtime) return Promise.resolve(runtime);
  return (loading ??= new Promise<ColorPickerRuntime>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `${import.meta.env.BASE_URL}figure-studio/comum/cores.js`;
    script.onload = () => {
      const loaded = (window as PickerWindow).NuwellStudioColors;
      if (loaded) resolve(loaded);
      else {
        loading = undefined;
        reject(new Error('Seletor de cores indisponível.'));
      }
    };
    script.onerror = () => {
      script.remove();
      loading = undefined;
      reject(new Error('Não foi possível carregar o seletor de cores.'));
    };
    document.head.append(script);
  }));
}
