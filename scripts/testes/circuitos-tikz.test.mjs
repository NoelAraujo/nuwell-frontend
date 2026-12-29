// MEMÓRIA: não remover este import. Execute via npm test -- scripts/circuitos-tikz.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { carregarCatalogo } from '../../mockups/formas-3d/empacotar.mjs';
import { lerCircuitikz, pecasSemPosicao } from '../../src/lib/cenas3d/circuits/tikz.js';

const T = String.raw;
let C;
before(async () => {
  C = await carregarCatalogo();
});

/** Lê e exige que não haja erro. */
function le(codigo) {
  const r = lerCircuitikz(codigo);
  assert.deepEqual(r.erros, [], codigo);
  return r;
}
const erro = (codigo) => {
  const { erros } = lerCircuitikz(codigo);
  assert.ok(erros.length, 'devia dar erro: ' + codigo);
  return erros[0];
};
const peca = (r, id) => r.pecas.find((p) => p.id === id) ?? assert.fail(`sem ${id}: ${r.pecas.map((p) => p.id)}`);
const no = (r, terminal) => {
  const [id, t] = terminal.split('.');
  return peca(r, id).ligacoes[t] ?? assert.fail(terminal);
};
/** `ligados(r, 'R1.b', 'C1.a')`: todos no mesmo nó. */
const ligados = (r, ...ts) =>
  assert.equal(new Set(ts.map((t) => no(r, t))).size, 1, `${ts}: ${ts.map((t) => no(r, t))}`);
const separados = (r, a, b) => assert.notEqual(no(r, a), no(r, b), `${a} e ${b} não deviam se ligar`);
const codigos = (lista) => lista.map((x) => x.codigo);

/** Simula com as peças reais do catálogo, sem posicionar nada. */
function simula(r) {
  const def = (id) => C.items.get(id) ?? assert.fail(`peça ${id} não existe no catálogo`);
  const sim = C.createSim();
  sim.load(pecasSemPosicao(r, (id, v) => def(id).circuit({ ...C.defaultsOf(def(id)), ...v })));
  assert.equal(sim.error, null);
  return sim;
}
const perto = (valor, esperado, tol, nome = '') =>
  assert.ok(Math.abs(valor - esperado) <= tol, `${nome} ${valor} ≠ ${esperado} ± ${tol}`);

/* ---------- Circuitos completos ---------- */

const DIVISOR = T`\begin{circuitikz}[american]
  \draw (0,0) node[ground]{} to[V=9V, invert, l=$V_1$] (0,3)
    to[R, l=$R_1$, a=$1\,\mathrm{k\Omega}$, *-*] (3,3)
    to[R=$R_2$, l2=$R_2$ and 2k] (3,0) -- (0,0);
\end{circuitikz}`;

test('divisor de tensão: ligações, valores e tensão resolvida com as peças do catálogo', () => {
  const r = le(DIVISOR);
  assert.deepEqual(peca(r, 'R1').params, { R: 1000 });
  assert.deepEqual(peca(r, 'R2').params, { R: 2000 });
  ligados(r, 'V1.pos', 'R1.a');
  ligados(r, 'R1.b', 'R2.a');
  ligados(r, 'R2.b', 'V1.neg', 'GND.a');
  assert.equal(no(r, 'V1.neg'), 'gnd');
  const sim = simula(r);
  sim.dc();
  perto(sim.voltageAt('R2', 'a') - sim.voltageAt('R2', 'b'), 6, 0.01, 'U2');
});

const LED = T`\begin{circuitikz}
  \draw (0,0) to[battery1=9V, n=B1, invert] (0,3) to[nos, l=S1] (2,3) to[R=470] (4,3)
    to[leD, l=$LED_1$, color=green] (4,0) -- (0,0);
  % nuwell: S1 ligada=sim
\end{circuitikz}`;

