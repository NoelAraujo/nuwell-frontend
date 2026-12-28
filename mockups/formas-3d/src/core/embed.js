import { prepararImagem } from '../../../../src/lib/cenas3d/imagens.js';
import { feedback } from '../objects/transfer.js';
import { plotText } from '../plots/storage.js';
import { $, stage, stageOnly } from './dom.js';
import { commit, openHosted, restore, snapshot, watchSaves } from './history.js';
import { editor } from './state.js';

// Conversa com o site quando o mockup está em um iframe.
// Editor (Formas3dJanela.svelte): daqui `pronto`, `aberto` e `concluir`; de lá `abrir` e `aviso`.
// Palco (slide, apresentação e HTML exportado): daqui `pronto`, `aberto` e `tecla`; de lá `abrir` e `etapa`.

// Em file:// a origem é opaca ("null"): só a janela de quem abriu é conferida.
const target = () => (location.origin === 'null' ? '*' : location.origin);
const send = (tipo, dados) => parent.postMessage({ fonte: 'formas3d', tipo, ...dados }, target());

function addStyle(text) {
  const style = document.createElement('style');
  style.textContent = text;
  document.head.append(style);
}

const showDiagram = () => $('esquemaSwitch').querySelector('[data-view="diagrama"]').click();

/** "Concluir" só existe dentro do site: devolve a cena ao bloco. */
function addDone() {
  const button = document.createElement('button');
  button.id = 'doneStudio';
  button.className = 'primary';
  button.textContent = 'Concluir';
  button.onclick = () => {
    editor.timeline.stop();
    send('concluir', { cena: portable(), diagrama: stage.classList.contains('diagrama') });
  };
  $('windowBar').append(button);
}

/** A cena com o que só existe neste navegador (dados grandes de gráficos) embutido, para viajar no deck. */
function portable() {
  const scene = JSON.parse(snapshot());
  for (const layer of scene.layers)
    if (layer.plot?.dataKey) {
      const { dataKey, ...plot } = layer.plot;
      layer.plot = { ...plot, data: plotText(layer.plot) };
    }
  return JSON.stringify(scene);
}

/** Rascunho automático: vale enquanto o bloco continuar como estava quando foi escrito. */
function draft({ chave, base }) {
  const key = 'nuwell.formas3d.rascunho:' + chave;
  return {
    read() {
      try {
        const saved = JSON.parse(localStorage.getItem(key));
        return saved?.base === base ? saved.cena : null;
      } catch {
        return null;
      }
    },
    write(cena) {
      try {
        localStorage.setItem(key, JSON.stringify({ base, cena }));
      } catch {
        // Sem espaço ou sem armazenamento: a edição segue sem rascunho.
      }
    },
    remove() {
      try {
        localStorage.removeItem(key);
      } catch {
        // Idem.
      }
    },
  };
}

async function open(data) {
  await Promise.all(data.imagens.map(prepararImagem));
  editor.lockHorizon = data.mesa;
  $('lockHorizon').setAttribute('aria-pressed', String(data.mesa));
  const cena = openHosted(data.cena);
  if (data.diagrama) showDiagram();
  if (stageOnly) return send('aberto', { cena });
  const store = draft(data);
  const saved = store.read();
  send('aberto', { cena });
  // O rascunho entra como um passo: Desfazer volta ao que está no slide.
  if (saved && saved !== cena) {
    restore(saved);
    commit();
    feedback('Rascunho recuperado. Desfazer volta ao que está no slide.');
  }
  watchSaves(() => store.write(portable()));
  window.addEventListener('nuwell:gravado', () => {
    watchSaves(null);
    store.remove();
  });
}

export function setupEmbed() {
  // Só o estúdio (ou só a cena) aparece sobre o site.
  addStyle('html, body { background: transparent }');
  if (stageOnly) {
    document.body.classList.add('apresentar', 'palco');
    // O cartão da etapa e o fundo são os do slide.
    addStyle(`.palco #stepNote, .palco #stageTitle, .palco #esquemaTools { display: none !important }
      .palco #studio, .palco #workspace, .palco .preview, .palco #stage { background: transparent }
      .palco #studio::backdrop { background: transparent }`);
    // As setas e o Esc continuam passando os slides mesmo com o foco aqui dentro.
    window.addEventListener('keydown', (e) => send('tecla', { key: e.key }), true);
  }
  window.addEventListener('message', ({ source, data }) => {
    if (source !== parent || data?.fonte !== 'nuwell') return;
    if (data.tipo === 'aviso') feedback(data.texto);
    else if (data.tipo === 'etapa') editor.timeline.go(data.etapa);
    else if (data.tipo === 'abrir') void open(data);
  });
  if (!stageOnly) addDone();
  send('pronto');
}
