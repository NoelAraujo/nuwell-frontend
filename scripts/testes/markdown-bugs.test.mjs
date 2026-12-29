// MEMÓRIA: não remover este import. Execute via npm test -- scripts/markdown-bugs.test.mjs.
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

const normalizar = (texto) =>
  String(texto)
    .replace(/\u00AD/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Todos os textos de `data` do deck, um por string (sem normalizar quebras). */
function textosDoDeck(deck) {
  const textos = [];
  const visitar = (valor) => {
    if (typeof valor === 'string') textos.push(valor);
    else if (Array.isArray(valor)) valor.forEach(visitar);
    else if (valor && typeof valor === 'object') Object.values(valor).forEach(visitar);
  };
  for (const slide of deck.slides) for (const bloco of slide.blocks) visitar(bloco.data);
  return textos;
}

function blocosDoTipo(deck, tipo) {
  return deck.slides.flatMap((slide) => slide.blocks).filter((bloco) => bloco.type === tipo);
}

/** Conteúdo dos `.csv`/`.tsv` do mesmo diretório do Markdown, por caminho relativo à raiz. */
function arquivosDoDiretorio(caminhoMd) {
  const diretorio = dirname(join(RAIZ, caminhoMd));
  const mapa = {};
  for (const nome of readdirSync(diretorio)) {
    if (!/\.(csv|tsv)$/i.test(nome)) continue;
    const absoluto = join(diretorio, nome);
    mapa[relative(RAIZ, absoluto).split('\\').join('/')] = readFileSync(absoluto, 'utf8');
  }
  return mapa;
}

// ---------------------------------------------------------------------------
// Bug 4: citação multilinha em bloco `texto` no modo limpo.
// ---------------------------------------------------------------------------

test('bug 4: texto com linha > prefixa a continuação da citação na exportação limpa', () => {
  const fonte = [
    '# Citação em texto',
    '',
    'Antes da citação.',
    '`> primeira linha da citação`',
    'segunda linha da citação.',
    '',
    'Depois da citação.',
  ].join('\n');
  const importado = converterMarkdown(fonte, { filename: 'bug4.md' });
  const textoComCitacao = blocosDoTipo(importado.deck, 'texto').find((bloco) =>
    String(bloco.data.texto ?? '')
      .split('\n')
      .some((linha) => linha.startsWith('>')),
  );
  assert.ok(textoComCitacao, 'o deck importado precisa conter texto com uma linha começando por >');

  const exportado = deckParaMarkdown(importado.deck, { modo: 'limpo' }).texto;
  const linhas = exportado.split('\n');
  const inicio = linhas.findIndex((linha) => linha.trim() === '> primeira linha da citação');
  assert.ok(inicio >= 0, `linha da citação não exportada:\n${exportado}`);
  assert.equal(
    linhas[inicio + 1],
    '> segunda linha da citação.',
    `a continuação da citação precisa do prefixo >:\n${exportado}`,
  );

  const reconciliado = reconciliarMarkdownNoDeck(importado.deck, exportado, {
    modo: 'limpo',
    arquivo: 'bug4.limpo.md',
  });
  assert.equal(
    reconciliado.ok,
    true,
    reconciliado.ok ? '' : reconciliado.diagnosticos.map((item) => item.mensagem).join(' | '),
  );
  const textos = textosDoDeck(reconciliado.deck).join('\n');
  assert.ok(textos.includes('primeira linha da citação'), 'primeira linha da citação perdida');
  assert.ok(textos.includes('segunda linha da citação'), 'continuação da citação perdida');
});

test('bug 4: linha em branco dentro da citação vira > vazio e volta sem perda', () => {
  const deck = {
    titulo: 'Citação com branco',
    slides: [
      {
        id: 1,
        layout: 'coluna',
        square: false,
        category: 'Citação com branco',
        number: '01',
        footer: '',
        blocks: [
          {
            id: 'texto',
            type: 'texto',
            data: { texto: 'Início.\n> primeira linha\n\nterceira linha' },
          },
        ],
        grid: { colunas: [1], linhas: [1], areas: [['texto']], rolagem: true },
      },
    ],
  };

  const exportado = deckParaMarkdown(deck, { modo: 'limpo' }).texto;
  const linhas = exportado.split('\n');
  const inicio = linhas.indexOf('> primeira linha');
  assert.ok(inicio >= 0, `linha da citação não exportada:\n${exportado}`);
  assert.equal(linhas[inicio + 1], '>', `a linha em branco da citação precisa virar >:\n${exportado}`);
  assert.equal(linhas[inicio + 2], '> terceira linha', `a citação precisa continuar:\n${exportado}`);

  const reconciliado = reconciliarMarkdownNoDeck(deck, exportado, {
    modo: 'limpo',
    arquivo: 'bug4-branco.limpo.md',
  });
  assert.equal(
    reconciliado.ok,
    true,
    reconciliado.ok ? '' : reconciliado.diagnosticos.map((item) => item.mensagem).join(' | '),
  );
  const citacoes = textosDoDeck(reconciliado.deck);
  assert.ok(
    citacoes.some((texto) => texto.includes('primeira linha\n\nterceira linha')),
    `citação com linha em branco perdida: ${JSON.stringify(citacoes)}`,
  );
});

// ---------------------------------------------------------------------------
// Bug 5: `:::table <título>` + `source: <csv>`.
// ---------------------------------------------------------------------------

test('bug 5: :::table com source resolve os CSVs do corpus em blocos de tabela', () => {
  const arquivo = 'test-fixtures/corpus-importacao/tabelas/tabelas-markdown.md';
  const fonte = readFileSync(join(RAIZ, arquivo), 'utf8');
  const resultado = converterMarkdown(fonte, { filename: arquivo, files: arquivosDoDiretorio(arquivo) });

  assert.deepEqual(
    resultado.diagnosticos.filter((item) => item.nivel === 'erro'),
    [],
  );
  assert.equal(resultado.deck.slides.length, 6, 'todos os slides do corpus precisam ser importados');

  const tabelas = resultado.deck.slides.map((slide) => slide.blocks.find((bloco) => bloco.type === 'tabela'));
  assert.ok(tabelas[4], 'o slide de gravidade por CSV ficou sem tabela');
  assert.deepEqual(tabelas[4].data.cabecalhos, ['Planeta', 'Gravidade (m/s²)', 'Queda em 1 s (m)', 'Queda em 2 s (m)']);
  assert.equal(tabelas[4].data.linhas.length, 6);
  assert.deepEqual(tabelas[4].data.linhas[2], ['Terra', '9.81', '4.91', '19.62']);

  assert.ok(tabelas[5], 'o slide de dados orbitais por CSV ficou sem tabela');
  assert.ok(tabelas[5].data.cabecalhos.includes('Excentricidade'));
  assert.equal(tabelas[5].data.linhas.length, 6);
  assert.deepEqual(tabelas[5].data.linhas[0], ['Mercúrio', '0.387', '0.241', '0.206', '2440', '0.330']);
});

test('bug 5: ida e volta limpa e completa preserva as tabelas vindas de CSV', () => {
  const arquivo = 'test-fixtures/corpus-importacao/tabelas/tabelas-markdown.md';
  const fonte = readFileSync(join(RAIZ, arquivo), 'utf8');
  const primeiro = converterMarkdown(fonte, { filename: arquivo, files: arquivosDoDiretorio(arquivo) });
  const dadosAntes = blocosDoTipo(primeiro.deck, 'tabela').map((bloco) => bloco.data);

  for (const modo of ['limpo', 'completo']) {
    const exportado = deckParaMarkdown(primeiro.deck, { modo }).texto;
    assert.ok(exportado.includes('19.62'), `modo ${modo}: valor do CSV não exportado`);
    assert.ok(exportado.includes('Excentricidade'), `modo ${modo}: cabeçalho do CSV não exportado`);

    const reconciliado = reconciliarMarkdownNoDeck(primeiro.deck, exportado, {
      modo,
      arquivo: `tabelas.${modo}.md`,
    });
    assert.equal(
      reconciliado.ok,
      true,
      reconciliado.ok ? '' : reconciliado.diagnosticos.map((item) => item.mensagem).join(' | '),
    );
    assert.deepEqual(
      blocosDoTipo(reconciliado.deck, 'tabela').map((bloco) => bloco.data),
      dadosAntes,
      `modo ${modo}: tabelas alteradas na ida e volta`,
    );
  }
});

test('bug 5: source entre aspas aceita CSV com ponto e vírgula, vírgula e campos citados', () => {
  const files = {
    'dados.csv': 'Nome;Idade;Cidade\n"Ana; Maria";30;"São Paulo, SP"\n"João";25;"Rio; RJ"\n',
    'virgulas.csv': 'Planeta,Massa\nTerra,5.97\nMarte,0.642\n',
  };
  const fonte = [
    '# Dados',
    '',
    ':::table Pessoas',
    'source: "dados.csv"',
    ':::',
    '',
    '---',
    '',
    '# Números',
    '',
    ':::table Planetas',
    'source: virgulas.csv',
    ':::',
  ].join('\n');
  const resultado = converterMarkdown(fonte, { filename: 'pasta/aula.md', files: { ...files } });
  assert.deepEqual(
    resultado.diagnosticos.filter((item) => item.nivel === 'erro'),
    [],
  );

  const tabelas = blocosDoTipo(resultado.deck, 'tabela');
  assert.equal(tabelas.length, 2, 'as duas diretivas precisam virar tabela');
  assert.deepEqual(tabelas[0].data.cabecalhos, ['Nome', 'Idade', 'Cidade']);
  assert.deepEqual(tabelas[0].data.linhas[0], ['Ana; Maria', '30', 'São Paulo, SP']);
  assert.deepEqual(tabelas[0].data.linhas[1], ['João', '25', 'Rio; RJ']);
  assert.deepEqual(tabelas[1].data.cabecalhos, ['Planeta', 'Massa']);
  assert.deepEqual(tabelas[1].data.linhas[1], ['Marte', '0.642']);
});

test('bug 5: source ausente do pacote mantém o texto da diretiva e avisa', () => {
  const fonte = '# Sem CSV\n\n:::table Ausente\nsource: nao-existe.csv\n:::';
  const resultado = converterMarkdown(fonte, { filename: 'sem-csv.md', files: {} });
  assert.equal(blocosDoTipo(resultado.deck, 'tabela').length, 0);
  assert.ok(
    resultado.diagnosticos.some(
      (item) => item.nivel === 'aviso' && normalizar(item.mensagem).includes('nao-existe.csv'),
    ),
    'a fonte ausente precisa gerar aviso',
  );
  assert.ok(
    textosDoDeck(resultado.deck).some((texto) => texto.includes('source: nao-existe.csv')),
    'sem resolução, a diretiva não pode ser descartada',
  );
});
