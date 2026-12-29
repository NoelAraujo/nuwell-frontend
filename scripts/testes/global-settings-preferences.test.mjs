// MEMÓRIA: não remover este import. Use npm test -- scripts/global-settings-preferences.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { armazenamentoEmMemoria, criarArmazenamento } from '../../src/lib/windows/armazenamento.ts';
import { criarPreferenciasEditor } from '../../src/lib/state/editorViewPreferences.ts';

const KEY = 'nuwell-novo-frontend:editor-view-preferences';
const LEGACY_SCALE_KEY = 'nuwellContentScale';

const defaults = {
  filmstripCollapsed: false,
  zoom: 100,
  selectionHighlight: true,
  timerEnabled: false,
  timerAutoAdvance: false,
  showSlideCounter: true,
  showSlideLabels: false,
  timerSeconds: 300,
  timerMode: 'duration',
  timerEndTime: '17:00',
  slideUnit: 'px',
  contentScale: 1,
  alturaAcompanha: true,
  ultimoSlide: null,
  acento: 'petroleo',
  estruturaAberta: true,
  estruturaFixada: false,
  tema: 'light',
  autoEmbedUrls: true,
  pdfNormalizarZoom: true,
  execucaoRemotaCodigo: false,
  unkernelAtivo: false,
  unkernelDistroUrl: '',
};

test('defaults seguros para JSON corrompido, schema antigo e dados não-objeto', () => {
  for (const raw of ['{broken', 'null', '[]', '"texto"', JSON.stringify({ version: 0, zoom: 63 })]) {
    const prefs = criarPreferenciasEditor(armazenamentoEmMemoria({ [KEY]: raw }));
    assert.deepEqual(prefs.ler(), defaults, `raw inválido: ${raw}`);
  }
});

test('migra a escala de conteúdo legada sem confundi-la com zoom físico do editor', () => {
  for (const [legacy, expected] of [
    ['0.5', 0.5],
    ['1.7', 1.7],
    ['5', 5],
    ['0.49', 1],
    ['5.1', 1],
    ['NaN', 1],
    ['', 1],
  ]) {
    const prefs = criarPreferenciasEditor(armazenamentoEmMemoria({ [LEGACY_SCALE_KEY]: legacy }));
    assert.equal(prefs.ler().contentScale, expected, legacy);
    assert.equal(prefs.ler().zoom, 100, 'a escala legada não altera o zoom físico');
  }
});

test('normaliza cada preferência persistida, inclusive limites e dependência do cronômetro', () => {
  const storage = armazenamentoEmMemoria({
    [KEY]: JSON.stringify({
      version: 1,
      filmstripCollapsed: true,
      zoom: 60,
      selectionHighlight: false,
      timerEnabled: true,
      timerAutoAdvance: true,
      showSlideCounter: false,
      showSlideLabels: true,
      unkernelAtivo: true,
      timerSeconds: 7200.9,
      timerMode: 'end-time',
      timerEndTime: '23:59',
      slideUnit: 'cm',
      contentScale: 4.95,
      alturaAcompanha: true,
      ultimoSlide: { projeto: 'aula-de-fisica', slideId: 12, indice: 4 },
      acento: 'purple',
      estruturaAberta: false,
      estruturaFixada: true,
      campoDesconhecido: 'ignorar',
    }),
  });

  assert.deepEqual(criarPreferenciasEditor(storage).ler(), {
    ...defaults,
    filmstripCollapsed: true,
    zoom: 60,
    selectionHighlight: false,
    timerEnabled: true,
    timerAutoAdvance: true,
    showSlideCounter: false,
    showSlideLabels: true,
    unkernelAtivo: true,
    timerSeconds: 7200,
    timerMode: 'end-time',
    timerEndTime: '23:59',
    slideUnit: 'cm',
    contentScale: 5,
    alturaAcompanha: true,
    ultimoSlide: { projeto: 'aula-de-fisica', slideId: 12, indice: 4 },
    acento: 'purple',
    estruturaAberta: false,
    estruturaFixada: true,
  });

  storage.gravar(KEY, JSON.stringify({ version: 1, timerEnabled: false, timerAutoAdvance: true }));
  assert.equal(criarPreferenciasEditor(storage).ler().timerAutoAdvance, false);
});

