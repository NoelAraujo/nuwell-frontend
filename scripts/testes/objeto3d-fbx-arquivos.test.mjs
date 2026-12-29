// AVISO DE MEMÓRIA: rode via `npm test -- scripts/objeto3d-fbx-arquivos.test.mjs` (limitador cgroup de 4 GiB).
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { strToU8, zipSync } from 'fflate';

const { classificarTextura, conjuntoDoMaterial, expandirSelecao, separarSelecao } =
  await import('../../src/lib/blocos/objeto3d/arquivosFbx.ts');

const arquivo = (nome) => ({ nome, bytes: new Uint8Array([1]) });

test('classifica as texturas pelo sufixo do nome', () => {
  const casos = {
    'RobotHand_Albedo.png': 'base',
    'x_BaseColor.jpg': 'base',
    'RobotHand_Normal.png': 'normal',
    'RobotHand_MetallicSmoothness.png': 'metalSuavidade',
    'x_Metallic.png': 'metal',
    'x_Roughness.tga': 'rugosidade',
    'x_AO.png': 'oclusao',
    'x_Emissive.png': 'emissao',
  };
  for (const [nome, papel] of Object.entries(casos))
    assert.equal(classificarTextura(arquivo(nome))?.papel, papel, nome);
  assert.equal(classificarTextura(arquivo('pasta/RobotHand_Albedo.png')).conjunto, 'robothand');
  assert.equal(classificarTextura(arquivo('foto.png')), null);
});

test('abre o zip, ignora lixo do macOS e aponta formatos sem suporte', () => {
  const zip = zipSync({
    'texturas/a_Albedo.png': strToU8('a'),
    'texturas/a_Normal.tif': strToU8('b'),
    '__MACOSX/texturas/a_Albedo.png': strToU8('c'),
    'leia.txt': strToU8('d'),
  });
  const { modelos, imagens, semSuporte } = separarSelecao(
    expandirSelecao([arquivo('m.fbx'), { nome: 't.zip', bytes: zip }]),
  );
  assert.equal(modelos.length, 1);
  assert.deepEqual(
    imagens.map((i) => i.nome),
    ['texturas/a_Albedo.png'],
  );
  assert.deepEqual(semSuporte, ['a_normal.tif']);
});

test('com vários conjuntos, cada material pega o seu pelo nome', () => {
  const texturas = ['Mao_Albedo.png', 'Corpo_Albedo.png'].map((n) => classificarTextura(arquivo(n)));
  assert.deepEqual(
    conjuntoDoMaterial(texturas, 'M_Corpo').map((t) => t.conjunto),
    ['corpo'],
  );
  assert.deepEqual(conjuntoDoMaterial(texturas, 'Material'), []);
  assert.equal(conjuntoDoMaterial([texturas[0]], 'qualquer').length, 1);
});
