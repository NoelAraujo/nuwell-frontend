import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import type { Camera as CameraModelo, Elemento, Figura, Vetor3 } from './modelo.ts';
import type { IdentidadeFigura } from './identidade.ts';
import { corDoPapelFigura } from './identidade.ts';
import { apararPonta, limitesDaFigura, mover, setasDoElemento, tamanhoDaPonta } from './compilador.ts';

export type RotuloCena = { id: string; tex: string; pos: Vetor3; escala: number; cor: string };
export type OpcoesCenaFigura = {
  largura: number;
  altura: number;
  camera?: THREE.Camera;
  margem?: number;
  pixelsPorCm?: number;
  centro?: Vetor3;
  fundo?: string;
};
export type ResultadoCenaFigura = {
  cena: THREE.Scene;
  camera: THREE.Camera;
  rotulos: RotuloCena[];
  projetar(pos: Vetor3): { x: number; y: number; visivel: boolean };
  descartar(): void;
};

const vector = (p: Vetor3) => new THREE.Vector3(...p);

/** Monta somente a cena Three; renderizador, DOM e ciclo de vida ficam no consumidor. */
export function criarCenaFigura(
  figura: Figura,
  identidade: IdentidadeFigura,
  opcoes: OpcoesCenaFigura,
): ResultadoCenaFigura {
  const largura = Math.max(1, opcoes.largura),
    altura = Math.max(1, opcoes.altura);
  const cena = new THREE.Scene();
  // Materiais Phong das esferas precisam de luz; sem ela viravam sólidos pretos.
  cena.add(new THREE.AmbientLight(0xffffff, 0.7));
  const luz = new THREE.DirectionalLight(0xffffff, 1.4);
  luz.position.set(3, 5, 8);
  cena.add(luz);
  if (opcoes.fundo) cena.background = new THREE.Color(opcoes.fundo);
  const tresD = figura.dimensao === 3;
  const limites = limitesDaFigura(figura);
  const centro = vector(opcoes.centro ?? (limites.centro as Vetor3));
  const margem = Math.max(1, opcoes.margem ?? 1.14);
  let camera: THREE.Camera;
  if (opcoes.camera) {
    camera = opcoes.camera;
    if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera)
      (camera as THREE.PerspectiveCamera).aspect = largura / altura;
    else if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
      const ortho = camera as THREE.OrthographicCamera;
      const halfH = Math.max(Math.abs(ortho.top - ortho.bottom) / 2, 0.001);
      const halfW = (halfH * largura) / altura;
      ortho.left = -halfW;
      ortho.right = halfW;
      ortho.top = halfH;
      ortho.bottom = -halfH;
    }
  } else if (!tresD) {
    const escala =
      opcoes.pixelsPorCm && opcoes.pixelsPorCm > 0
        ? 1 / opcoes.pixelsPorCm
        : Math.max(
            (Math.max(limites.max[0] - limites.min[0], 0.5) * margem) / largura,
            (Math.max(limites.max[1] - limites.min[1], 0.5) * margem) / altura,
          );
    camera = new THREE.OrthographicCamera(
      (-largura * escala) / 2,
      (largura * escala) / 2,
      (altura * escala) / 2,
      (-altura * escala) / 2,
      -10000,
      10000,
    );
    camera.position.copy(centro).add(new THREE.Vector3(0, 0, 50));
    camera.up.set(...figura.camera.cima);
    camera.lookAt(centro);
  } else {
    const persisted = figura.camera as CameraModelo;
    const position = vector(persisted.posicao),
      target = vector(persisted.alvo),
      up = vector(persisted.cima);
    const fov = 30;
    const perspective = new THREE.PerspectiveCamera(
      fov,
      largura / altura,
      Math.max(limites.diagonal / 10000, 0.0001),
      limites.diagonal * 1000,
    );
    perspective.position.copy(position);
    perspective.up.copy(up);
    perspective.lookAt(target);
    camera = perspective;
  }
  if (opcoes.camera) {
    if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera)
      (camera as THREE.PerspectiveCamera).updateProjectionMatrix();
    else if ((camera as THREE.OrthographicCamera).isOrthographicCamera)
      (camera as THREE.OrthographicCamera).updateProjectionMatrix();
  }
  const rotulos: RotuloCena[] = [];
  const materiais = new Set<THREE.Material>();
  const geometrias = new Set<THREE.BufferGeometry>();
  const registrar = <T extends THREE.Object3D>(obj: T, el: Elemento, ordem: number, categoria: string): T => {
    obj.userData.id = el.id;
    obj.userData.categoria = categoria;
    obj.renderOrder = ordem;
    cena.add(obj);
    return obj;
  };
  const material = <T extends THREE.Material>(m: T): T => {
    // Em 2D todos pertencem à mesma fila: o Three desenha opacos antes dos
    // transparentes, mesmo quando renderOrder indica a ordem inversa da fonte.
    if (!tresD) {
      m.transparent = true;
      m.depthTest = false;
      m.depthWrite = false;
    }
    materiais.add(m);
    return m;
  };
  const geometria = <T extends THREE.BufferGeometry>(g: T): T => {
    geometrias.add(g);
    return g;
  };
  const linha = (
    pontos: Vetor3[],
    cor: string,
    peso: number,
    tracejado: [number, number] | null,
    opacidade: number,
    profundidade: boolean,
  ) => {
    const g = geometria(new LineGeometry());
    g.setPositions(pontos.flat());
    const m = material(
      new LineMaterial({
        color: cor,
        linewidth: peso,
        dashed: Boolean(tracejado),
        dashSize: tracejado?.[0] ?? 1,
        gapSize: tracejado?.[1] ?? 1,
        transparent: true,
        opacity: opacidade,
        depthTest: profundidade,
        depthWrite: profundidade && opacidade >= 1,
      }),
    );
    m.resolution.set(largura, altura);
    const obj = new Line2(g, m);
    obj.computeLineDistances();
    return obj;
  };
  const triangulos = (pontos: Vetor3[]): THREE.BufferGeometry => {
    if (!tresD)
      return geometria(new THREE.ShapeGeometry(new THREE.Shape(pontos.map((p) => new THREE.Vector2(p[0], p[1])))));
    const centroTri: Vetor3 = [0, 1, 2].map((i) => pontos.reduce((sum, p) => sum + p[i], 0) / pontos.length) as Vetor3;
    const coords: number[] = [];
    for (let i = 0; i < pontos.length; i++) coords.push(...centroTri, ...pontos[i], ...pontos[(i + 1) % pontos.length]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(coords, 3));
    return geometria(g);
  };
  const pesos = identidade.pesosTraco;
  const pixelsPorUnidade = tresD
    ? Math.min(largura, altura) / Math.max(limites.diagonal * 0.95, 1e-5)
    : (largura * (camera as THREE.OrthographicCamera).zoom) /
      ((camera as THREE.OrthographicCamera).right - (camera as THREE.OrthographicCamera).left);
  figura.elementos.forEach((el, indice) => {
    if (el.oculto) return;
    const ordem = indice * 4;
    const d = el.desloc ?? [0, 0, 0];
    const cor = corDoPapelFigura(el.papel, identidade, el.cor);
    if (el.tipo === 'texto') {
      rotulos.push({ id: el.id, tex: el.tex, pos: mover(el.pos, d), escala: el.escala, cor });
      return;
    }
    if (el.tipo === 'esfera') {
      const opaca = el.opacidade >= 0.999;
      const mesh = new THREE.Mesh(
        geometria(new THREE.SphereGeometry(el.raio, 48, 32)),
        material(
          new THREE.MeshPhongMaterial({
            color: cor,
            shininess: 28,
            transparent: !opaca,
            opacity: el.opacidade,
            depthWrite: opaca,
            polygonOffset: true,
            polygonOffsetFactor: 2,
            polygonOffsetUnits: 2,
          }),
        ),
      );
      mesh.position.set(...mover(el.centro, d));
      registrar(mesh, el, ordem, 'solido');
      return;
    }
    if (el.tipo === 'ponto') {
      const r = (tresD ? 2.2 + el.tamanho : 3 + el.tamanho * 1.5) / pixelsPorUnidade;
      const mesh = new THREE.Mesh(
        geometria(new THREE.SphereGeometry(r, 20, 14)),
        material(new THREE.MeshBasicMaterial({ color: cor, depthTest: tresD })),
      );
      mesh.position.set(...mover(el.pos, d));
      registrar(mesh, el, ordem + 2, 'marca');
      return;
    }
    const alfa = el.opacidade;
    const corFill = el.preenchimento
      ? corDoPapelFigura(el.preenchimento.papel, identidade, el.preenchimento.cor)
      : null;
    if (corFill)
      for (const t of el.trechos)
        if (t.pontos.length >= 3) {
          const mesh = new THREE.Mesh(
            triangulos(t.pontos.map((p) => mover(p, d))),
            material(
              new THREE.MeshBasicMaterial({
                color: corFill,
                transparent: true,
                opacity: 0.18 * alfa,
                side: THREE.DoubleSide,
                depthTest: tresD,
                depthWrite: false,
              }),
            ),
          );
          registrar(mesh, el, ordem, 'area');
        }
    if (!el.traco) return;
    const peso = pesos[el.peso];
    const head = tamanhoDaPonta(el, limites.diagonal, pixelsPorUnidade);
    const abertos = el.trechos.filter((t) => !t.fechado);
    const dash: [number, number] | null =
      el.tracejado === 'solido'
        ? null
        : el.tracejado === 'pontilhado'
          ? [(peso * 1.2) / pixelsPorUnidade, (peso * 2.6) / pixelsPorUnidade]
          : [(peso * 4.2) / pixelsPorUnidade, (peso * 3) / pixelsPorUnidade];
    for (const t of el.trechos) {
      let pontos = t.pontos.map((p) => mover(p, d));
      if (t.fechado) pontos = [...pontos, pontos[0]];
      else {
        if (el.setaFim && t === abertos.at(-1)) pontos = apararPonta(pontos, false, head * 0.7);
        if (el.setaInicio && t === abertos[0]) pontos = apararPonta(pontos, true, head * 0.7);
      }
      registrar(linha(pontos, cor, peso, dash, alfa, tresD), el, ordem + 2, 'linha');
    }
    for (const seta of setasDoElemento(el)) {
      const coneGeo = geometria(new THREE.ConeGeometry(head * 0.36, head, 20));
      coneGeo.translate(0, -head / 2, 0);
      const cone = new THREE.Mesh(
        coneGeo,
        material(new THREE.MeshBasicMaterial({ color: cor, transparent: alfa < 1, opacity: alfa, depthTest: tresD })),
      );
      cone.position.set(...seta.ponta);
      cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vector(seta.direcao));
      registrar(cone, el, ordem + 3, 'marca');
    }
  });
  camera.updateMatrixWorld(true);
  const projetar = (pos: Vetor3) => {
    const p = vector(pos).project(camera);
    const visivel = p.z >= -1 && p.z <= 1 && p.x >= -1 && p.x <= 1 && p.y >= -1 && p.y <= 1;
    return { x: (p.x * 0.5 + 0.5) * largura, y: (-p.y * 0.5 + 0.5) * altura, visivel };
  };
  return {
    cena,
    camera,
    rotulos,
    projetar,
    descartar() {
      for (const m of materiais) m.dispose();
      for (const g of geometrias) g.dispose();
      materiais.clear();
      geometrias.clear();
      cena.clear();
    },
  };
}