test('LED: polaridade da bateria e do diodo, cor e diretiva de comentário', () => {
  const r = le(LED);
  assert.equal(peca(r, 'B1').peca, 'elx-bateria9');
  ligados(r, 'B1.pos', 'S1.a');
  ligados(r, 'B1.neg', 'LED1.k');
  assert.equal(peca(r, 'LED1').params.cor, 'green');
  assert.equal(peca(r, 'S1').params.ligada, true);
  const sim = simula(r);
  sim.dc();
  const i = sim.stateOf('LED1').i.d;
  assert.ok(i > 0.012 && i < 0.018, `corrente do LED: ${i}`);
});

const INVERSOR = T`\begin{circuitikz}[american]
  \draw (0,0) node[op amp] (U1) {};
  \draw (U1.-) to[R=1k, l_=$R_1$] ++(-3,0) coordinate (in) to[V=1V] (in |- 0,-3) node[ground]{};
  \draw (U1.-) -- ++(0,1.5) coordinate (x) to[R=10k, l=$R_f$] (x -| U1.out) -- (U1.out);
  \draw (U1.+) -- (U1.+ |- 0,-3) node[ground]{};
  \draw (U1.out) to[short, *-o] ++(1,0) node[right]{$v_o$};
\end{circuitikz}`;

test('amplificador inversor: âncoras, |-, terras separados e alimentação implícita', () => {
  const r = le(INVERSOR);
  assert.equal(peca(r, 'U1').peca, 'elx-741');
  ligados(r, 'U1.p2', 'R1.a', 'Rf.a');
  ligados(r, 'U1.p6', 'Rf.b');
  ligados(r, 'U1.p3', 'V1.neg', 'GND.a');
  assert.ok(codigos(r.avisos).includes('alimentacao'));
  assert.equal(peca(r, 'FONTE±12V').implicita, true);
  const sim = simula(r);
  for (let k = 0; k < 20; k++) sim.advance(1e-3);
  perto(sim.voltageAt('U1', 'p6') - sim.voltageAt('GND', 'a'), -10, 0.05, 'saída');
});

const PISCA = T`\documentclass{standalone}
\usepackage{circuitikz}
\begin{document}
\begin{circuitikz}
  \node[dipchip, num pins=8, hide numbers] (U) at (0,0) {NE555};
  \draw (U.pin 1) -- ++(-1,0) coordinate (a) -- (a |- 0,-3) coordinate (g) node[ground]{};
  \draw (U.pin 8) -- ++(1,0) coordinate (v) -- ++(0,1.5) node[vcc]{5V};
  \draw (U.pin 4) -- ++(-0.4,0) -- ++(0,-0.8) coordinate (r) -- (r -| 4,0) -- (4,0 |- v) -- (v);
  \draw (v) to[R=1k, l=$R_A$] ++(0,-1.2) coordinate (d);
\end{circuitikz}
\end{document}`;

test('dipchip: pinos pela numeração real, trilho com valor vira fonte', () => {
  const r = le(PISCA);
  const u = r.pecas.find((p) => p.peca === 'elx-555');
  assert.equal(u.ligacoes.p1, 'gnd');
  assert.equal(u.ligacoes.p8, u.ligacoes.p4);
  assert.equal(u.ligacoes.p8, peca(r, 'FONTE5V').ligacoes.pos);
  assert.equal(u.ligacoes.p8, no(r, 'RA.a'));
  assert.equal(r.nos.find((n) => n.id === u.ligacoes.p8).rotulo, '5V');
});

const EMISSOR = T`\begin{circuitikz}
  \draw (0,0) node[npn] (Q1) {2N2222};
  \draw (Q1.C) to[R=1k] ++(0,2) node[vcc]{$+12V$};
  \draw (Q1.E) node[ground]{};
  \draw (Q1.base) to[R=100k] ++(-2,0) |- (0,3.5);
  \draw (0,3.5) node[vcc]{$+12V$};
\end{circuitikz}`;

test('transistor: apelidos de âncora, trilhos de mesmo nome são um nó só', () => {
  const r = le(EMISSOR);
  assert.equal(peca(r, 'Q1').peca, 'elx-2n2222');
  ligados(r, 'Q1.c', 'R1.a');
  ligados(r, 'R1.b', 'R2.b', 'FONTE12V.pos');
  ligados(r, 'Q1.e', 'GND.a');
  assert.equal(r.pecas.filter((p) => p.peca.startsWith('elx-fonte')).length, 1);
  const sim = simula(r);
  sim.dc();
  perto(sim.voltageAt('Q1', 'b'), 0.7, 0.15, 'Vbe');
});

