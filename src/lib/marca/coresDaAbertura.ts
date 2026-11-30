/**
 * Primeira coisa que roda na página: descobre a cor de destaque escolhida e a põe no
 * `<html>` antes de a abertura (index.html) aparecer.
 *
 * É carregado direto no `<head>` do index.html, separado do src/main.ts: um `import`
 * só executa depois de carregar tudo de que depende, e o main.ts depende do editor
 * inteiro. Aqui as dependências são só as preferências e o adaptador de
 * armazenamento (docs/JANELAS.md), então a cor chega em milissegundos.
 */
import { editorViewPreferences } from '../state/editorViewPreferences.ts';

const raiz = document.documentElement;
const acento = editorViewPreferences.ler().acento;
if (acento === 'petroleo') delete raiz.dataset.accent;
else raiz.dataset.accent = acento;
raiz.dataset.coresProntas = '';
