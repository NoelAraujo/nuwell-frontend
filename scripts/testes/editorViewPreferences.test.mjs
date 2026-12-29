// MEMÓRIA: não remover este import. Use npm test -- scripts/editorViewPreferences.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { armazenamentoEmMemoria, criarArmazenamento } from '../../src/lib/windows/armazenamento.ts';
import { criarPreferenciasEditor } from '../../src/lib/state/editorViewPreferences.ts';

// Preferências de apresentação adicionadas antes da importação Beamer.
const presentationDefaults = {
  timerEnabled: false,
  timerAutoAdvance: false,
  showSlideCounter: true,
  showSlideLabels: false,
  timerSeconds: 300,
  timerMode: 'duration',
  timerEndTime: '17:00',
  slideUnit: 'px',
};

test('preferências editoras usam defaults seguros para JSON inválido ou schema antigo', () => {
  const storage = armazenamentoEmMemoria({
    'nuwell-novo-frontend:editor-view-preferences': '{broken',
    nuwellContentScale: '1.7',
  });
  const preferences = criarPreferenciasEditor(storage);
  assert.deepEqual(preferences.ler(), {
    ...presentationDefaults,
    filmstripCollapsed: false,
    zoom: 100,
    selectionHighlight: true,
    contentScale: 1.7,
    alturaAcompanha: true,
    ultimoSlide: null,
    acento: 'petroleo',
    tema: 'light',
    execucaoRemotaCodigo: false,
    unkernelAtivo: false,
    unkernelDistroUrl: '',
    autoEmbedUrls: true,
    pdfNormalizarZoom: true,
    estruturaAberta: true,
    estruturaFixada: false,
  });

  storage.gravar(
    'nuwell-novo-frontend:editor-view-preferences',
    JSON.stringify({ version: 0, filmstripCollapsed: true }),
  );
  assert.equal(criarPreferenciasEditor(storage).ler().filmstripCollapsed, false);
});

test('valida cada valor carregado e persiste/recupera estado normalizado', () => {
  const storage = armazenamentoEmMemoria({
    'nuwell-novo-frontend:editor-view-preferences': JSON.stringify({
      version: 1,
      filmstripCollapsed: true,
      zoom: 140,
      selectionHighlight: 'off',
      contentScale: 9,
      alturaAcompanha: true,
      ultimoSlide: { projeto: 'cidade-de-15-minutos', slideId: 4, indice: 3 },
      acento: 'chartreuse',
      tema: 'sepia',
      execucaoRemotaCodigo: 'sim',
      estruturaAberta: 'sim',
      estruturaFixada: 1,
    }),
  });
  const preferences = criarPreferenciasEditor(storage);
  assert.deepEqual(preferences.ler(), {
    ...presentationDefaults,
    filmstripCollapsed: true,
    zoom: 100,
    selectionHighlight: true,
    contentScale: 1,
    alturaAcompanha: true,
    ultimoSlide: { projeto: 'cidade-de-15-minutos', slideId: 4, indice: 3 },
    acento: 'petroleo',
    tema: 'light',
    execucaoRemotaCodigo: false,
    unkernelAtivo: false,
    unkernelDistroUrl: '',
    autoEmbedUrls: true,
    pdfNormalizarZoom: true,
    estruturaAberta: true,
    estruturaFixada: false,
  });

  preferences.atualizar({
    zoom: 82,
    selectionHighlight: false,
    contentScale: 1.6,
    acento: 'purple',
    tema: 'dark',
    execucaoRemotaCodigo: true,
    unkernelAtivo: false,
    unkernelDistroUrl: '/distros/alpine.erofs',
    autoEmbedUrls: false,
    pdfNormalizarZoom: false,
    estruturaAberta: false,
    estruturaFixada: true,
  });
  assert.deepEqual(criarPreferenciasEditor(storage).ler(), {
    ...presentationDefaults,
    filmstripCollapsed: true,
    zoom: 82,
    selectionHighlight: false,
    contentScale: 1.6,
    alturaAcompanha: true,
    ultimoSlide: { projeto: 'cidade-de-15-minutos', slideId: 4, indice: 3 },
    acento: 'purple',
    tema: 'dark',
    execucaoRemotaCodigo: true,
    unkernelAtivo: false,
    unkernelDistroUrl: '/distros/alpine.erofs',
    autoEmbedUrls: false,
    pdfNormalizarZoom: false,
    estruturaAberta: false,
    estruturaFixada: true,
  });
});

test('último slide editado exige projeto e posições inteiras; lixo vira nulo', () => {
  const storage = armazenamentoEmMemoria({
    'nuwell-novo-frontend:editor-view-preferences': JSON.stringify({
      version: 1,
      ultimoSlide: { projeto: '', slideId: 4, indice: 3 },
    }),
  });
  assert.equal(criarPreferenciasEditor(storage).ler().ultimoSlide, null);

  storage.gravar(
    'nuwell-novo-frontend:editor-view-preferences',
    JSON.stringify({
      version: 1,
      ultimoSlide: { projeto: 'exercicios-de-fisica', slideId: 2.5, indice: -1 },
    }),
  );
  assert.equal(criarPreferenciasEditor(storage).ler().ultimoSlide, null);

  const preferences = criarPreferenciasEditor(storage);
  preferences.atualizar({ ultimoSlide: { projeto: 'exercicios-de-fisica', slideId: 9, indice: 8 } });
  assert.deepEqual(criarPreferenciasEditor(storage).ler().ultimoSlide, {
    projeto: 'exercicios-de-fisica',
    slideId: 9,
    indice: 8,
  });

  preferences.atualizar({ ultimoSlide: null });
  assert.equal(criarPreferenciasEditor(storage).ler().ultimoSlide, null);
});

test('armazenamento indisponível não impede leitura ou atualização em memória', () => {
  const preferences = criarPreferenciasEditor(criarArmazenamento(null));
  assert.doesNotThrow(() => preferences.atualizar({ filmstripCollapsed: true, zoom: 60 }));
  assert.equal(preferences.ler().filmstripCollapsed, true);
  assert.equal(preferences.ler().zoom, 60);
});
