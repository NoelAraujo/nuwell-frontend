// MEMÓRIA: não remover este import. Execute via npm test -- scripts/markdown-sweep.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { converterMarkdown } from '../../src/lib/importacao/markdown.ts';
import { deckParaMarkdown } from '../../src/lib/markdown/serializar.ts';
import { reconciliarMarkdownNoDeck } from '../../src/lib/markdown/reconciliar.ts';

const RAIZ = process.cwd();
const RAIZES = ['test-fixtures', 'examples'];
const IGNORADOS = new Set(['node_modules', '.git', 'dist']);

function descobrirMarkdown() {
  const arquivos = [];
  const visitar = (diretorio) => {
    for (const entrada of readdirSync(diretorio, { withFileTypes: true })) {
      const caminho = join(diretorio, entrada.name);
      if (entrada.isDirectory()) {
        if (IGNORADOS.has(entrada.name)) continue;
        visitar(caminho);
      } else if (/\.(md|markdown)$/i.test(entrada.name)) {
        arquivos.push(relative(RAIZ, caminho).split('\\').join('/'));
      }
    }
  };
  for (const raiz of RAIZES) visitar(join(RAIZ, raiz));
  return arquivos.sort();
}

const ARQUIVOS = descobrirMarkdown();

/** Conteúdo dos `.csv`/`.tsv` vizinhos, por caminho relativo: resolve `source:` de `:::table`. */
function arquivosVizinhos(arquivo) {
  const diretorio = dirname(join(RAIZ, arquivo));
  const mapa = {};
  for (const entrada of readdirSync(diretorio)) {
    if (!/\.(csv|tsv)$/i.test(entrada)) continue;
    const caminho = join(diretorio, entrada);
    mapa[relative(RAIZ, caminho).split('\\').join('/')] = readFileSync(caminho, 'utf8');
  }
  return mapa;
}

const normalizar = (texto) =>
  String(texto)
    .replace(/\u00AD/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Unidades de texto visíveis: quebra em linhas para tolerar parágrafo remontado em outro bloco. */
function unidadesDeTexto(deck) {
  const unidades = new Set();
  const ignoradas = new Set(['imagem', 'estiloLegenda', 'referencias', 'id', 'fonte']);
  const visitar = (valor, chave = '') => {
    if (typeof valor === 'string') {
      if (chave === 'fonte') return;
      for (const linha of valor.split('\n')) {
        const texto = normalizar(linha).replace(/^>\s*/, '');
        // Sintaxe de diretiva não é texto de conteúdo (e é justamente a lacuna
        // `:::table source:` documentada em PARIDADE-LEGADO.md).
        if (texto.length < 3 || /^:::/.test(texto) || /^source:\s*\S+$/.test(texto)) continue;
        unidades.add(texto);
      }
      return;
    }
    if (Array.isArray(valor)) {
      valor.forEach((item) => visitar(item, chave));
      return;
    }
    if (!valor || typeof valor !== 'object') return;
    for (const [proximaChave, item] of Object.entries(valor)) {
      if (ignoradas.has(proximaChave)) continue;
      visitar(item, proximaChave);
    }
  };
  for (const slide of deck.slides) visitar(slide.blocks.map((bloco) => bloco.data));
  return unidades;
}

test('o sweep encontra todos os .md/.markdown de test-fixtures/ e examples/', () => {
  assert.ok(ARQUIVOS.length > 0, 'nenhum Markdown encontrado');
  assert.ok(
    ARQUIVOS.includes('test-fixtures/corpus-importacao/figuras-legenda-markdown/exemplo-figuras-legenda.md'),
    'fixture de figuras com legenda fora do sweep',
  );
  assert.ok(
    ARQUIVOS.includes('test-fixtures/corpus-importacao/tabelas/tabelas-markdown.md'),
    'fixture de tabelas fora do sweep',
  );
  for (const arquivo of ARQUIVOS) assert.match(arquivo, /\.(md|markdown)$/i);
});

for (const arquivo of ARQUIVOS) {
  for (const modo of ['limpo', 'completo']) {
    test(`${arquivo} — ${modo}: importa, exporta e reimporta sem perda de texto`, () => {
      const fonte = readFileSync(join(RAIZ, arquivo), 'utf8');
      const files = arquivosVizinhos(arquivo);
      const primeiro = converterMarkdown(fonte, { filename: arquivo, files });
      const errosImportacao = primeiro.diagnosticos.filter((item) => item.nivel === 'erro');
      assert.deepEqual(
        errosImportacao,
        [],
        `${arquivo}: erros de importação: ${errosImportacao.map((item) => item.mensagem).join(' | ')}`,
      );
      assert.ok(primeiro.deck.slides.length > 0, `${arquivo}: importou zero slides`);
      assert.ok(
        primeiro.deck.slides.every((slide) => slide.blocks.length > 0),
        `${arquivo}: slide vazio depois da importação`,
      );

      const exportado = deckParaMarkdown(primeiro.deck, { modo });
      assert.ok(exportado.texto.trim().length > 0, `${arquivo} (${modo}): exportação vazia`);
      assert.equal(
        exportado.mapa.slides.length,
        primeiro.deck.slides.length,
        `${arquivo} (${modo}): mapa com slide faltando`,
      );

      const segundo = reconciliarMarkdownNoDeck(primeiro.deck, exportado.texto, {
        modo,
        arquivo: `${arquivo}.${modo}.md`,
      });
      assert.equal(
        segundo.ok,
        true,
        `${arquivo} (${modo}): reimportação falhou: ${segundo.diagnosticos.map((item) => item.mensagem).join(' | ')}`,
      );
      if (!segundo.ok) return;
      assert.equal(
        segundo.deck.slides.length,
        primeiro.deck.slides.length,
        `${arquivo} (${modo}): slides perdidos na ida e volta`,
      );
      assert.ok(
        segundo.deck.slides.every((slide) => slide.blocks.length > 0),
        `${arquivo} (${modo}): slide vazio na volta`,
      );

      const antes = unidadesDeTexto(primeiro.deck);
      const depois = [...unidadesDeTexto(segundo.deck)].join('\n');
      const perdidos = [...antes].filter((texto) => !depois.includes(texto));
      assert.deepEqual(
        perdidos,
        [],
        `${arquivo} (${modo}): texto perdido na ida e volta:\n${perdidos.map((texto) => `  - ${texto}`).join('\n')}`,
      );
    });
  }
}
