// MEMÓRIA: não remover este import. Use npm test -- scripts/particionar.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimarCargaUnidade, medirRiscoFronteira, particionarUnidades } from '../../src/lib/deck/particionar.ts';
import { planejarDivisao, validarPreviaDivisao } from '../../src/lib/deck/dividir.ts';
import { gradeDoLayout } from '../../src/lib/deck/presets.ts';

function slideTexto(conteudo) {
  const blocks = [
    { id: 'title', type: 'titulo', data: { titulo: 'Teste de segmentação', subtitulo: '' } },
    { id: 'body', type: 'texto', data: { texto: conteudo } },
  ];
  return {
    id: 8,
    layout: 'bento',
    square: true,
    spacing: 'airy',
    category: 'TESTE',
    number: '08',
    footer: '',
    blocks,
    grid: gradeDoLayout(
      'bento',
      blocks,
      blocks.map((block) => block.id),
    ),
  };
}

function cargaDaParticao(unidades, quantidade, cortes) {
  const limites = [...cortes, unidades.length];
  const estimativas = unidades.map((unidade) => estimarCargaUnidade(unidade));
  const totalVisual = estimativas.reduce((soma, item) => soma + item.visual, 0);
  const totalSintatico = estimativas.reduce((soma, item) => soma + item.sintatica, 0);
  let inicio = 0;
  let maior = 0;
  for (const fim of limites) {
    const visual = estimativas.slice(inicio, fim).reduce((soma, item) => soma + item.visual, 0);
    const sintatica = estimativas.slice(inicio, fim).reduce((soma, item) => soma + item.sintatica, 0);
    maior = Math.max(maior, visual / (totalVisual / quantidade), sintatica / (totalSintatico / quantidade));
    inicio = fim;
  }
  return maior;
}

function cargaOraculo(unidades, quantidade) {
  let menor = Number.POSITIVE_INFINITY;
  const cortes = [];
  function visitar(inicio) {
    const gruposRestantes = quantidade - cortes.length;
    if (gruposRestantes === 1) {
      menor = Math.min(menor, cargaDaParticao(unidades, quantidade, cortes));
      return;
    }
    const ultimoFim = unidades.length - (gruposRestantes - 1);
    for (let fim = inicio + 1; fim <= ultimoFim; fim++) {
      cortes.push(fim);
      visitar(fim);
      cortes.pop();
    }
  }
  visitar(0);
  return menor;
}

test('programação dinâmica encontra o ótimo global da carga visual e sintática', () => {
  let comparacoes = 0;
  for (let n = 2; n <= 8; n++) {
    const total = 3 ** n;
    for (let codificado = 0; codificado < total; codificado++) {
      let valor = codificado;
      const unidades = [];
      for (let indice = 0; indice < n; indice++) {
        const tamanho = 1 + (valor % 3);
        valor = Math.floor(valor / 3);
        unidades.push(String.fromCharCode(97 + indice).repeat(tamanho));
      }
      for (let k = 2; k <= n; k++) {
        const resultado = particionarUnidades(unidades, k);
        assert.ok(resultado, `n=${n}, k=${k}`);
        const oracle = cargaOraculo(unidades, k);
        assert.ok(
          Math.abs(resultado.cargaMaxima - oracle) < 1e-9,
          `n=${n}, k=${k}, cargas ${resultado.cargaMaxima} e ${oracle}`,
        );
        assert.deepEqual(resultado.grupos.flat(), unidades);
        assert.equal(resultado.grupos.length, k);
        comparacoes++;
      }
    }
  }
  assert.ok(comparacoes > 10_000);
});

test('carga estimada distingue sentenças pareadas com mesmo número de palavras', () => {
  const simples = 'A equipe viu o sinal mudar hoje.';
  const subordinada = 'A equipe viu que o sinal mudou.';
  assert.equal(simples.match(/\p{L}+/gu).length, subordinada.match(/\p{L}+/gu).length);
  assert.ok(Math.abs([...simples].length - [...subordinada].length) <= 2);
  assert.ok(estimarCargaUnidade(subordinada).sintatica > estimarCargaUnidade(simples).sintatica);
});

