// MEMÓRIA: não remover este import. Execute via npm test -- scripts/timeline-geometria.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularGeometriaTimeline, valorNumericoEvento } from '../../src/lib/blocos/timeline/geometria.ts';

const evento = (quando, valor) => ({ quando, titulo: 'Título do evento', ...(valor !== undefined ? { valor } : {}) });
const amostra = [
  evento('1957'),
  evento('1961'),
  evento('1962'),
  evento('1965'),
  evento('1969'),
  evento('1971'),
  evento('1986'),
  evento('1998'),
];
const calcular = (opcoes = {}) =>
  calcularGeometriaTimeline({ eventos: amostra, largura: 900, altura: 360, detalhe: false, ...opcoes });
const perto = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} ≠ ${b}`);

function conferirGeometria(g) {
  const horizontal = g.orientacao === 'horizontal';
  const usados = new Map();
  for (const marco of g.marcos) {
    const r = marco.rotulo;
    for (const valor of [marco.x, marco.y, r.x, r.y, r.largura, r.altura])
      assert.ok(Number.isFinite(valor), 'medida finita');
    assert.ok(marco.x >= -1e-7 && marco.x <= g.largura + 1e-7);
    assert.ok(marco.y >= -1e-7 && marco.y <= g.altura + 1e-7);
    assert.ok(r.x >= -1e-7 && r.x + r.largura <= g.largura + 1e-7, 'rótulo dentro das bordas horizontais');
    assert.ok(r.y >= -1e-7 && r.y + r.altura <= g.altura + 1e-7, 'rótulo dentro das bordas verticais');
    const anterior = usados.get(marco.lado);
    if (anterior) {
      if (horizontal)
        assert.ok(
          anterior.rotulo.x + anterior.rotulo.largura <= r.x + 1e-7,
          'zero sobreposição do mesmo lado na horizontal',
        );
      else assert.ok(anterior.rotulo.y + anterior.rotulo.altura <= r.y + 1e-7, 'zero sobreposição da lista vertical');
    }
    usados.set(marco.lado, marco);
    const indice = marco.indice;
    if (indice > 0) {
      const antes = g.marcos[indice - 1];
      const distancia = horizontal ? marco.x - antes.x : marco.y - antes.y;
      assert.ok(distancia + 1e-7 >= g.espacamentoMinimo, 'espaçamento mínimo factível');
    }
  }
}

test('timeline geometria: datas derivam primeiro ano; override finito inclui zero e negativos', () => {
  assert.equal(valorNumericoEvento(evento('12 de abril de 1961 / 1962')), 1961);
  assert.equal(valorNumericoEvento(evento('séc. XVIII')), null);
  assert.equal(valorNumericoEvento(evento('ano 2000', 0)), 0);
  assert.equal(valorNumericoEvento(evento('séc. XVIII', -10.5)), -10.5);
  assert.equal(valorNumericoEvento(evento('1969', Infinity)), 1969);
});

test('timeline geometria: zero sobreposição nas células, escalas e orientações com rótulos longos/densos', () => {
  const grupos = [
    amostra,
    [evento('2000')],
    [evento('2000'), evento('2001')],
    [evento('2000'), evento('2000'), evento('2000'), evento('2001')],
    [evento('2100'), evento('1900'), evento('2000'), evento('sem ano'), evento('1800')],
    Array.from({ length: 1001 }, (_, i) => evento(String(2000 + (i % 100)))),
  ];
  for (const [largura, altura] of [
    [940, 380],
    [520, 500],
    [940, 170],
    [120, 60],
    [60, 400],
    [1, 1],
    [0, 0],
    [0, 500],
    [500, 0],
  ]) {
    for (const orientacao of ['horizontal', 'vertical'])
      for (const escala of ['uniforme', 'proporcional'])
        for (const eventos of grupos) {
          const g = calcular({ largura, altura, orientacao, escala, eventos });
          assert.equal(g.marcos.length, eventos.length, 'nunca elimina eventos');
          conferirGeometria(g);
        }
  }
});

test('timeline geometria: uniforme equidistante; proporcional relaxa nos dois sentidos sem ordenar', () => {
  const uniforme = calcular();
  const passo = uniforme.marcos[1].x - uniforme.marcos[0].x;
  for (let i = 2; i < uniforme.marcos.length; i++) perto(uniforme.marcos[i].x - uniforme.marcos[i - 1].x, passo);
  const proporcional = calcular({ escala: 'proporcional' });
  assert.equal(proporcional.escalaEfetiva, 'proporcional');
  assert.notDeepEqual(
    proporcional.marcos.map((m) => m.x),
    uniforme.marcos.map((m) => m.x),
  );
  conferirGeometria(proporcional);
  const eventos = [evento('2100'), evento('1800'), evento('2000'), evento('1900')];
  const antes = structuredClone(eventos);
  const desordenados = calcular({ eventos, escala: 'proporcional' });
  assert.deepEqual(eventos, antes, 'geometria não muda ordem nem dados');
  assert.deepEqual(
    desordenados.marcos.map((m) => m.indice),
    [0, 1, 2, 3],
  );
  conferirGeometria(desordenados);
});

test('timeline geometria: fallback explícito e valores finitos extremos não geram NaN', () => {
  const semDatas = calcular({ eventos: [evento('antes'), evento('depois')], escala: 'proporcional' });
  assert.equal(semDatas.semValoresNumericos, true);
  assert.equal(semDatas.escalaEfetiva, 'uniforme');
  const iguais = calcular({ eventos: [evento('2000'), evento('2000')], escala: 'proporcional' });
  assert.equal(iguais.semValoresNumericos, false);
  assert.equal(iguais.escalaEfetiva, 'uniforme');
  for (const eventos of [
    [evento('a', -Number.MAX_VALUE), evento('b', 0), evento('c', Number.MAX_VALUE)],
    [evento('a', 0), evento('sem ano'), evento('c', 100)],
  ]) {
    const g = calcular({ eventos, escala: 'proporcional' });
    assert.equal(g.escalaEfetiva, 'proporcional');
    assert.equal(g.semValoresNumericos, false);
    conferirGeometria(g);
  }
});

test('timeline geometria: densidade cai de título a ano e a marcos sem reduzir fontes', () => {
  const eventos = [evento('2000'), evento('2001'), evento('2002')];
  assert.ok(calcular({ eventos, largura: 1600, altura: 400 }).marcos.some((m) => m.rotulo.densidade === 'titulo'));
  assert.ok(calcular({ eventos, largura: 500, altura: 150 }).marcos.some((m) => m.rotulo.densidade === 'ano'));
  assert.ok(calcular({ eventos, largura: 30, altura: 20 }).marcos.every((m) => m.rotulo.densidade === 'marcos'));
  const vertical = calcular({ eventos, orientacao: 'vertical', largura: 400, altura: 600 });
  assert.ok(vertical.marcos.some((m) => m.rotulo.densidade === 'titulo'));
  assert.equal(vertical.marcos[0].rotulo.densidade, 'titulo', 'a primeira data fica legível quando há espaço');
  assert.equal(vertical.marcos.at(-1).rotulo.densidade, 'titulo', 'a última data fica legível quando há espaço');
});

test('timeline geometria: detalhe cabe pela altura natural medida e desaparece nas faixas finas', () => {
  const grande = calcular({ detalhe: true, alturaDetalhe: 100 });
  assert.equal(grande.painelPermitido, true);
  assert.equal(grande.alturaDetalhe, 100);
  conferirGeometria(grande);
  for (const opcoes of [
    { altura: 100 },
    { largura: 80 },
    { alturaDetalhe: 1000 },
    { detalhe: false },
    { eventos: [] },
  ]) {
    assert.equal(calcular({ detalhe: true, alturaDetalhe: 100, ...opcoes }).painelPermitido, false);
  }
});

test('timeline geometria: vazio, evento único, medidas inválidas e 100 mil eventos', () => {
  assert.deepEqual(calcular({ eventos: [] }).marcos, []);
  for (const orientacao of ['horizontal', 'vertical']) {
    const g = calcular({ eventos: [evento('2000')], orientacao });
    perto(g.marcos[0].x, (g.eixo.x1 + g.eixo.x2) / 2);
    perto(g.marcos[0].y, (g.eixo.y1 + g.eixo.y2) / 2);
  }
  conferirGeometria(calcular({ largura: NaN, altura: -1 }));
  const g = calcular({
    eventos: Array.from({ length: 100000 }, (_, i) => evento('evento', i)),
    escala: 'proporcional',
  });
  assert.equal(g.marcos.length, 100000);
  assert.equal(g.marcos.at(-1).indice, 99999);
  assert.ok(g.marcos.every((m) => Number.isFinite(m.x) && m.rotulo.densidade === 'marcos'));
});

test('timeline geometria: dois eventos no mesmo slide ficam recuados das pontas e exibem título', () => {
  const g = calcular({ eventos: [evento('1961'), evento('1961')], largura: 900, altura: 360, continuidade: true });
  conferirGeometria(g);
  assert.ok(g.marcos[0].x >= 900 * 0.25, `primeiro ponto recuado da ponta esquerda (${g.marcos[0].x})`);
  assert.ok(g.marcos[1].x <= 900 * 0.75, `segundo ponto recuado da ponta direita (${g.marcos[1].x})`);
  assert.equal(g.marcos[0].rotulo.densidade, 'titulo');
  assert.equal(g.marcos[1].rotulo.densidade, 'titulo');
});
