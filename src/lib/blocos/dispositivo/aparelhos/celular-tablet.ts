import * as THREE from 'three';
import type { EspecLaje } from '../geometria.ts';
import { placa, planoArredondado } from './formas.ts';
import { criarTela } from './tela.ts';
import type { ContextoAparelho, LadoTela, TelaAparelho } from './tipos.ts';

/** Celular e tablet: corpo fino, vidro, tela, reflexo, ilha/câmera frontal, botões e (celular) módulo de câmeras. */
export function construirLaje(
  spec: EspecLaje,
  lado: LadoTela,
  ctx: ContextoAparelho,
  girar: boolean,
): { grupo: THREE.Group; tela: TelaAparelho } {
  const { mats, recursos } = ctx;
  const g = new THREE.Group();
  const z = spec.D / 2;
  const malha = (geo: THREE.BufferGeometry, mat: THREE.Material) => new THREE.Mesh(recursos.adotar(geo), mat);

  g.add(malha(placa(spec.W, spec.H, spec.D, spec.R, spec.bev), mats.corpo));

  const bezel = malha(
    planoArredondado(spec.W - spec.bev * 2 - 0.006, spec.H - spec.bev * 2 - 0.006, spec.R - spec.bev),
    mats.vidro,
  );
  bezel.position.z = z + 0.0009;
  g.add(bezel);

  const sw = spec.W - 2 * spec.m;
  const sh = spec.H - 2 * spec.m;
  const sr = Math.max(0.02, spec.R - spec.m * 0.85);
  const tela = criarTela(lado, sw, sh, sr, z + 0.0016, girar, ctx.texturas[lado], recursos);
  g.add(tela.malha);

  const reflexo = malha(planoArredondado(sw, sh, sr), mats.reflexo);
  reflexo.position.z = z + 0.0024;
  reflexo.visible = ctx.reflexo > 0;
  g.add(reflexo);

  if (spec.ilha) {
    const ilha = malha(planoArredondado(0.2, 0.056, 0.028), mats.escuro);
    ilha.position.set(0, sh / 2 - 0.062, z + 0.0034);
    g.add(ilha);
  } else {
    const camera = malha(new THREE.CircleGeometry(0.011, 20), mats.escuro);
    camera.position.set(0, spec.H / 2 - spec.m / 2, z + 0.0034);
    g.add(camera);
  }

  const botao = (x: number, y: number, altura: number) => {
    const b = malha(placa(0.016, altura, 0.03, 0.007, 0.004), mats.corpo);
    b.rotation.y = Math.PI / 2;
    b.position.set(x, y, 0);
    g.add(b);
  };
  botao(-spec.W / 2 - 0.002, spec.H * 0.18, 0.12);
  botao(-spec.W / 2 - 0.002, spec.H * 0.05, 0.12);
  botao(spec.W / 2 + 0.002, spec.H * 0.12, 0.18);

  if (spec.camera) {
    const cx = spec.W / 2 - 0.26;
    const cy = spec.H / 2 - 0.26;
    const modulo = malha(
      placa(0.36, 0.36, 0.018, 0.08, 0.006),
      recursos.adotar(
        new THREE.MeshPhysicalMaterial({ color: 0x1c1d20, roughness: 0.15, metalness: 0.2, clearcoat: 1 }),
      ),
    );
    modulo.rotation.y = Math.PI;
    modulo.position.set(cx, cy, -z - 0.006);
    g.add(modulo);
    const matLente = recursos.adotar(
      new THREE.MeshStandardMaterial({ color: 0x0b0b0d, roughness: 0.2, metalness: 0.7 }),
    );
    const matVidroLente = recursos.adotar(
      new THREE.MeshPhysicalMaterial({ color: 0x1a2740, roughness: 0.05, metalness: 0.6, clearcoat: 1 }),
    );
    for (const [dx, dy] of [
      [-0.07, 0.07],
      [-0.07, -0.07],
      [0.07, 0],
    ] as const) {
      const lente = malha(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 28), matLente);
      lente.rotation.x = Math.PI / 2;
      lente.position.set(cx + dx * 1.2, cy + dy * 1.2, -z - 0.018);
      g.add(lente);
      const vidro = malha(new THREE.CircleGeometry(0.034, 20), matVidroLente);
      vidro.rotation.y = Math.PI;
      vidro.position.set(lente.position.x, lente.position.y, -z - 0.0295);
      g.add(vidro);
    }
  }
  return { grupo: g, tela };
}
