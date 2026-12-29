// MEMÓRIA: não remover este import. Execute via npm test -- scripts/timeline-tabela.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseEventosTabela } from '../../src/lib/blocos/timeline/tabela.ts';

test('timeline tabela: converte Markdown com cabeçalho e separador', () => {
  const md = `
| Data | Título | Texto | Valor |
| :--- | --- | --- | ---: |
| 1957 | Sputnik 1 | Primeiro satélite | 1957 |
| 1969 | Apollo 11 | Pouso na Lua | |
`;
  const res = parseEventosTabela(md);
  assert.equal(res.ok, true);
  assert.equal(res.formato, 'markdown');
  assert.deepEqual(res.eventos, [
    { quando: '1957', titulo: 'Sputnik 1', texto: 'Primeiro satélite', valor: 1957 },
    { quando: '1969', titulo: 'Apollo 11', texto: 'Pouso na Lua' },
  ]);
});

test('timeline tabela: converte CSV com vírgula, ponto e vírgula e aspas', () => {
  const csv = `Data,Título,Texto
1957,"Sputnik, 1","Primeiro ""satélite"" em órbita"
1961,Vostok 1,Primeiro voo humano`;
  const res = parseEventosTabela(csv);
  assert.equal(res.ok, true);
  assert.equal(res.formato, 'csv');
  assert.deepEqual(res.eventos, [
    { quando: '1957', titulo: 'Sputnik, 1', texto: 'Primeiro "satélite" em órbita' },
    { quando: '1961', titulo: 'Vostok 1', texto: 'Primeiro voo humano' },
  ]);

  const csvPonto = `Data;Título;Texto\n2020;Evento A;Descrição A`;
  const resPonto = parseEventosTabela(csvPonto);
  assert.equal(resPonto.ok, true);
  assert.equal(resPonto.formato, 'csv');
  assert.deepEqual(resPonto.eventos, [{ quando: '2020', titulo: 'Evento A', texto: 'Descrição A' }]);
});

test('timeline tabela: converte TSV e linhas separadas por | e rejeita entradas inválidas', () => {
  const tsv = `1990\tHubble\tTelescópio espacial`;
  const resTsv = parseEventosTabela(tsv);
  assert.equal(resTsv.ok, true);
  assert.equal(resTsv.formato, 'tsv');
  assert.deepEqual(resTsv.eventos, [{ quando: '1990', titulo: 'Hubble', texto: 'Telescópio espacial' }]);

  const linhas = `2024 | Artemis | Retorno à Lua`;
  const resLinhas = parseEventosTabela(linhas);
  assert.equal(resLinhas.ok, true);
  assert.equal(resLinhas.formato, 'linhas');

  const invalido = parseEventosTabela(`1990,`);
  assert.equal(invalido.ok, false);
  assert.match(invalido.erro, /Linha 1/);
});
