// MEMÓRIA: não remover este import. Use npm test -- scripts/grade.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
// Testes da grade do slide (src/lib/deck/grade.ts). Rodar: node --test scripts/grade.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PESO_INTRINSECO_BLOCO,
  distribuir,
  encolherBloco,
  expandirBloco,
  gradeDeTexto,
  igualarFaixas,
  inserirEmDirecao,
  inserirJunto,
  ordemDeLeitura,
  redimensionarFaixas,
  remover,
  retangulos,
  simplificarGrade,
  trocar,
  validarGrade,
  cssDaGrade,
} from '../../src/lib/deck/grade.ts';
import { calcularPesosProporcionais, comporAutomatico } from '../../src/lib/deck/presets.ts';

const bento = () =>
  gradeDeTexto(
    [1.45, 0.95, 0.95, 1.05],
    [1, 1.2, 1],
    ['title intro intro intro', 'title percent time photo', 'equation list quote photo'],
  );
const linhas = (g) => g.areas.map((l) => l.join(' '));

test('valida retângulos e recusa área em L, pesos e tamanhos errados', () => {
  assert.deepEqual(validarGrade(bento()), []);
  assert.match(validarGrade(gradeDeTexto([1, 1], [1, 1], ['a a', 'a b'])).join(), /"a" não forma um retângulo/);
  assert.match(validarGrade(gradeDeTexto([1, 0], [1], ['a b'])).join(), /maior que zero/);
  assert.match(validarGrade(gradeDeTexto([1, 1], [1], ['a b c'])).join(), /3 nomes/);
});

test('ordem de leitura: de cima para baixo, da esquerda para a direita', () => {
  assert.deepEqual(ordemDeLeitura(bento()), [
    'title',
    'intro',
    'percent',
    'time',
    'photo',
    'equation',
    'list',
    'quote',
  ]);
});

test('trocar e distribuir só mudam quem ocupa cada área', () => {
  assert.deepEqual(linhas(trocar(bento(), 'title', 'photo'))[0], 'photo intro intro intro');
  const g = distribuir(bento(), ['intro', 'percent', 'title', 'time', 'photo', 'equation', 'list', 'quote']);
  assert.deepEqual(linhas(g), ['intro percent percent percent', 'intro title time photo', 'equation list quote photo']);
  assert.deepEqual(validarGrade(g), []);
});

test('remover passa a área para um vizinho que continua retângulo', () => {
  const g = remover(bento(), 'time');
  assert.deepEqual(linhas(g)[1], 'title percent percent photo');
  assert.deepEqual(validarGrade(g), []);
  assert.equal(retangulos(g).has('time'), false);
});

test('remover divide o buraco entre vizinhos empilhados', () => {
  const g = remover(bento(), 'photo'); // photo: coluna 4, linhas 2 e 3
  assert.deepEqual(linhas(g), ['title intro intro intro', 'title percent time time', 'equation list quote quote']);
  assert.deepEqual(validarGrade(g), []);
  const sozinho = remover(gradeDeTexto([1, 1], [1, 1], ['a b', 'a c']), 'a'); // b e c, cada um na sua linha
  assert.deepEqual(linhas(sozinho), ['b b', 'c c']);
});

test('inserir junto divide a área do vizinho, antes ou depois', () => {
  const depois = inserirJunto(bento(), 'novo', 'intro', true); // intro tem 3 colunas: divide 2 + 1
  assert.deepEqual(linhas(depois)[0], 'title intro intro novo');
  const antes = inserirJunto(bento(), 'novo', 'photo', false); // photo: 1 coluna x 2 linhas, mais alta que larga? decide pelo peso
  assert.deepEqual(validarGrade(antes), []);
  assert.ok(ordemDeLeitura(antes).indexOf('novo') < ordemDeLeitura(antes).indexOf('photo'));
  const celula = inserirJunto(bento(), 'novo', 'percent', true); // uma célula só: a faixa duplica
  assert.deepEqual(validarGrade(celula), []);
  assert.equal(celula.colunas.length, 5);
  assert.deepEqual(retangulos(celula).get('intro'), { c0: 1, c1: 5, l0: 0, l1: 1 });
});

test('inserir num slide vazio ocupa a grade', () => {
  assert.deepEqual(linhas(inserirJunto({ colunas: [], linhas: [], areas: [] }, 'a', null, true)), ['a']);
  assert.deepEqual(linhas(inserirJunto(gradeDeTexto([1, 1], [1], ['x .']), 'a', null, true)), ['x a']);
});

