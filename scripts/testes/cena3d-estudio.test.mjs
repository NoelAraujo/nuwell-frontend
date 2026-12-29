// MEMÓRIA: não remover este import. Execute via npm test -- scripts/cena3d-estudio.test.mjs.
// systemd-run limita Node + Vite; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'vite';

test('toda cena pronta vai ao editor de formas 3D e volta como a mesma montagem', async (t) => {
  // Sem a configuração do projeto: os plugins dela deixam o processo aberto e aqui só se carregam módulos.
  const vite = await createServer({
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  t.after(() => vite.close());
  const carregar = (m) => vite.ssrLoadModule(`/src/lib/${m}`);
  const { carregarDisciplinas } = await carregar('cenas3d/carregar.js');
  const { DISCIPLINAS } = await carregar('cenas3d/tipos.ts');
  const { motorDeCena, motorDeMontagem, montagemDeCena } = await carregar('cenas3d/montagem.ts');
  const { cenaDoEstudio, doEstudio } = await carregar('blocos/cena3d/estudio.ts');
  const { validarDadosCena3d } = await carregar('blocos/cena3d/modelo.ts');
  const disciplinas = await carregarDisciplinas(DISCIPLINAS.filter((d) => d !== 'formas'));
  disciplinas.push(...(await carregarDisciplinas(['formas'])));

  const ida = (cena) => doEstudio(cenaDoEstudio(cena, { titulo: 'T', etapa: 0, transicao: 1050 }));
  for (const pronta of disciplinas.flatMap((d) => d.scenes)) {
    const esperada = montagemDeCena(pronta);
    const { montagem, foraDoSlide } = ida(motorDeCena(pronta));
    assert.deepEqual(foraDoSlide, [], pronta.id);
    assert.equal(montagem.pecas.length, esperada.pecas.length, pronta.id);
    assert.equal(montagem.marcas.length, esperada.marcas.length, pronta.id);
    assert.equal(montagem.etapas.length, esperada.etapas.length, pronta.id);
    // Reabrir o que foi gravado não muda nada: ids, ocultas, travadas e parâmetros sobrevivem.
    assert.deepEqual(ida(motorDeMontagem(montagem)).montagem, ida(motorDeMontagem(montagem)).montagem, pronta.id);
    assert.deepEqual(
      ida(motorDeMontagem(montagem)).montagem.pecas,
      montagem.pecas,
      `${pronta.id}: peças mudam ao reabrir`,
    );
  }

  await t.test('ocultas, destravadas e ids curtos são mantidos; o que o slide não mostra é listado', () => {
    const montagem = {
      pecas: [
        { id: 'mesa', peca: 'opt-mesa', x: 0, y: 0, travada: false },
        { id: 'cubo', peca: 'for-cubo', x: 10, y: 20, oculta: true },
      ],
      marcas: [],
      etapas: [{ nome: 'A', vista: { giro: -28, inclinacao: 64, zoom: 100, panX: 0.1 } }],
    };
    const estudio = cenaDoEstudio(motorDeMontagem(montagem), { titulo: 'T', etapa: 0, transicao: 400 });
    const volta = doEstudio(estudio);
    assert.deepEqual(volta.montagem, montagem);
    assert.equal(volta.transicao, 400);
    assert.equal(validarDadosCena3d({ cena: '', etapa: 0, montagem: volta.montagem }), null);
    estudio.layers[0].objects.push({ id: 'x'.repeat(36), kind: 0, name: 'Cubo', x: 0, y: 0 });
    estudio.layers[0].plot = { code: '' };
    const fora = doEstudio(estudio);
    assert.equal(fora.montagem.pecas.length, 2);
    assert.deepEqual(fora.foraDoSlide.sort(), ['gráficos 3D por código', 'sólidos básicos e modelos importados']);
  });
});
