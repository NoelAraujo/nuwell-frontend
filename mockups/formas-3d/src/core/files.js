import { $ } from './dom.js';
import { feedback } from '../objects/transfer.js';

/**
 * Cena vinda de fora, pela CLI: index.html?cena=caminho/aula carrega caminho/aula.js,
 * que a CLI grava junto do .json. Um <script> funciona também em file://, onde fetch não funciona.
 */
function externalScene() {
  const path = new URLSearchParams(location.search).get('cena');
  if (!path) return Promise.resolve(null);
  return new Promise((done) => {
    const script = document.createElement('script');
    script.src = path.replace(/\.(json|js)$/, '') + '.js';
    script.onload = () => done(window.formas3dCena ? JSON.stringify(window.formas3dCena) : null);
    script.onerror = () => {
      feedback('Não encontrei ' + script.src + '. Grave a cena com a CLI formas3d.mjs.', true);
      done(null);
    };
    document.head.append(script);
  });
}
/** Baixa a cena atual como .json, que a CLI lê e altera. */
function downloadScene(json, name = 'cena') {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(JSON.parse(json), null, 1)], { type: 'application/json' }));
  link.download =
    name
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/[^\w-]+/g, '-')
      .toLowerCase() + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
/** Lê um .json escolhido pela pessoa. Devolve o texto validado ou null. */
async function readSceneFile(file) {
  try {
    const text = await file.text(),
      data = JSON.parse(text);
    if (!Array.isArray(data.layers) || !data.layers.length || !data.steps?.frames?.length) throw Error();
    return text;
  } catch {
    feedback('Arquivo inválido. Use um .json salvo pelo estúdio ou pela CLI.', true);
    return null;
  }
}
const sceneName = () => $('title').textContent || 'cena';

export { downloadScene, externalScene, readSceneFile, sceneName };