test('grade com rolagem: inserir abre linha, remover tira a linha, linhas na altura do conteúdo', () => {
  const coluna = { ...gradeDeTexto([1], [1, 1, 1], ['a', 'b', 'c']), rolagem: true };
  assert.deepEqual(linhas(inserirJunto(coluna, 'n', 'a', true)), ['a', 'n', 'b', 'c']);
  assert.deepEqual(linhas(inserirJunto(coluna, 'n', 'c', true)), ['a', 'b', 'c', 'n']);
  assert.deepEqual(linhas(inserirJunto(coluna, 'n', 'a', false)), ['n', 'a', 'b', 'c']);
  const sem = remover(coluna, 'b');
  assert.deepEqual(linhas(sem), ['a', 'c']);
  assert.equal(sem.linhas.length, 2);
  assert.equal(sem.rolagem, true);
  assert.equal(cssDaGrade(coluna).rows, 'max-content max-content max-content');
  assert.deepEqual(linhas(distribuir(coluna, ['c', 'a', 'b'])), ['c', 'a', 'b']);
});

test('css da grade', () => {
  assert.equal(cssDaGrade(bento()).areas.split('" "').length, 3);
  assert.equal(cssDaGrade(bento()).columns, '1.45fr 0.95fr 0.95fr 1.05fr');
});

test('rolagem: remover o único bloco visível deixa uma célula vazia, não uma grade sem linhas', async () => {
  const { remover, validarGrade, VAZIO } = await import('../../src/lib/deck/grade.ts');
  const grade = { colunas: [1], linhas: [1], areas: [['a']], rolagem: true };
  const nova = remover(grade, 'a');
  assert.deepEqual(validarGrade(nova), []);
  assert.deepEqual(nova.areas, [[VAZIO]]);
  assert.deepEqual(nova.linhas, [1]);
  assert.equal(nova.rolagem, true);
  // com duas colunas a célula vazia ocupa a largura toda
  const larga = remover({ colunas: [1, 1], linhas: [1], areas: [['a', 'a']], rolagem: true }, 'a');
  assert.deepEqual(larga.areas, [[VAZIO, VAZIO]]);
  assert.deepEqual(validarGrade(larga), []);
});

test('simplificar funde colunas e linhas vizinhas idênticas somando os pesos', () => {
  const colunas = simplificarGrade(gradeDeTexto([1, 1, 1], [1], ['a a b']));
  assert.deepEqual(colunas.colunas, [2, 1]);
  assert.deepEqual(linhas(colunas), ['a b']);
  const linhasIguais = simplificarGrade(gradeDeTexto([1], [1, 1, 1], ['a', 'a', 'b']));
  assert.deepEqual(linhasIguais.linhas, [2, 1]);
  assert.deepEqual(linhas(linhasIguais), ['a', 'b']);
  // Colunas cujos nomes diferem em QUALQUER linha não se fundem.
  const diferentes = simplificarGrade(gradeDeTexto([1, 1], [1, 1], ['a a', 'a b']));
  assert.equal(diferentes.colunas.length, 2);
  assert.deepEqual(validarGrade(simplificarGrade(bento())), []);
});

test('arrastar a divisória mantém a soma, limita a largura a 5% e gruda em 3:1', () => {
  const base = gradeDeTexto([1, 1], [1], ['a b']);
  const cresceu = redimensionarFaixas(base, 'coluna', 0, 0.2);
  assert.equal(cresceu.colunas[0] + cresceu.colunas[1], 2);
  assert.ok(cresceu.colunas[0] > 1);
  assert.deepEqual(validarGrade(cresceu), []);
  // Piso manual de coluna: 5% do total (2) em cada lado.
  const noPiso = redimensionarFaixas(base, 'coluna', 0, 100);
  assert.equal(+noPiso.colunas[1].toFixed(4), 0.1);
  assert.equal(+noPiso.colunas[0].toFixed(4), 1.9);
  // Ímã: 1,48/0,52 está a 5% de 3:1 → gruda em 1,5/0,5.
  const grudou = redimensionarFaixas(base, 'coluna', 0, 0.48);
  assert.deepEqual(grudou.colunas, [1.5, 0.5]);
  const comIndicadores = gradeDeTexto([0.75, 0.75, 0.75, 2.75], [1], ['a b c d']);
  const fotoMaior = redimensionarFaixas(comIndicadores, 'coluna', 2, -0.4);
  assert.deepEqual(fotoMaior.colunas.map((valor) => +valor.toFixed(4)), [0.75, 0.75, 0.35, 3.15]);
  assert.deepEqual(redimensionarFaixas(comIndicadores, 'coluna', 2, 0), comIndicadores);
  const faixaImportada = gradeDeTexto([0.02, 0.98], [1], ['a b']);
  assert.deepEqual(redimensionarFaixas(faixaImportada, 'coluna', 0, 0.01).colunas, [0.03, 0.97]);
  // Linhas mantêm o piso anterior.
  const linhasGrade = redimensionarFaixas(gradeDeTexto([1], [1, 1], ['a', 'b']), 'linha', 0, 0.2);
  assert.deepEqual(validarGrade(linhasGrade), []);
  assert.equal(+linhasGrade.linhas[0].toFixed(4), 1.2);
  const linhaNoPiso = redimensionarFaixas(gradeDeTexto([1], [1, 1], ['a', 'b']), 'linha', 0, 100);
  assert.equal(+linhaNoPiso.linhas[1].toFixed(4), 0.3);
  // Duplo clique: 1:1.
  assert.deepEqual(igualarFaixas(gradeDeTexto([3, 1], [1], ['a b']), 'coluna', 0).colunas, [2, 2]);
});

