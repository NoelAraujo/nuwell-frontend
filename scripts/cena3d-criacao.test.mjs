// MEMÓRIA: não remover este import. Execute via npm test -- scripts/cena3d-criacao.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buscarItens,
  gruposDaDisciplina,
  itensDeCamada,
  itensDeMarcacao,
  itensDeMovimento,
} from '../src/lib/block-studio/cena3d/adicionar/itens.ts';
import { proximoDaGrade } from '../src/lib/block-studio/cena3d/adicionar/navegacao.ts';
import { lugarDaNovaPeca, posicaoLivre } from '../src/lib/block-studio/cena3d/adicionar/posicao.ts';
import { nomeDaImagem, problemaDaImagem } from '../src/lib/block-studio/cena3d/imagemDaCamada.ts';
import {
  afastarCamadas,
  alternarEtapaDaAnotacao,
  inverterAncoras,
  retirarAncora,
  travadaEfetiva,
} from '../src/lib/block-studio/cena3d/propriedades/operacoes.ts';

const pt = (br) => br;
const peca = (id, extra = {}) => ({ id, peca: 'fis-bloco', x: 0, y: 0, ...extra });

test('a peça nova entra no centro e, ocupado, no lugar livre mais perto dele', () => {
  assert.deepEqual(posicaoLivre([]), { x: 0, y: 0 });
  const segunda = posicaoLivre([{ x: 0, y: 0 }]);
  assert.ok(Math.hypot(segunda.x, segunda.y) >= 70 && Math.hypot(segunda.x, segunda.y) <= 70.1);
  const ocupadas = [{ x: 0, y: 0 }];
  for (let i = 0; i < 40; i++) {
    const lugar = posicaoLivre(ocupadas);
    assert.ok(
      ocupadas.every((o) => Math.hypot(o.x - lugar.x, o.y - lugar.y) >= 70),
      `a ${i + 2}ª peça não cai em cima de outra`,
    );
    assert.ok(Math.abs(lugar.x) <= 560 && Math.abs(lugar.y) <= 560, 'dentro dos limites da cena');
    ocupadas.push(lugar);
  }
});

test('bases travadas não ocupam o centro; camadas se empilham no mesmo lugar', () => {
  const mesa = peca('p1', { peca: 'opt-mesa', travada: true });
  const livre = lugarDaNovaPeca([mesa], 'opt-laser', (p) => Boolean(p.travada));
  assert.deepEqual(livre, { x: 0, y: 0 });
  const camada = (id, altura, x = 0) => peca(id, { peca: 'for-camada', altura, x });
  assert.deepEqual(lugarDaNovaPeca([], 'for-camada', () => false), { x: 0, y: 0 });
  assert.deepEqual(lugarDaNovaPeca([camada('a', 0, 30), camada('b', 60, 30)], 'for-camada', () => false), {
    x: 30,
    y: 0,
    altura: 90,
  });
});

test('a busca ignora acento e maiúsculas, exige todos os termos e não repete', () => {
  const itens = [
    { chave: 'a', nome: 'Pêndulo simples', palavras: 'oscilação', icone: '', acao: { tipo: 'peca', peca: 'a' } },
    { chave: 'b', nome: 'Béquer', palavras: 'vidro laboratório', icone: '', acao: { tipo: 'peca', peca: 'b' } },
    { chave: 'a', nome: 'Pêndulo simples', palavras: 'oscilação', icone: '', acao: { tipo: 'peca', peca: 'a' } },
  ];
  assert.deepEqual(buscarItens(itens, 'PENDULO').map((i) => i.chave), ['a']);
  assert.deepEqual(buscarItens(itens, 'vidro bequer').map((i) => i.chave), ['b']);
  assert.deepEqual(buscarItens(itens, 'vidro pendulo'), []);
  assert.deepEqual(buscarItens(itens, '   '), []);
  assert.equal(buscarItens(Array.from({ length: 90 }, (_, i) => ({ ...itens[0], chave: `k${i}` })), 'pendulo').length, 60);
});

test('camadas e marcações têm ação própria; marcações dependem de haver peças', () => {
  assert.deepEqual(itensDeCamada(pt).map((i) => i.acao.tipo), ['camada-desenho', 'camada-imagem']);
  const vazio = itensDeMarcacao(pt, 0);
  assert.ok(vazio.every((i) => i.indisponivel), 'sem peças nada se liga');
  const uma = itensDeMarcacao(pt, 1);
  assert.deepEqual(uma.map((i) => Boolean(i.indisponivel)), [false, true, true]);
  assert.ok(itensDeMarcacao(pt, 2).every((i) => !i.indisponivel));
  assert.deepEqual(itensDeMarcacao(pt, 2).map((i) => i.acao.marca), ['pin', 'feixe', 'fluxo']);
});

test('movimento e gráficos pegam trajetória, fluxo e gráfico da matemática', () => {
  const parte = (id) => ({ id, name: id, icon: 'M0 0', words: '' });
  const disciplina = {
    id: 'matematica',
    name: 'Matemática',
    icon: '',
    scenes: [],
    groups: [
      { name: 'A', parts: [parte('mat-terreno'), parte('mat-trajetoria'), parte('mat-grafico')] },
      { name: 'B', parts: [parte('mat-fluxo')] },
    ],
  };
  assert.deepEqual(itensDeMovimento(disciplina).map((i) => i.chave), ['mat-trajetoria', 'mat-fluxo', 'mat-grafico']);
  assert.deepEqual(gruposDaDisciplina(disciplina).map((g) => g.nome), ['A', 'B']);
});