/* ---------- Conectividade ---------- */

const CRUZ = (meio) => T`\begin{circuitikz}
  \draw (0,1) to[R, n=A] (1.5,1) -- (4,1); \draw (2,0) -- (2,2) to[R, n=B] (2,4); ${meio}
\end{circuitikz}`;

test('fios que se cruzam só se ligam com bolinha', () => {
  const sem = le(CRUZ(''));
  separados(sem, 'A.b', 'B.a');
  assert.ok(codigos(sem.avisos).includes('cruzamento'));
  const com = le(CRUZ(T`\node[circ] at (2,1) {};`));
  ligados(com, 'A.b', 'B.a');
  assert.ok(!codigos(com.avisos).includes('cruzamento'));
  const ponte = le(
    T`\draw (0,1) to[R, n=A] (1.5,1) to[crossing] (4,1); \draw (2.75,0) -- (2.75,2) to[R, n=B] (2.75,4);`,
  );
  separados(ponte, 'A.b', 'B.a');
  assert.ok(!codigos(ponte.avisos).includes('cruzamento'));
});

test('coordenada escrita sobre outro fio liga e avisa', () => {
  const r = le(T`\draw (0,1) to[R, n=A] (1.5,1) -- (4,1); \draw (2,-1) -- (2,1) -- (2,2) to[R, n=B] (2,4);`);
  ligados(r, 'A.b', 'B.a');
  assert.ok(codigos(r.avisos).includes('ambiguo'));
});

test('ponta no meio do fio liga (T), e também no trecho de fio de um componente', () => {
  const r = le(
    T`\draw (0,0) to[R, n=A] (4,0) -- (6,0); \draw (5,0) to[C, n=B] (5,-2); \draw (0.5,0) to[C, n=D] (0.5,-2);`,
  );
  ligados(r, 'A.b', 'B.a');
  ligados(r, 'A.a', 'D.a');
});

test('ponta em cima do símbolo ou quase encostada não liga e avisa', () => {
  const corpo = le(T`\draw (0,0) to[R, n=A] (4,0); \draw (2,0) to[C, n=B] (2,-2);`);
  separados(corpo, 'A.a', 'B.a');
  assert.ok(codigos(corpo.avisos).includes('no-corpo'));
  const quase = le(T`\draw (0,0) to[R, n=A] (2,0); \draw (2.08,0) to[C, n=B] (2.08,-2);`);
  separados(quase, 'A.b', 'B.a');
  assert.ok(codigos(quase.avisos).includes('quase'));
});

test('coordenadas: ++, +, polar, cálculo, escopo com escala e unidades chegam ao mesmo ponto', () => {
  for (const fim of [
    '++(2,0)',
    '(0:2)',
    '($(0,0)+(2,0)$)',
    '($(0,0)!0.5!(4,0)$)',
    '(20mm,0)',
    '({1+1},0)',
    '(0,0 -| 2,5)',
    '(P)',
  ]) {
    const r = le(T`\coordinate (P) at (2,0); \draw (0,0) to[R, n=A] ${fim}; \draw (2,0) to[C, n=B] (2,-2);`);
    ligados(r, 'A.b', 'B.a');
  }
  const mais = le(T`\draw (0,0) to[R, n=A] +(2,0) (0,0) ++(1,-3) to[R, n=D] ++(2,0); \draw (3,-3) to[C, n=B] (2,0);`);
  ligados(mais, 'A.b', 'B.b');
  ligados(mais, 'D.b', 'B.a');
  const escopo = le(
    T`\begin{scope}[shift={(1,1)}, scale=2] \draw (0,0) to[R, n=A] (1,0); \end{scope} \draw (3,1) to[C, n=B] (3,-1);`,
  );
  ligados(escopo, 'A.b', 'B.a');
});

