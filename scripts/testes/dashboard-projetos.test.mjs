/**
 * Testes unitários puros do Dashboard de Projetos (filtros, ordenação, herança de pasta e datas).
 *
 * ATENÇÃO À MEMÓRIA: rode via `npm test -- scripts/dashboard-projetos.test.mjs`.
 */
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { filtrarApresentacoes, formatarDataModificacao, pastaDoProjeto } from '../../src/lib/workspace/filtros.ts';

const PASTAS = [
  { id: 'padrao', nome: 'Pasta padrão', caminho: '/tmp/projetos', padrao: true },
  { id: 'aulas', nome: 'Aulas 2026', caminho: '/tmp/aulas-2026', padrao: false },
];

const PROJETOS = [
  { id: 'p-fisica', nome: 'Física Geral I', pastaId: 'padrao', caminho: '/tmp/projetos' },
  { id: 'p-calculo', nome: 'Cálculo Numérico', pastaId: 'aulas', caminho: '/tmp/aulas-2026' },
];

const APRESENTACOES = [
  {
    id: 'a1',
    titulo: 'Cinemática Vetorial',
    projetoId: 'p-fisica',
    pastaId: 'padrao',
    caminho: '/tmp/projetos/a1',
    slides: 16,
    modificadoEm: '2026-11-22T22:40:00.000Z',
    revisao: 'r1',
  },
  {
    id: 'a2',
    titulo: 'Óptica Geométrica',
    projetoId: 'p-fisica',
    pastaId: 'padrao',
    caminho: '/tmp/projetos/a2',
    slides: 8,
    modificadoEm: '2026-11-21T10:00:00.000Z',
    revisao: 'r2',
  },
  {
    id: 'a3',
    titulo: 'Séries de Taylor',
    projetoId: 'p-calculo',
    pastaId: 'aulas',
    caminho: '/tmp/aulas-2026/a3',
    slides: 24,
    modificadoEm: '2026-11-20T09:00:00.000Z',
    revisao: 'r3',
  },
];

test('filtrarApresentacoes filtra por projeto e ordena por recentes, nome e slides', () => {
  const porProjeto = filtrarApresentacoes(APRESENTACOES, PROJETOS, {
    visao: 'project:p-fisica',
    busca: '',
    modoBusca: 'fuzzy',
    pastaId: 'all',
    ordenacao: 'recent',
  });
  assert.deepEqual(
    porProjeto.map((x) => x.id),
    ['a1', 'a2'],
  );

  const porSlides = filtrarApresentacoes(APRESENTACOES, PROJETOS, {
    visao: 'all',
    busca: '',
    modoBusca: 'fuzzy',
    pastaId: 'all',
    ordenacao: 'slides',
  });
  assert.deepEqual(
    porSlides.map((x) => x.id),
    ['a3', 'a1', 'a2'],
  );

  const porNome = filtrarApresentacoes(APRESENTACOES, PROJETOS, {
    visao: 'all',
    busca: '',
    modoBusca: 'fuzzy',
    pastaId: 'all',
    ordenacao: 'name',
  });
  assert.deepEqual(
    porNome.map((x) => x.id),
    ['a1', 'a2', 'a3'],
  );
});

test('filtrarApresentacoes busca aproximada ignora acentos e encontra por nome do projeto', () => {
  const porTitulo = filtrarApresentacoes(APRESENTACOES, PROJETOS, {
    visao: 'all',
    busca: 'optica',
    modoBusca: 'fuzzy',
    pastaId: 'all',
    ordenacao: 'recent',
  });
  assert.deepEqual(
    porTitulo.map((x) => x.id),
    ['a2'],
  );

  const porProjeto = filtrarApresentacoes(APRESENTACOES, PROJETOS, {
    visao: 'all',
    busca: 'calculo',
    modoBusca: 'fuzzy',
    pastaId: 'all',
    ordenacao: 'recent',
  });
  assert.deepEqual(
    porProjeto.map((x) => x.id),
    ['a3'],
  );

  const exata = filtrarApresentacoes(APRESENTACOES, PROJETOS, {
    visao: 'all',
    busca: 'optica',
    modoBusca: 'exact',
    pastaId: 'all',
    ordenacao: 'recent',
  });
  assert.deepEqual(exata, []);
});

test('pastaDoProjeto resolve a pasta herdada pelo projeto com fallback para a padrão', () => {
  assert.equal(pastaDoProjeto('p-calculo', PROJETOS, PASTAS, 'padrao')?.id, 'aulas');
  assert.equal(pastaDoProjeto('inexistente', PROJETOS, PASTAS, 'padrao')?.id, 'padrao');
});

test('formatarDataModificacao formata hoje, ontem e datas anteriores', () => {
  const agora = new Date(2026, 10, 22, 18, 0, 0);
  const hoje = new Date(2026, 10, 22, 14, 30, 0).toISOString();
  const ontem = new Date(2026, 10, 21, 9, 15, 0).toISOString();
  assert.ok(formatarDataModificacao(hoje, 'pt-BR', agora).startsWith('Hoje, '));
  assert.ok(formatarDataModificacao(ontem, 'pt-BR', agora).startsWith('Ontem, '));
  assert.equal(formatarDataModificacao('invalida', 'pt-BR', agora), '—');
});