test('fronteiras com conectivos, referências e condições recebem maior risco', () => {
  const segura = medirRiscoFronteira('A equipe registrou o resultado.', 'A amostra foi revisada.');
  assert.ok(medirRiscoFronteira('A equipe registrou o resultado.', 'Portanto, o relatório foi atualizado.') > segura);
  assert.ok(medirRiscoFronteira('A equipe registrou o resultado.', 'Isso confirma a hipótese.') > segura);
  assert.ok(medirRiscoFronteira('A equipe registrou o resultado.', 'Exceto quando a sala está fechada.') > segura);
  assert.ok(medirRiscoFronteira('A equipe concluiu,', 'o relatório foi atualizado.') > segura);
});

test('fronteiras de menor risco preservam referência quando a carga tem o mesmo ótimo', () => {
  const frases = [
    'A equipe coleta os dados.',
    'O resultado é salvo agora.',
    'Isso confirma a hipótese.',
    'O relatório fica disponível.',
  ];
  const resultado = particionarUnidades(frases, 3);
  assert.ok(resultado);
  assert.deepEqual(resultado.grupos, [frases.slice(0, 1), frases.slice(1, 3), frases.slice(3)]);
  assert.equal(resultado.riscoDeCoesao, 0);
});

test('divide um parágrafo por frases completas e remonta o conteúdo sem perda', () => {
  const texto = 'A equipe revisa os dados. Isso confirma a hipótese. A equipe registra o resultado final.';
  const origem = slideTexto(texto);
  const plano = planejarDivisao(origem, { quantidadeSlides: 2, idioma: 'pt-BR' });
  assert.equal(plano.ok, true);
  if (!plano.ok) return;
  assert.equal(plano.tipoDeCorte, 'frases');
  const partes = plano.slides.map((slide) => slide.blocks.find((block) => block.id === 'body').data.texto);
  assert.equal(partes.join(''), texto);
  assert.ok(partes.every((parte) => /[.!?…]["'»”’)}\]]*\s*$/u.test(parte)));
  assert.equal(validarPreviaDivisao(origem, plano.slides), true);
});

test('a escolha de K respeita o limite máximo de unidades por grupo', () => {
  const unidades = ['curta', 'média', 'longa'.repeat(8), 'fim', 'outra'];
  const resultado = particionarUnidades(unidades, 2, 'pt-BR', 3);
  assert.ok(resultado);
  assert.ok(resultado.grupos.every((grupo) => grupo.length <= 3));
  assert.deepEqual(resultado.grupos.flat(), unidades);
  assert.equal(particionarUnidades(unidades, 2, 'pt-BR', 2), null);
});

test('en-US distingue marcadores e divide frases sem alterar o texto', () => {
  const simples = 'The team saw the signal change today.';
  const subordinada = 'The team saw that the signal changed.';
  assert.equal(simples.match(/\p{L}+/gu).length, subordinada.match(/\p{L}+/gu).length);
  assert.ok(Math.abs([...simples].length - [...subordinada].length) <= 2);
  assert.ok(estimarCargaUnidade(subordinada, 'en-US').sintatica > estimarCargaUnidade(simples, 'en-US').sintatica);

  const segura = medirRiscoFronteira('The sample is reviewed.', 'The report is ready.', 'en-US');
  assert.ok(medirRiscoFronteira('The result is saved.', 'Therefore, the report is updated.', 'en-US') > segura);
  assert.ok(medirRiscoFronteira('The result is saved.', 'This confirms the hypothesis.', 'en-US') > segura);
  assert.ok(medirRiscoFronteira('The policy allows access.', 'Unless the room is closed.', 'en-US') > segura);

  const texto = 'The team checks the data. This confirms the hypothesis. The team records the final result.';
  const origem = slideTexto(texto);
  const plano = planejarDivisao(origem, { quantidadeSlides: 2, idioma: 'en-US' });
  assert.equal(plano.ok, true);
  if (!plano.ok) return;
  assert.equal(plano.tipoDeCorte, 'frases');
  const partes = plano.slides.map((slide) => slide.blocks.find((block) => block.id === 'body').data.texto);
  assert.equal(partes.join(''), texto);
  assert.ok(partes.every((parte) => /[.!?…]["'»”’)}\]]*\s*$/u.test(parte)));
  assert.equal(validarPreviaDivisao(origem, plano.slides), true);
});