test('âncoras acompanham giro, espelho, anchor=, noinv e bipoles/length', () => {
  // Posições medidas com circuitikz 1.8.5 (a versão embarcada em public/vendor/tikzjax).
  const casos = [
    ['npn, xscale=-1', 'B', [0.84, 0]],
    ['npn, rotate=90', 'C', [-0.77, 0]],
    ['npn, rotate=90, yscale=-1', 'C', [0.77, 0]],
    ['npn, yscale=-1, rotate=90', 'B', [0, 0.84]],
    ['npn, anchor=B', 'C', [0.84, 0.77]],
    ['pnp', 'C', [0, -0.77]],
    ['op amp', '-', [-1.19, 0.49]],
    ['op amp, noinv input up', '+', [-1.19, 0.49]],
    ['op amp, scale=.5', 'out', [0.595, 0]],
    ['american nand port', 'in 1', [-1.386, 0.28]],
    ['dipchip, num pins=14', 'pin 9', [1.12, -1.12]],
    ['dipchip, num pins=16', 'pin 14', [1.12, 0.84]],
  ];
  for (const [forma, ancora, [x, y]] of casos) {
    const { componentes } = lerCircuitikz(T`\node[${forma}] (X) at (0,0) {7400};`);
    const p = componentes[0].terminais[ancora];
    perto(p[0], x, 0.002, `${forma} ${ancora} x`);
    perto(p[1], y, 0.002, `${forma} ${ancora} y`);
  }
  const menor = lerCircuitikz(T`\ctikzset{bipoles/length=.7cm} \node[npn] (X) at (0,0) {};`);
  perto(menor.componentes[0].terminais.C[1], 0.385, 0.002, 'bipoles/length');
  const cursor = lerCircuitikz(T`\draw (0,0) to[pR, n=X] (0,4);`).componentes[0].terminais.w;
  perto(cursor[0], -0.56, 0.002, 'cursor');
});

/* ---------- Polaridade e valores ---------- */

test('polaridade segue o símbolo desenhado', () => {
  const casos = [
    ['battery1=5V', 'pos', 'a'],
    ['battery1=5V, invert', 'pos', 'b'],
    ['american voltage source=5V', 'pos', 'a'],
    ['american voltage source=5V, invert', 'pos', 'b'],
    ['V=5V', 'pos', 'a'],
    ['V<=5V', 'pos', 'b'],
    ['V=-5V', 'pos', 'b'],
    ['D', 'a', 'a'],
    ['zD=5.1V, invert', 'a', 'b'],
    ['eC=10u', 'a', 'a'],
    ['pC=10u', 'a', 'b'],
  ];
  for (const [chave, terminal, ponta] of casos) {
    const r = le(T`\draw (0,0) to[${chave}, n=X] (2,0) to[R, n=FIM] (4,0); \draw (0,0) to[C, n=INI] (0,2);`);
    ligados(r, `X.${terminal}`, ponta === 'a' ? 'INI.a' : 'FIM.a');
  }
});

test('valores: notações usuais viram SI', () => {
  const casos = [
    ['R=1k', 1000],
    ['R=4k7', 4700],
    ['R=220R', 220],
    ['R=$2{,}2\\,\\mathrm{k\\Omega}$', 2200],
    ['R=\\SI{10}{\\kilo\\ohm}', 10000],
    ['R=1<\\mega\\ohm>', 1e6],
    ['R, l=$R_{12}{=}330\\,\\Omega$', 330],
    ['R=$R_1$, a=47 k$\\Omega$', 47000],
  ];
  for (const [chave, ohms] of casos)
    assert.equal(le(T`\draw (0,0) to[${chave}] (2,0);`).pecas[0].params.R, ohms, chave);
  const cap = (texto) => le(T`\draw (0,0) to[${texto}] (2,0);`).pecas[0];
  assert.deepEqual([cap('C=100n').peca, cap('C=100n').params.C], ['elx-capacitor-ceramico', 100]);
  assert.deepEqual(
    [cap('C=$4{,}7\\,\\mu F$').peca, cap('C=$4{,}7\\,\\mu F$').params.C],
    ['elx-capacitor-poliester', 4700],
  );
  assert.deepEqual([cap('eC=470u').peca, cap('eC=470u').params.C], ['elx-capacitor-eletrolitico', 470]);
  const onda = le(T`\draw (0,0) to[sV, l={5V, 60Hz}] (0,2);`).pecas[0];
  assert.deepEqual(onda.params, { forma: 'sine', vpp: 10, freq: 60, faixa: '1' });
});

