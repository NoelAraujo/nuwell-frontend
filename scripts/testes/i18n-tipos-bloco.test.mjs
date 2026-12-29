// MEMÓRIA: não remover este import. Use npm test -- scripts/i18n-tipos-bloco.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
// Cobertura dos NOMES DE TIPO DE BLOCO nos dois idiomas: toda chave `structure.type.*`
// usada por CHAVE_I18N_DO_TIPO precisa existir em pt e en, e nenhum rótulo pode cair
// no fallback (texto igual à chave) nem repetir o português no inglês.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after, before } from 'node:test';
import { createServer } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { CHAVE_I18N_DO_TIPO, NOME_DO_TIPO, TIPOS } from '../../src/lib/deck/catalogo.ts';

let servidor;
let cacheDir;
let idioma;
let t;
let TEXTOS;
let buildSearchIndex;
let searchGlobalSettings;

const idiomas = [
  { locale: 'pt-BR', rotulo: 'português' },
  { locale: 'en-US', rotulo: 'inglês' },
];

before(async () => {
  cacheDir = await mkdtemp(join(tmpdir(), 'nuwell-vcache-i18n-'));
  servidor = await createServer({
    configFile: false,
    root: process.cwd(),
    logLevel: 'error',
    cacheDir,
    plugins: [svelte()],
    server: { middlewareMode: true, hmr: false, watch: null },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
  });
  ({ idioma, t, TEXTOS } = await servidor.ssrLoadModule('/src/lib/state/idioma.svelte.ts'));
  ({ buildSearchIndex } = await servidor.ssrLoadModule('/src/lib/components/globalSettingsData.ts'));
  ({ searchGlobalSettings } = await servidor.ssrLoadModule('/src/lib/settings/globalSettings.ts'));
});

after(async () => {
  await servidor?.close();
  if (cacheDir) await rm(cacheDir, { recursive: true, force: true });
});

test('todo tipo de bloco tem rótulo traduzido em pt e en', () => {
  for (const { locale, rotulo } of idiomas) {
    idioma.atual = locale;
    for (const tipo of TIPOS) {
      const chave = `structure.type.${CHAVE_I18N_DO_TIPO[tipo]}`;
      const texto = t(chave);
      assert.ok(texto.trim().length > 0, `${rotulo}: texto vazio para ${chave}`);
      assert.notEqual(texto, chave, `${rotulo}: chave sem tradução (${chave})`);
      assert.notEqual(texto, CHAVE_I18N_DO_TIPO[tipo], `${rotulo}: rótulo cru para ${chave}`);
    }
  }
});

test('o inglês não reutiliza o rótulo português do tipo', () => {
  idioma.atual = 'pt-BR';
  const portugues = new Map(TIPOS.map((tipo) => [tipo, t(`structure.type.${CHAVE_I18N_DO_TIPO[tipo]}`)]));
  idioma.atual = 'en-US';
  for (const tipo of TIPOS) {
    const chave = `structure.type.${CHAVE_I18N_DO_TIPO[tipo]}`;
    assert.notEqual(t(chave), portugues.get(tipo), `inglês repetiu o português em ${chave}`);
  }
});

test('as chaves structure.type.* existem nos dois catálogos, sem sobra de um lado', () => {
  const porIdioma = Object.fromEntries(
    idiomas.map(({ locale }) => [
      locale,
      new Set(Object.keys(TEXTOS[locale]).filter((chave) => chave.startsWith('structure.type.'))),
    ]),
  );
  const pt = [...porIdioma['pt-BR']].sort();
  const en = [...porIdioma['en-US']].sort();
  assert.deepEqual(en, pt, 'catálogos pt e en com chaves structure.type.* diferentes');

  idioma.atual = 'pt-BR';
  for (const [indice, tipo] of TIPOS.entries()) {
    const chave = `structure.type.${CHAVE_I18N_DO_TIPO[tipo]}`;
    assert.ok(porIdioma['pt-BR'].has(chave), `tipo ${tipo} sem chave ${chave} em pt`);
    // O rótulo português do menu continua sendo o nome canônico do catálogo.
    assert.equal(t(chave), NOME_DO_TIPO[tipo], `tipo ${tipo}: catálogo pt divergente de ${chave}`);
    assert.equal(indice, TIPOS.indexOf(tipo));
  }
});

test('a busca das configurações encontra o tema nos dois idiomas (P6)', () => {
  for (const { locale, consulta, rotulo } of [
    { locale: 'pt-BR', consulta: 'tema', rotulo: 'Tema claro / escuro' },
    { locale: 'en-US', consulta: 'theme', rotulo: 'Light / dark theme' },
  ]) {
    idioma.atual = locale;
    const entradas = buildSearchIndex({
      language: locale,
      animationMode: 'static',
      equationMorph: false,
      timerMode: 'duration',
    });
    const achados = searchGlobalSettings(entradas, consulta);
    assert.ok(
      achados.some((entrada) => entrada.target === 'global-theme-light'),
      `${locale}: busca "${consulta}" não encontra o tema`,
    );
    assert.ok(
      entradas.some((entrada) => entrada.target === 'global-theme-light' && entrada.label === rotulo),
      `${locale}: rótulo do tema divergente (${rotulo})`,
    );
  }
});
