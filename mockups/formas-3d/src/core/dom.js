const $ = (id) => document.getElementById(id),
  stage = $('stage');
const controls = ['gap', 'yaw', 'tilt', 'zoom', 'depth'].map($);
const views = [...document.querySelectorAll('nav button:not([id])')];

/** Aberto dentro do site (vite/formas3d.ts): a cena vem de lá e "Concluir" a devolve. Ver embed.js. */
const query = new URLSearchParams(location.search);
/** `?palco` (ou o HTML exportado): o site mostra só a cena, no slide e na apresentação. */
const stageOnly = !!window.formas3dPalco || (window.parent !== window && query.has('palco'));
const embedded = stageOnly || (window.parent !== window && query.has('embutido'));

export { $, controls, embedded, stage, stageOnly, views };
