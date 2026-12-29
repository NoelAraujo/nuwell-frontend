// MEMÓRIA: não remover este import. Use npm test -- scripts/global-settings-controls.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeGlobalSettingsQuery, searchGlobalSettings } from '../../src/lib/settings/globalSettings.ts';

const entries = [
  { section: 'workspace', label: 'Zoom do slide', kind: 'setting', target: 'zoom', terms: 'tamanho ampliar reduzir' },
  { section: 'dimensions', label: 'Altura do slide', kind: 'setting', target: 'height', terms: 'height vertical' },
  { section: 'dimensions', label: 'Dimensões do slide', kind: 'category', terms: 'formato tamanho' },
  {
    section: 'timer',
    label: 'Custom time',
    kind: 'setting',
    target: 'global-timer-seconds',
    terms: 'tempo duração segundos personalizado',
  },
];

test('normaliza caixa e acentos sem apagar palavras', () => {
  assert.equal(normalizeGlobalSettingsQuery('  DIMENSÕES Ágeis  '), 'dimensoes ageis');
});

test('busca por sinônimo sem acento retorna o controle e mantém o destino focável', () => {
  assert.deepEqual(searchGlobalSettings(entries, 'ampliar'), [entries[0]]);
  assert.equal(searchGlobalSettings(entries, 'AMPlÍar')[0].target, 'zoom');
});

test('busca de várias palavras exige que todas correspondam, sem depender da ordem', () => {
  assert.deepEqual(searchGlobalSettings(entries, 'slide altura'), [entries[1]]);
  assert.deepEqual(searchGlobalSettings(entries, 'slide inexistente'), []);
});

test('nomes localizados e termos equivalentes permitem buscar ajustes nos dois idiomas', () => {
  assert.deepEqual(searchGlobalSettings(entries, 'custom time'), [entries[3]]);
  assert.deepEqual(searchGlobalSettings(entries, 'tempo personalizado'), [entries[3]]);
});

test('limite é aplicado após filtrar e consultas vazias não abrem resultados', () => {
  assert.deepEqual(searchGlobalSettings(entries, '  '), []);
  assert.deepEqual(searchGlobalSettings(entries, 'slide', 1), [entries[0]]);
});