test('expandir e encolher respeitam o retângulo e só usam células vazias', () => {
  const cresceu = expandirBloco(gradeDeTexto([1, 1], [1], ['a .']), 'a', 'direita');
  assert.deepEqual(linhas(cresceu), ['a a']);
  assert.deepEqual(validarGrade(cresceu), []);
  assert.deepEqual(linhas(encolherBloco(cresceu, 'a', 'direita')), ['a .']);
  // Ocupado à direita: nada muda.
  assert.deepEqual(linhas(expandirBloco(gradeDeTexto([1, 1], [1], ['a b']), 'a', 'direita')), ['a b']);
  // Bloco de uma célula não encolhe.
  assert.deepEqual(linhas(encolherBloco(gradeDeTexto([1], [1], ['a']), 'a', 'abaixo')), ['a']);
  const vertical = expandirBloco(gradeDeTexto([1], [1, 1], ['a', '.']), 'a', 'abaixo');
  assert.deepEqual(linhas(vertical), ['a', 'a']);
  // A área reservada que o bloco engoliu deixa de existir.
  const reservada = { ...gradeDeTexto([1, 1], [1], ['a .']), vagas: [{ c0: 1, c1: 2, l0: 0, l1: 1 }] };
  const comeu = expandirBloco(reservada, 'a', 'direita');
  assert.deepEqual(comeu.vagas, []);
  assert.deepEqual(validarGrade(comeu), []);
});

test('inserirEmDirecao abre a coluna/linha exatamente na borda pedida', () => {
  const base = gradeDeTexto([1, 1], [1], ['a b']);
  const direita = inserirEmDirecao(base, 'n', 'a', 'direita');
  assert.deepEqual(linhas(direita), ['a n b']);
  assert.deepEqual(direita.colunas, [1, 1, 1]);
  assert.deepEqual(validarGrade(direita), []);
  assert.deepEqual(linhas(inserirEmDirecao(base, 'n', 'b', 'esquerda')), ['a n b']);
  assert.deepEqual(inserirEmDirecao(base, 'n', 'a', 'direita', 2).colunas, [1, 2, 1]);
  const linhasGrade = gradeDeTexto([1], [1, 1], ['a', 'b']);
  assert.deepEqual(linhas(inserirEmDirecao(linhasGrade, 'n', 'b', 'acima')), ['a', 'n', 'b']);
  assert.deepEqual(linhas(inserirEmDirecao(linhasGrade, 'n', 'a', 'abaixo')), ['a', 'n', 'b']);
  // Alvo fora da grade: nada muda.
  assert.deepEqual(inserirEmDirecao(base, 'n', 'z', 'direita'), base);
});

test('comporAutomatico distribui título compacto, pares leves e blocos pesados', () => {
  assert.deepEqual(comporAutomatico([]), { colunas: [1], linhas: [1], areas: [['.']] });
  const trio = comporAutomatico([
    { id: 't', type: 'titulo' },
    { id: 'x', type: 'texto' },
    { id: 'y', type: 'texto' },
  ]);
  assert.deepEqual(validarGrade(trio), []);
  assert.equal(trio.colunas.length, 2);
  assert.equal(trio.linhas.length, 2);
  assert.ok(trio.linhas[0] < trio.linhas[1]);
  const comPesado = comporAutomatico([
    { id: 't', type: 'titulo' },
    { id: 'f', type: 'figura' },
    { id: 'x', type: 'texto' },
  ]);
  assert.deepEqual(validarGrade(comPesado), []);
  assert.equal(comPesado.colunas.length, 1);
  assert.deepEqual(comPesado.areas[1], ['f']);
});

test('pesos intrínsecos e pesos proporcionais limitam a razão a 2,5:1', () => {
  assert.equal(PESO_INTRINSECO_BLOCO.titulo, 0.25);
  assert.ok(PESO_INTRINSECO_BLOCO.figura > PESO_INTRINSECO_BLOCO.texto);
  const slide = {
    grid: gradeDeTexto([1, 1], [1], ['leve denso']),
    blocks: [
      { id: 'leve', type: 'texto', data: { texto: 'curto' } },
      { id: 'denso', type: 'texto', data: { texto: 'palavra '.repeat(400) } },
    ],
  };
  const pesos = calcularPesosProporcionais(slide);
  assert.equal(pesos.length, 2);
  assert.ok(pesos[1] > pesos[0]);
  assert.ok(pesos[1] / pesos[0] <= 2.5 + 1e-9);
  assert.ok(Math.min(...pesos) >= 0.15 * (pesos[0] + pesos[1]) - 1e-9);
});