test('portas lógicas dividem o mesmo CI, com alimentação implícita', () => {
  const r = le(T`\node[american nand port] (A) at (0,0) {}; \node[nand port] (B) at (3,0) {};
    \draw (A.out) -- (B.in 1); \draw (A.out) |- (B.in 2); \draw (A.in 1) -- (A.in 2) -- ++(0,-1) node[ground]{};`);
  const ci = r.pecas.find((p) => p.peca === 'elx-7400');
  assert.deepEqual(ci.componentes, ['A', 'B']);
  assert.equal(ci.ligacoes.p3, ci.ligacoes.p4);
  assert.equal(ci.ligacoes.p3, ci.ligacoes.p5);
  assert.equal(ci.ligacoes.p7, 'gnd');
  assert.equal(ci.ligacoes.p14, peca(r, 'FONTE5V').ligacoes.pos);
});

test('todo parâmetro e todo terminal gerado existe no catálogo', () => {
  const lista = [
    ...[
      'R=1k',
      'R=4.7',
      'vR=10k',
      'pR=10k',
      'ldR',
      'thRn=10k',
      'C=1p',
      'C=2.2u',
      'C=22u',
      'eC=1m',
      'pC=2.2u',
      'L=10m',
      'D',
      'D=1N4148',
    ],
    ...[
      'sD',
      'zD=12V',
      'leD',
      'pD',
      'battery=6V',
      'battery=1.5V',
      'battery2=24V',
      'V=30V',
      'sV=1V',
      'sqV={5V, 2kHz}',
      'tV=1V',
    ],
    ...[
      'lamp={12V, 6W}',
      'nos',
      'ncs',
      'nopb',
      'ncpb',
      'fuse=1A',
      'voltmeter=5V',
      'ammeter=20mA',
      'loudspeaker=8',
      'buzzer=5V',
    ],
  ];
  const nos = ['op amp', 'npn', 'pnp', 'nmos', 'pmos', 'nigfete', 'spdt', 'elmech'].map(
    (f) => T`\node[${f}] at (0,0) {};`,
  );
  const cis = [[8, 'NE555'], [8, 'LM741'], [8, 'LM358'], [8, 'LM393'], [14, '74HC00'], [14, '74LS04'], [14, '7474'], [16, 'CD4027']]; // prettier-ignore
  const portas = ['and', 'or', 'nand', 'nor', 'xor', 'not'].map((f) => T`\node[${f} port] at (0,0) {};`);
  const codigo = [
    ...lista.map((c) => T`\draw (0,0) to[${c}] (3,0);`),
    ...nos,
    ...portas,
    ...cis.map(([n, nome]) => T`\node[dipchip, num pins=${n}] at (0,0) {${nome}};`),
  ];
  for (const c of codigo) {
    const r = le(c + T`\node[ground] at (9,9) {};`);
    for (const p of r.pecas) {
      const def = C.items.get(p.peca) ?? assert.fail(`${c}: ${p.peca}`);
      for (const [chave, v] of Object.entries(p.params)) {
        const param = def.params.find((x) => x.key === chave) ?? assert.fail(`${p.peca}: sem ${chave}`);
        assert.doesNotThrow(
          () => C.parseValue(param, typeof v === 'boolean' ? (v ? 'sim' : 'nao') : v),
          `${c}: ${chave}=${v}`,
        );
      }
      const { terminals } = def.circuit({ ...C.defaultsOf(def), ...p.params });
      for (const t of Object.keys(p.ligacoes)) assert.ok(t in terminals, `${p.peca} não tem o terminal ${t}`);
    }
  }
});

/* ---------- Erros ---------- */

