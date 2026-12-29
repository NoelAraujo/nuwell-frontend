// MEMÓRIA: não remover este import. Execute via npm test -- scripts/cena3d-contrato.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { subjects } from '../../src/lib/cenas3d/catalog/index.js';
import { CENAS } from '../../src/lib/cenas3d/indice.ts';
import { montagemDeCena, motorDeCena, motorDeMontagem } from '../../src/lib/cenas3d/montagem.ts';
import { disciplinaDe } from '../../src/lib/cenas3d/prefixos.ts';
import {
  criarDadosCena3d,
  disciplinasDe,
  nomesDasEtapas,
  tirarPadroesCena3d,
  validarDadosCena3d,
} from '../../src/lib/blocos/cena3d/modelo.ts';
import { gerarIndice } from '../build/gerar-indice-cenas3d.mjs';

const cenas = subjects.flatMap((s) => s.scenes.map((cena) => ({ cena, disciplina: s.id })));
/** Ids são sorteados a cada montagem: compara pela posição da peça na cena. */
function semIds({ objetos, marcas, etapas, horizonteFixo }) {
  const ordem = new Map(objetos.map((o, i) => [o.id, i]));
  const arredondar = (_, v) => (typeof v === 'number' ? Math.round(v * 1e2) / 1e2 + 0 : v);
  const porOrdem = (mapa = {}) => Object.entries(mapa).map(([id, v]) => [ordem.get(id), v]);
  return JSON.parse(
    JSON.stringify(
      {
        objetos: objetos.map(({ id: _id, locked: _locked, ...o }) => o),
        marcas: marcas.map(({ id: _id, anchors, ...m }) => ({
          ...m,
          anchors: anchors.map((a) => ({ ...a, object: ordem.get(a.object) })),
        })),
        etapas: etapas.map(({ initial: _initial, values, params, focus, ...e }) => ({
          ...e,
          values: Array.from({ length: 8 }, (_, i) => values[i] ?? 0),
          params: porOrdem(params),
          focus: focus?.map((id) => ordem.get(id)),
        })),
        horizonteFixo,
      },
      arredondar,
    ),
  );
}

test('o índice gerado corresponde ao catálogo', async () => {
  const atual = await readFile(new URL('../../src/lib/cenas3d/indice.ts', import.meta.url), 'utf8');
  assert.ok(atual === (await gerarIndice()), 'rode node scripts/gerar-indice-cenas3d.mjs');
});

test('toda peça e cena é encontrada pela disciplina do prefixo', () => {
  for (const s of subjects)
    for (const { id } of [...s.groups.flatMap((g) => g.parts), ...s.scenes]) assert.equal(disciplinaDe(id), s.id, id);
  for (const { cena, disciplina } of cenas)
    for (const o of motorDeCena(cena).objetos) assert.equal(disciplinaDe(o.fixture), disciplina, cena.id);
});

test('personalizar uma cena pronta preserva o que o motor desenha', () => {
  for (const { cena } of cenas) {
    const montagem = montagemDeCena(cena);
    const dados = { ...criarDadosCena3d(cena.id), montagem: JSON.parse(JSON.stringify(montagem)) };
    assert.equal(validarDadosCena3d(dados), null, cena.id);
    assert.deepEqual(semIds(motorDeMontagem(montagem)), semIds(motorDeCena(cena)), cena.id);
  }
});

/** O que o aluno vê mudar entre duas etapas: valores das peças, o que fica esmaecido, giro ou aproximação. */
function mudaNaTela(a, b, objetos) {
  const esmaecidas = ({ focus }) => objetos.filter((o) => focus?.length && !focus.includes(o.id)).map((o) => o.id);
  const [, giroA, inclinacaoA, zoomA] = a.values;
  const [, giroB, inclinacaoB, zoomB] = b.values;
  return (
    JSON.stringify(a.params ?? {}) !== JSON.stringify(b.params ?? {}) ||
    esmaecidas(a).join() !== esmaecidas(b).join() ||
    Math.abs(giroA - giroB) >= 8 ||
    Math.abs(inclinacaoA - inclinacaoB) >= 8 ||
    Math.max(zoomA / zoomB, zoomB / zoomA) >= 1.3
  );
}

test('todo avanço de etapa muda algo visível na cena', () => {
  const paradas = [];
  for (const { cena } of cenas) {
    const { etapas, objetos } = motorDeCena(cena);
    etapas.slice(1).forEach((etapa, i) => {
      if (!mudaNaTela(etapas[i], etapa, objetos)) paradas.push(`${cena.id}: ${i + 1} e ${i + 2}`);
    });
  }
  assert.deepEqual(paradas, []);
});

test('o contrato recusa referências quebradas e guarda só o que foge do padrão', () => {
  const dados = criarDadosCena3d('opt-cena-malus');
  assert.deepEqual(tirarPadroesCena3d(dados), { cena: 'opt-cena-malus' });
  assert.deepEqual(disciplinasDe(dados), ['optica']);
  assert.equal(nomesDasEtapas(dados).length, CENAS.find((c) => c.id === dados.cena).etapas.length);
  assert.match(validarDadosCena3d({ cena: 'opt-cena-inexistente' }), /desconhecida/);
  assert.match(validarDadosCena3d({ cena: 'opt-cena-malus', etapa: 39 }), /etapas/);
  const vista = { giro: 0, inclinacao: 60, zoom: 100 };
  const montagem = { pecas: [{ id: 'p1', peca: 'opt-laser', x: 0, y: 0 }], marcas: [], etapas: [{ nome: 'A', vista }] };
  assert.equal(validarDadosCena3d({ montagem }), null);
  assert.match(validarDadosCena3d({ montagem: { ...montagem, etapas: [] } }), /pelo menos uma etapa/);
  assert.match(
    validarDadosCena3d({ montagem: { ...montagem, etapas: [{ nome: 'A', vista, foco: ['p9'] }] } }),
    /inexistente/,
  );
  assert.match(validarDadosCena3d({ montagem: { ...montagem, extra: 1 } }), /desconhecido/);
});