test('as setas andam pela grade de blocos', () => {
  const bloco = (col, linha) => ({ left: col * 100, right: col * 100 + 90, top: linha * 80, bottom: linha * 80 + 70 });
  const grade = [bloco(0, 0), bloco(1, 0), bloco(2, 0), bloco(0, 1), bloco(1, 1)];
  assert.equal(proximoDaGrade(grade, 0, 'ArrowRight'), 1);
  assert.equal(proximoDaGrade(grade, 2, 'ArrowRight'), 3, 'a ordem segue para a próxima linha');
  assert.equal(proximoDaGrade(grade, 0, 'ArrowLeft'), -1, 'no começo, quem chama volta às categorias');
  assert.equal(proximoDaGrade(grade, 1, 'ArrowDown'), 4);
  assert.equal(proximoDaGrade(grade, 2, 'ArrowDown'), 4, 'sem bloco logo abaixo, o mais próximo da linha de baixo');
  assert.equal(proximoDaGrade(grade, 4, 'ArrowUp'), 1);
  assert.equal(proximoDaGrade(grade, 4, 'ArrowDown'), -1);
  assert.equal(proximoDaGrade(grade, 1, 'ArrowUp'), -1);
  assert.equal(proximoDaGrade(grade, 3, 'End'), 4);
  assert.equal(proximoDaGrade(grade, 3, 'Home'), 0);
  assert.equal(proximoDaGrade([], 0, 'ArrowDown'), -1);
});

test('afastar camadas põe as alturas em passos iguais, sem trocar a ordem', () => {
  const montagem = {
    pecas: [
      peca('a', { peca: 'for-camada', altura: 100 }),
      peca('b', { peca: 'for-camada' }),
      peca('c', { peca: 'for-camada', altura: 4 }),
      peca('mesa', { peca: 'opt-mesa' }),
    ],
    marcas: [],
    etapas: [],
  };
  const depois = afastarCamadas(montagem, ['a', 'b', 'c', 'mesa']);
  const altura = (id) => depois.pecas.find((p) => p.id === id).altura ?? 0;
  assert.deepEqual([altura('b'), altura('c'), altura('a')], [0, 30, 60]);
  assert.equal(altura('mesa'), 0, 'o que não é camada fica como estava');
});

test('marcas: retirar ponto respeita o mínimo, inverter e escolher as etapas', () => {
  const ancora = (peca) => ({ peca, ponto: [0, 0, 0] });
  const montagem = {
    pecas: [],
    marcas: [
      { tipo: 'feixe', cor: '#fff', animado: true, ancoras: [ancora('a'), ancora('b'), ancora('c')] },
      { tipo: 'fluxo', cor: '#fff', ancoras: [ancora('a'), ancora('b')], efeito: 'chuva', largura: 40, densidade: 50, velocidade: 3, idaEVolta: false },
      { tipo: 'pin', cor: '#fff', texto: 'x', dx: 0, dy: 0, ancoras: [ancora('a')] },
    ],
    etapas: [{ nome: '1' }, { nome: '2' }, { nome: '3' }],
  };
  assert.deepEqual(retirarAncora(montagem, 0, 1).marcas[0].ancoras.map((a) => a.peca), ['a', 'c']);
  assert.equal(retirarAncora(montagem, 1, 0), montagem, 'o fluxo precisa de duas');
  assert.equal(retirarAncora(montagem, 2, 0), montagem, 'a anotação precisa de uma');
  assert.deepEqual(inverterAncoras(montagem, 1).marcas[1].ancoras.map((a) => a.peca), ['b', 'a']);
  const sem2 = alternarEtapaDaAnotacao(montagem, 2, 1);
  assert.deepEqual(sem2.marcas[2].etapas, [0, 2]);
  const sem0 = alternarEtapaDaAnotacao(sem2, 2, 0);
  assert.deepEqual(sem0.marcas[2].etapas, [2]);
  assert.equal(alternarEtapaDaAnotacao(sem0, 2, 2), sem0, 'a última etapa marcada fica');
  const volta = alternarEtapaDaAnotacao(alternarEtapaDaAnotacao(sem0, 2, 0), 2, 1);
  assert.equal(volta.marcas[2].etapas, undefined, 'todas marcadas = em todas');
});

test('travada vem do bloco ou, sem ele, da definição', () => {
  assert.equal(travadaEfetiva({}, { locked: true }), true);
  assert.equal(travadaEfetiva({ travada: false }, { locked: true }), false);
  assert.equal(travadaEfetiva({}, undefined), false);
});

test('o nome da imagem da camada é um arquivo válido do projeto', () => {
  const nome = nomeDaImagem('Mapa do Brasil (versão 2).PNG', 1_700_000_000_000);
  assert.match(nome, /^[A-Za-z0-9][A-Za-z0-9._-]*\.png$/);
  assert.ok(nome.length <= 120);
  assert.match(nomeDaImagem('???.jpg', 1), /^camada-1\.jpg$/);
  assert.equal(problemaDaImagem({ name: 'a.png', size: 10 }, pt), null);
  assert.ok(problemaDaImagem({ name: 'a.pdf', size: 10 }, pt));
  assert.ok(problemaDaImagem({ name: 'a.png', size: 30 * 1024 * 1024 }, pt));
});