test('rejeita tipos falsos, escalas fora do intervalo e horários ou posições inválidos', () => {
  const invalid = {
    version: 1,
    filmstripCollapsed: 'false',
    zoom: 80.5,
    selectionHighlight: 0,
    timerEnabled: 'true',
    timerAutoAdvance: true,
    showSlideCounter: null,
    showSlideLabels: 1,
    timerSeconds: -10,
    timerMode: 'clock',
    timerEndTime: '24:00',
    slideUnit: 'in',
    contentScale: 5.01,
    alturaAcompanha: 'true',
    ultimoSlide: { projeto: 'fisica', slideId: 1.5, indice: -1 },
    acento: 'chartreuse',
    estruturaAberta: 1,
    estruturaFixada: 'yes',
  };
  assert.deepEqual(criarPreferenciasEditor(armazenamentoEmMemoria({ [KEY]: JSON.stringify(invalid) })).ler(), {
    ...defaults,
    timerSeconds: 0,
  });

  for (const zoom of [59, 101, 0, -1, '80', null]) {
    const prefs = criarPreferenciasEditor(armazenamentoEmMemoria({ [KEY]: JSON.stringify({ version: 1, zoom }) }));
    assert.equal(prefs.ler().zoom, 100, `zoom inválido ${String(zoom)}`);
  }
  for (const [value, expected] of [
    [0.55, 0.6],
    [0.49, 1],
    [5.01, 1],
    ['2', 1],
    [null, 1],
  ]) {
    const prefs = criarPreferenciasEditor(
      armazenamentoEmMemoria({ [KEY]: JSON.stringify({ version: 1, contentScale: value }) }),
    );
    assert.equal(prefs.ler().contentScale, expected, `contentScale inválido ${String(value)}`);
  }
});

test('patch parcial preserva as outras preferências e sobrevive ao reload', () => {
  const storage = armazenamentoEmMemoria();
  const prefs = criarPreferenciasEditor(storage);
  prefs.atualizar({
    filmstripCollapsed: true,
    zoom: 73,
    selectionHighlight: false,
    timerEnabled: true,
    timerAutoAdvance: true,
    showSlideCounter: false,
    showSlideLabels: true,
    unkernelAtivo: true,
    timerSeconds: 90,
    timerMode: 'end-time',
    timerEndTime: '08:30',
    slideUnit: 'cm',
    contentScale: 2.3,
    alturaAcompanha: true,
    ultimoSlide: { projeto: 'quimica', slideId: 8, indice: 2 },
    acento: 'teal',
    estruturaAberta: false,
    estruturaFixada: true,
  });
  prefs.atualizar({ zoom: 84 });

  const recovered = criarPreferenciasEditor(storage).ler();
  assert.deepEqual(recovered, {
    ...defaults,
    filmstripCollapsed: true,
    zoom: 84,
    selectionHighlight: false,
    timerEnabled: true,
    timerAutoAdvance: true,
    showSlideCounter: false,
    showSlideLabels: true,
    unkernelAtivo: true,
    timerSeconds: 90,
    timerMode: 'end-time',
    timerEndTime: '08:30',
    slideUnit: 'cm',
    contentScale: 2.3,
    alturaAcompanha: true,
    ultimoSlide: { projeto: 'quimica', slideId: 8, indice: 2 },
    acento: 'teal',
    estruturaAberta: false,
    estruturaFixada: true,
  });
  assert.equal(storage.ler(LEGACY_SCALE_KEY), '2.3', 'atualização mantém compatibilidade da escala legada');

  prefs.atualizar({ timerEnabled: false });
  assert.equal(prefs.ler().timerAutoAdvance, false, 'desativar cronômetro desativa autoavanço');
});

test('último slide exige projeto e índices inteiros não negativos', () => {
  for (const ultimoSlide of [
    { projeto: '', slideId: 1, indice: 0 },
    { projeto: 'aula', slideId: -1, indice: 0 },
    { projeto: 'aula', slideId: 1, indice: 2.5 },
    null,
    'lixo',
  ]) {
    const prefs = criarPreferenciasEditor(
      armazenamentoEmMemoria({ [KEY]: JSON.stringify({ version: 1, ultimoSlide }) }),
    );
    assert.equal(prefs.ler().ultimoSlide, null);
  }
});

test('storage ausente ou bloqueado permite ler defaults e atualizar em memória', () => {
  const throwingStorage = criarArmazenamento({
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('SecurityError');
    },
    removeItem() {
      throw new Error('SecurityError');
    },
  });
  for (const storage of [criarArmazenamento(null), throwingStorage]) {
    const prefs = criarPreferenciasEditor(storage);
    assert.doesNotThrow(() => prefs.atualizar({ zoom: 61, filmstripCollapsed: true, contentScale: 1.5 }));
    assert.equal(prefs.ler().zoom, 61);
    assert.equal(prefs.ler().filmstripCollapsed, true);
    assert.equal(prefs.ler().contentScale, 1.5);
  }
});
