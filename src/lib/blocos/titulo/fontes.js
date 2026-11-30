// This catalog contains metadata only. Font files come directly from Google Fonts.
export const fonts = [
  { id: '', name: 'Fonte do tema', family: '' },
  { id: 'inter', name: 'Inter', family: 'Inter' },
  { id: 'roboto', name: 'Roboto', family: 'Roboto' },
  { id: 'open-sans', name: 'Open Sans', family: 'Open Sans' },
  { id: 'montserrat', name: 'Montserrat', family: 'Montserrat' },
  { id: 'lato', name: 'Lato', family: 'Lato' },
  { id: 'lora', name: 'Lora', family: 'Lora' },
  { id: 'merriweather', name: 'Merriweather', family: 'Merriweather' },
  { id: 'playfair-display', name: 'Playfair Display', family: 'Playfair Display' },
];

export const fontFor = (id) => fonts.find((font) => font.id === id);
const requests = new Map();

export function loadFont(id) {
  const font = fontFor(id);
  if (!font) return Promise.reject(new Error('Fonte desconhecida'));
  if (!font.family) return Promise.resolve();
  if (requests.has(id)) return requests.get(id);
  const request = new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    const family = encodeURIComponent(font.family).replace(/%20/g, '+');
    link.href = `https://fonts.googleapis.com/css2?family=${family}:wght@400;700&display=swap`;
    const timer = setTimeout(() => fail(), 15000);
    const fail = () => {
      clearTimeout(timer);
      link.onload = link.onerror = null;
      link.remove();
      reject(new Error(`Não foi possível carregar ${font.name}`));
    };
    link.onerror = fail;
    link.onload = async () => {
      try {
        const faces = await Promise.all([
          document.fonts.load(`400 20px "${font.family}"`, 'Árvore ação'),
          document.fonts.load(`700 20px "${font.family}"`, 'Árvore ação'),
        ]);
        if (faces.some((weights) => !weights.length)) return fail();
        clearTimeout(timer);
        link.onload = link.onerror = null;
        resolve();
      } catch {
        fail();
      }
    };
    document.head.append(link);
  }).catch((error) => {
    requests.delete(id);
    throw error;
  });
  requests.set(id, request);
  return request;
}
