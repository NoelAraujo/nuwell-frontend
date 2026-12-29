// MEMÓRIA: não remover este import. Execute via npm test -- scripts/objeto3d-animacao.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { validarGlb } from '../../src/lib/blocos/objeto3d/validarGlb.ts';
import { decodificarGlb } from '../../src/lib/blocos/objeto3d/carregador.ts';
import { glbAnimadoFixture } from '../fixtures/objeto3d.mjs';

const abrir = (bytes) => new Blob([bytes]);

test('GLB animado: clipe sem canal não entra na lista e o clipe real move o modelo', async () => {
  const blob = abrir(glbAnimadoFixture());
  const stats = await validarGlb(blob);
  assert.deepEqual(stats.clipes, ['Girar'], 'o clipe vazio ("Take 001") não pode aparecer na lista');

  const gltf = await decodificarGlb(blob, stats, new AbortController().signal);
  assert.deepEqual(
    gltf.animations.map((clipe) => clipe.name),
    ['Girar'],
    'o player também precisa receber só o clipe com trilhas',
  );

  const malha = gltf.scene.children[0];
  const mixer = new THREE.AnimationMixer(gltf.scene);
  const acao = mixer.clipAction(gltf.animations[0]);
  acao.setLoop(THREE.LoopRepeat, Infinity).play();

  mixer.update(0);
  const repouso = malha.quaternion.clone();
  mixer.update(0.5);
  const meio = malha.quaternion.clone();
  assert.notEqual(repouso.y.toFixed(4), meio.y.toFixed(4), 'o modelo não girou: a animação não foi aplicada');
  assert.equal(repouso.y.toFixed(4), '0.0000');

  // Em laço, o clipe de 1 s volta ao repouso no fim.
  mixer.update(0.5);
  assert.equal(malha.quaternion.y.toFixed(4), '0.0000', 'o laço não voltou ao início do clipe');
});

test('GLB animado: clipe sem nome recebe a mesma numeração no validador e no player', async () => {
  // O clipe vazio vem primeiro; depois do filtro ele não conta, então o clipe real é o "Clipe 1" nos dois caminhos.
  const blob = abrir(glbAnimadoFixture({ nomeClipe: '', vazioPrimeiro: true }));
  const stats = await validarGlb(blob);
  assert.deepEqual(stats.clipes, ['Clipe 1']);

  const gltf = await decodificarGlb(blob, stats, new AbortController().signal);
  assert.deepEqual(
    gltf.animations.map((clipe) => clipe.name),
    ['Clipe 1'],
    'a numeração da lista precisa bater com a do player',
  );
});
