import { T } from './three.js';

/** Luz difusa de laboratório: sombra macia ancorada sob as peças. Vai em `root`, para girar com a cena. */
function luzDeBancada() {
  const luz = new T.DirectionalLight(0xfffdf8, 1.55);
  luz.position.set(-95, -110, 620);
  luz.castShadow = true;
  luz.shadow.mapSize.set(1024, 1024);
  Object.assign(luz.shadow.camera, { left: -480, right: 480, top: 480, bottom: -480, near: 120, far: 1400 });
  luz.shadow.bias = -0.0006;
  luz.shadow.radius = 5.5;
  luz.shadow.blurSamples = 14;
  luz.target.position.set(0, 0, 15);
  return luz;
}

/** Luzes fixas em relação à câmera. */
function luzesDeEstudio() {
  const sol = new T.DirectionalLight(0xfff9ec, 0.75);
  sol.position.set(-3, 5, 4);
  const contorno = new T.DirectionalLight(0xd4e6ff, 0.85);
  contorno.position.set(2, 1, -3);
  return [sol, contorno, new T.HemisphereLight(0xffffff, 0xb4bdd6, 1.25)];
}

/**
 * Ambiente procedural para reflexos em metais, vidros e espelhos.
 * Devolve o render target (descarte com dispose()) ou null se o contexto não suportar PMREM.
 */
function ambienteDeEstudio(renderer) {
  const cena = new T.Scene();
  cena.background = new T.Color(0xe9eef6);
  const painel = (w, h, color, pos, rot) => {
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color, side: T.DoubleSide }));
    m.position.set(...pos);
    m.rotation.set(...rot);
    cena.add(m);
  };
  painel(18, 12, 0xffffff, [0, 8, 6], [Math.PI / 3, 0, 0]);
  painel(14, 10, 0xdbeafe, [-10, 4, 2], [0, Math.PI / 2, 0]);
  painel(14, 10, 0xfff7ed, [10, 3, -2], [0, -Math.PI / 2, 0]);
  painel(24, 24, 0x94a3b8, [0, -9, 0], [-Math.PI / 2, 0, 0]);
  try {
    const pmrem = new T.PMREMGenerator(renderer);
    const alvo = pmrem.fromScene(cena, 0.04);
    pmrem.dispose();
    return alvo;
  } catch {
    return null;
  } finally {
    for (const { geometry, material } of cena.children) {
      geometry.dispose();
      material.dispose();
    }
  }
}

export { ambienteDeEstudio, luzDeBancada, luzesDeEstudio };