test('erros em português, com linha, coluna e sugestão', () => {
  const e = erro('\\begin{circuitikz}\n\\draw (0,0)\n  to[Rs=1k] (2,0);\n\\end{circuitikz}');
  assert.equal(e.linha, 3);
  assert.equal(e.coluna, 6);
  assert.match(e.mensagem, /Componente desconhecido: to\[Rs\]; quis dizer "s?R/);
  const casos = [
    [T`\draw (0,0) to[R] (2,0)`, /Falta ";"/],
    [T`\draw (0,0) -- (1,0) \draw (0,0) to[R] (2,0);`, /Falta ";" antes de \\draw/],
    [T`\draw (0,0) to[R (2,0);`, /Falta fechar "\["/],
    [T`\draw (Q1.C) to[R] (2,0);`, /\(Q1\.C\) não existe/],
    [T`\node[npn] (Q1) at (0,0) {}; \draw (Q1.X) -- (2,0);`, /"X" não é um terminal de Q1\. Terminais: B, C, E/],
    [T`\draw (0,0) to[I=1mA] (2,0);`, /fonte de corrente ainda não tem peça/],
    [T`\node[transformer] at (0,0) {};`, /transformer.*ainda não tem conversão/],
    [T`\foreach \x in {0,1} {\draw (\x,0) to[R] (\x,2);}`, /foreach ainda não é convertido/],
    [T`\draw (0,0) to[V=50V] (2,0);`, /vai até 30 V/],
    [T`\draw (0,0) to[C=10k\Omega] (2,0);`, /está em Ω.*se mede em F/],
    [T`\draw (\a,0) to[R] (2,0);`, /macro \\a não foi definida/],
    [T`\node[op amp] at (0,0) {};`, /precisa de um terra/],
    [T`\draw (0,0) -- (2,0);`, /Não há componentes/],
    ['% nuwell: R9 luz=3\n\\draw (0,0) to[R, n=R1] (2,0);', /não há componente "R9"; quis dizer "R1"/],
    ['', /Não há componentes/],
  ];
  for (const [codigo, esperado] of casos) assert.match(erro(codigo).mensagem, esperado, codigo);
});

test('um erro não esconde os demais, nem o que está certo', () => {
  const r = lerCircuitikz('\\draw (0,0) to[Xyz] (2,0);\n\\draw (0,0) to[R, n=R1] (2,0);\n\\draw (0,0) to[I=1A] (0,2);');
  assert.deepEqual(
    r.erros.map((e) => e.linha),
    [1, 3],
  );
  assert.equal(r.ok, false);
  assert.ok(peca(r, 'R1'));
});

test('anotações não viram fio, e comentários não mudam as linhas', () => {
  const r = le(
    '% \\draw (0,0) -- (9,9);\n\\draw (0,0) to[R, n=A] (2,0) node[above]{saída 100\\%};\n\\draw[->] (0,0) -- (2,0);\n\\draw[dashed] (-1,-1) rectangle (3,1);',
  );
  separados(r, 'A.a', 'A.b');
  assert.deepEqual(
    r.avisos.filter((a) => a.codigo === 'decoracao').map((a) => a.linha),
    [3, 4],
  );
});

test('entrada hostil ou enorme termina rápido e sem exceção', () => {
  const inicio = performance.now();
  for (const lixo of [
    '\\draw ((((',
    '\\draw (0,0) to[',
    '}{',
    '\\',
    '\\draw (0,0) -- cycle;',
    '\\node',
    '$(',
    '\\end{scope}',
    null,
  ])
    assert.equal(lerCircuitikz(lixo).ok, false, String(lixo));
  assert.match(erro('x'.repeat(50_001)).mensagem, /50 mil/);
  const muitos = Array.from({ length: 900 }, (_, k) => `\\draw (${k % 30},${k}) to[R=1k] ++(2,0);`).join('\n');
  assert.equal(le(muitos).pecas.length, 900);
  assert.ok(performance.now() - inicio < 5000);
});

export { DIVISOR, EMISSOR, INVERSOR, LED, PISCA };
