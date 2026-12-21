import { $, stage } from '../core/dom.js';
import { select } from '../core/selection.js';
import { editor, isLocked } from '../core/state.js';
import { setDrawingMode } from '../layers/actions.js';
import { fillOf, hasThickness, heightOf, widthOf } from '../layers/appearance.js';
import { sides, svg } from '../layers/list.js';
import { itemOf } from '../catalog/index.js';
import { mountItem } from '../catalog/mount.js';
import { mountMotion } from '../motion/renderer.js';
import { makeAnnotations } from '../objects/annotations.js';
import { attachToSurface, marking, placeAnchor } from '../objects/bench.js';
import { buildFixture } from '../objects/fixtures.js';
import { registerParts, syncParts } from '../objects/parts.js';
import { dragSolid, feedback } from '../objects/transfer.js';
import { mountPlot } from '../plots/renderer.js';
import { softRenderer } from './blur.js';
import { outlineRenderer } from './outline.js';
import { findTarget } from './targets.js';
import { makeOptics } from '../optics/system.js';
import { T, lib3, vec } from './three.js';

function makeEngine() {
  const canvas = $('viewport');
  const context = canvas.getContext('webgl2', { antialias: true, alpha: true });
  if (!context) {
    canvas.insertAdjacentHTML(
      'afterend',
      '<p role="alert">A cena 3D precisa de WebGL 2. Ative a aceleração gráfica no navegador e recarregue.</p>',
    );
    throw Error('WebGL 2 indisponível');
  }
  const renderer = new T.WebGLRenderer({ canvas, context, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.VSMShadowMap;
  const camera = new T.PerspectiveCamera(30, 1, 1, 8000),
    scene = new T.Scene(),
    root = new T.Group();
  camera.position.z = 2200;
  const sun = new T.DirectionalLight(0xfff9ec, 0.75);
  sun.position.set(-3, 5, 4);
  const rim = new T.DirectionalLight(0xd4e6ff, 0.85);
  rim.position.set(2, 1, -3);
  // Luz principal difusa quase vertical no teto do laboratório (re-adicionada a `root` após cada buildScene):
  // VSMShadowMap gera penumbra macia e natural ancorada sob as peças, como sob luminárias difusas de teto.
  const labLight = new T.DirectionalLight(0xfffdf8, 1.55);
  labLight.position.set(-95, -110, 620);
  labLight.castShadow = true;
  labLight.shadow.mapSize.set(1024, 1024);
  labLight.shadow.camera.left = -480;
  labLight.shadow.camera.right = 480;
  labLight.shadow.camera.top = 480;
  labLight.shadow.camera.bottom = -480;
  labLight.shadow.camera.near = 120;
  labLight.shadow.camera.far = 1400;
  labLight.shadow.bias = -0.0006;
  labLight.shadow.radius = 5.5;
  labLight.shadow.blurSamples = 14;
  labLight.target.position.set(0, 0, 15);
  root.add(labLight, labLight.target);
  scene.add(root, sun, rim, new T.HemisphereLight(0xffffff, 0xb4bdd6, 1.25));
  // Ambiente procedural de estúdio para reflexos realistas em metais escovados, vidros ópticos e espelhos.
  try {
    const pmrem = new T.PMREMGenerator(renderer);
    const envScene = new T.Scene();
    envScene.background = new T.Color(0xe9eef6);
    const softbox = (w, h, color, pos, rot) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color, side: T.DoubleSide }));
      m.position.set(...pos);
      if (rot) m.rotation.set(...rot);
      envScene.add(m);
    };
    softbox(18, 12, 0xffffff, [0, 8, 6], [Math.PI / 3, 0, 0]);
    softbox(14, 10, 0xdbeafe, [-10, 4, 2], [0, Math.PI / 2, 0]);
    softbox(14, 10, 0xfff7ed, [10, 3, -2], [0, -Math.PI / 2, 0]);
    softbox(24, 24, 0x94a3b8, [0, -9, 0], [-Math.PI / 2, 0, 0]);
    scene.environment = pmrem.fromScene(envScene, 0.04).texture;
    pmrem.dispose();
  } catch {
    // Segue sem mapa de ambiente se o contexto WebGL não suportar PMREM.
  }
  const ray = new T.Raycaster(),
    planes = [],
    solids = new Map(),
    animations = [];
  const soft = new Map(),
    render = softRenderer(renderer, scene, camera),
    outline = outlineRenderer(renderer, scene, camera);
  // Alvos contornados, no formato { kind, layer, id } de core/selection.js.
  let chosen = [],
    hovered = null;
  function highlight(list) {
    chosen = list;
    annotations.choose(list);
    invalidate();
  }
  /** Contorno leve. Aceita um alvo, o id de um objeto ou marcação, ou null. */
  function hover(ref) {
    hovered = findTarget(ref);
    invalidate();
  }
  function nodesOf({ kind, layer, id }) {
    if (kind === 'solid') return solids.has(id) ? [solids.get(id)] : [];
    if (kind === 'mark') return annotations.nodes(id);
    const group = planes[layer];
    if (!group) return [];
    if (kind === 'motion') {
      const core = [];
      for (const n of group.children)
        if (n.userData.entity === kind) n.traverse((child) => child.userData.outlined && core.push(child));
      return core;
    }
    return kind === 'layer' ? group.children.slice(0, hasThickness(editor.layers[layer]) ? 2 : 1) : [];
  }
  let queued = false;
  function invalidate() {
    if (!queued) {
      queued = true;
      requestAnimationFrame(paint);
    }
  }
  function paint(ms) {
    queued = false;
    if (editor.editing || !$('studio').open) return;
    let again = false;
    for (const fn of animations) if (fn(ms / 1000)) again = true;
    root.updateMatrixWorld(true);
    optics?.sync();
    if (annotations.paint(ms)) again = true;
    render(soft);
    outline(chosen.flatMap(nodesOf), hovered ? nodesOf(hovered) : []);
    if (chosen.length || hovered) {
      const mask = camera.layers.mask;
      renderer.autoClear = false;
      camera.layers.set(5);
      renderer.render(scene, camera);
      camera.layers.mask = mask;
      renderer.autoClear = true;
    }
    if (again) invalidate();
  }
  const annotations = makeAnnotations(scene, camera, planes, solids);
  // Luz traçada entre as peças (src/optics). Recriada a cada cena, depois de dispose().
  let optics = null;
  const opticsApi = {
    result: () => optics?.result() ?? { segments: [], hits: [], paths: {} },
    lightOf: (id) => optics?.lightOf(id),
    elementsOf: (id) => optics?.elementsOf(id) ?? [],
    /** Traça já, sem esperar o próximo quadro (ex.: logo depois de adicionar uma peça). */
    traceNow() {
      root.updateMatrixWorld(true);
      optics?.invalidate();
      optics?.sync();
    },
    onTrace: (fn) => {
      subscribers.add(fn);
      return () => subscribers.delete(fn);
    },
    labToLayer: (p, i) => optics.labToLayer(p, i),
    layerToLab: (p, i) => optics.layerToLab(p, i),
    /** Ponto do lab [x, y, z] em pixels da prévia (mesmo sistema de project). */
    screenOf: (p) => {
      root.updateMatrixWorld();
      const q = root.localToWorld(vec(...p)).project(camera);
      return [((1 + q.x) * stage.clientWidth) / 2, ((1 - q.y) * stage.clientHeight) / 2];
    },
    invalidate: () => (optics ? optics.invalidate() : invalidate()),
  };
  const subscribers = new Set();
  function dispose() {
    optics?.dispose();
    optics = null;
    root.traverse((obj) => {
      obj.geometry?.dispose();
      for (const m of [].concat(obj.material || [])) {
        for (const key of Object.keys(m)) if (m[key]?.isTexture) m[key].dispose();
        m.dispose();
      }
    });
    soft.clear();
    root.clear();
    root.add(labLight, labLight.target);
    planes.length = animations.length = 0;
    solids.clear();
  }
  function texture(l) {
    const image = new Image(),
      map = new T.Texture();
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    image.onload = () => {
      map.image = image;
      map.needsUpdate = true;
      invalidate();
    };
    image.src =
      'data:image/svg+xml;charset=utf-8,' +
      encodeURIComponent(svg(l, 1024).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '));
    return map;
  }
  function buildScene() {
    dispose();
    annotations.reset();
    editor.layers.forEach((l, i) => {
      const group = new T.Group();
      root.add(group);
      planes.push(group);
      const face = new T.Mesh(
        new T.PlaneGeometry(400, 400),
        new T.MeshBasicMaterial({
          map: texture(l),
          transparent: true,
          side: T.DoubleSide,
          alphaTest: 0.01,
          depthWrite: hasThickness(l),
        }),
      );
      face.userData.surface = i;
      face.renderOrder = -1000 - i;
      group.add(face);
      if (hasThickness(l)) {
        const edge = new T.Mesh(
          new T.BoxGeometry(400, 400, 10),
          new T.MeshStandardMaterial({ color: l.base ? sides[l.map] : l.paint }),
        );
        edge.position.z = -5.25;
        group.add(edge);
      }
      for (const o of l.objects || []) addMesh(group, l, i, o);
      if (l.plot) mark(group, 'plot', () => mountPlot(group, l.plot));
      if (l.motion) mark(group, 'motion', () => mountMotion(group, l, animations, solids));
    });
    optics = makeOptics({ root, solids, planes, invalidate });
    optics.onTrace((result) => subscribers.forEach((fn) => fn(result)));
    invalidate();
  }
  // Identifica os nós criados por outros módulos para que a cena possa selecioná-los.
  function mark(group, kind, mount) {
    const before = group.children.length;
    mount();
    for (const node of group.children.slice(before)) node.userData.entity = kind;
  }
  function addMesh(group, l, i, o) {
    const holder = new T.Group(),
      rotor = new T.Group();
    group.add(holder);
    holder.add(rotor);
    holder.userData.pick = { i, o };
    solids.set(o.id, holder);
    if (itemOf(o)) {
      holder.userData.item = mountItem(rotor, o, l);
      animations.push(holder.userData.item.tick);
    } else if (o.fixture) buildFixture(rotor, o);
    else if (o.model) {
      const manager = new T.LoadingManager();
      manager.setURLModifier((url) => (/^(data:|blob:)/.test(url) ? url : ''));
      new lib3.GLTFLoader(manager).parse(
        Uint8Array.from(atob(o.model), (c) => c.charCodeAt(0)).buffer,
        '',
        (g) => {
          if (!root.children.includes(group)) return;
          const obj = g.scene;
          obj.rotation.x = Math.PI / 2;
          const bounds = new T.Box3().setFromObject(obj);
          const size = Math.max(...bounds.getSize(vec()).toArray()) || 1;
          obj.position.copy(bounds.getCenter(vec())).multiplyScalar(-1 / size);
          obj.scale.setScalar(1 / size);
          rotor.add(obj);
          holder.userData.bottom = (bounds.max.z - bounds.min.z) / (2 * size);
          registerParts(holder, obj, o);
          position(o, l);
          syncParts();
          invalidate();
        },
        () => feedback('GLB incompatível. Use um modelo autocontido sem compressão.', true),
      );
    } else {
      const geometry = [
        () => new lib3.RoundedBoxGeometry(1, 1, 1, 4, 0.045),
        () => new T.SphereGeometry(0.5, 64, 40),
        () => new T.CylinderGeometry(0.5, 0.5, 1, 64).rotateX(Math.PI / 2),
        () => new T.ConeGeometry(0.5, 1, 64).rotateX(Math.PI / 2),
        () => new T.ConeGeometry(0.707, 1, 4).rotateX(Math.PI / 2).rotateZ(Math.PI / 4),
        () => new T.OctahedronGeometry(0.6).scale(0.85, 0.85, 1.1),
      ][o.kind]();
      const metal = o.material === 'metal';
      const mat = new T.MeshStandardMaterial({
        color: o.color,
        metalness: metal ? 0.63 : 0.05,
        roughness: metal ? 0.27 : 0.52,
        emissive: o.material === 'neon' ? o.color : 0,
        emissiveIntensity: 0.65,
      });
      const mesh = new T.Mesh(geometry, mat);
      rotor.add(mesh);
      const attr = geometry.attributes.position,
        base = attr.array.slice();
      function deform(phase) {
        for (let j = 0; j < base.length; j += 3) {
          const x = base[j],
            y = base[j + 1],
            z = base[j + 2];
          const f =
            1 +
            ((o.warp || 0) / 100) *
              (0.2 * Math.sin(6 * x + 3 * z + phase) +
                0.16 * Math.sin(6 * y + phase * 1.7) +
                0.13 * Math.cos(7 * z - 3 * x - phase));
          attr.setXYZ(j / 3, x * f, y * f, z * f);
        }
        attr.needsUpdate = true;
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
      }
      let previousWarp = 0,
        previousSeed = 0;
      holder.userData.appearance = () => {
        const amount = o.warp || 0;
        if (previousWarp !== amount || previousSeed !== (o.seed || 0)) {
          deform(o.seed || 0);
          previousWarp = amount;
          previousSeed = o.seed || 0;
        }
        const opacity = (o.alpha ?? 100) / 100;
        if (mat.transparent !== opacity < 1) mat.needsUpdate = true;
        mat.opacity = opacity;
        mat.transparent = opacity < 1;
        mat.depthWrite = opacity === 1;
        if (o.soft) soft.set(mesh, o.soft);
        else soft.delete(mesh);
      };
      if (o.breathe)
        animations.push((t) => {
          if (!o.warp) return false;
          deform((o.seed || 0) + t);
          return true;
        });
    }
    if (o.spin)
      animations.push((t) => {
        rotor.rotation.z = -t * 0.7;
        return true;
      });
  }
  function position(o, l) {
    const holder = solids.get(o.id);
    if (!holder) return;
    holder.visible = !o.hidden;
    holder.userData.appearance?.();
    holder.scale.setScalar(o.size3);
    holder.rotation.set((o.lean * Math.PI) / 180, ((o.bank || 0) * Math.PI) / 180, (-o.turn * Math.PI) / 180, 'ZXY');
    holder.position.set(
      o.x * widthOf(l),
      -o.y * heightOf(l),
      o.lift + o.size3 * (o.fixture ? 0 : (holder.userData.bottom ?? (o.kind === 5 ? 0.66 : 0.5))),
    );
  }
  function update({ scale, top, q, depths, panX = 0, panY = 0 }) {
    const w = stage.clientWidth,
      h = stage.clientHeight;
    if (!w || !h) return;
    if (
      canvas.clientWidth !== w ||
      canvas.clientHeight !== h ||
      canvas.width !== Math.floor(w * renderer.getPixelRatio())
    )
      renderer.setSize(w, h, false);
    if (canvas.height !== Math.floor(h * renderer.getPixelRatio())) renderer.setSize(w, h, false);
    camera.fov = (2 * Math.atan(h / 4400) * 180) / Math.PI;
    camera.setViewOffset(w, h, -panX * w, h * (0.5 - top - panY), w, h);
    camera.updateProjectionMatrix();
    root.quaternion.copy(q);
    root.scale.setScalar(scale);
    planes.forEach((g, i) => {
      const l = editor.layers[i];
      g.visible = l.visible;
      g.position.z = depths[i];
      g.rotation.set(((l.pitch || 0) * Math.PI) / 180, ((l.roll || 0) * Math.PI) / 180, 0);
      g.children[0].scale.set(widthOf(l), heightOf(l), 1);
      if (hasThickness(l) && g.children[1]) g.children[1].scale.set(widthOf(l), heightOf(l), 1);
      for (const o of l.objects || []) position(o, l);
    });
    root.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    invalidate();
  }
  function project(i, x, y) {
    const p = planes[i].localToWorld(vec(x, -y, 0)).project(camera);
    return [((1 + p.x) * stage.clientWidth) / 2, ((1 - p.y) * stage.clientHeight) / 2];
  }
  /** Refaz só uma peça do catálogo depois de mudar seus parâmetros. */
  function refreshItem(id) {
    solids.get(id)?.userData.item?.refresh();
    optics?.redeliver(id);
    if (focusIds) applyFocus();
    invalidate();
  }
  /** Centro de um objeto na tela, em pixels da prévia. */
  function centerOf(id) {
    const p = solids.get(id).getWorldPosition(vec()).project(camera);
    return [((1 + p.x) * stage.clientWidth) / 2, ((1 - p.y) * stage.clientHeight) / 2];
  }
  function pointer(e) {
    const box = canvas.getBoundingClientRect();
    ray.setFromCamera(
      { x: (2 * (e.clientX - box.left)) / box.width - 1, y: 1 - (2 * (e.clientY - box.top)) / box.height },
      camera,
    );
  }
  function hit(e, onlyPlane = false) {
    pointer(e);
    for (const hit of ray.intersectObjects(
      planes.filter((g) => g.visible),
      true,
    )) {
      let node = hit.object;
      if (!node.visible) continue;
      while (node && node.visible) node = node.parent;
      if (node) continue;
      for (let node = hit.object; node; node = node.parent) {
        if (node.userData.pick && !onlyPlane) {
          if (marking?.type === 'support' && marking.obj === node.userData.pick.o) break;
          const obj = node.userData.pick.o;
          const part = hit.object.userData.part;
          const base = part == null ? node.children[0] : hit.object;
          return {
            ...node.userData.pick,
            part,
            worldPoint: hit.point,
            anchor: { object: obj.id, part, point: base.worldToLocal(hit.point.clone()).toArray() },
          };
        }
        if (node.userData.surface !== undefined) {
          const l = editor.layers[node.userData.surface];
          if (!onlyPlane && fillOf(l) === 'none' && !l.items.length) break;
          return {
            i: node.userData.surface,
            worldPoint: hit.point,
            anchor: {
              layer: editor.layers[node.userData.surface].uid,
              point: node.worldToLocal(hit.point.clone()).toArray(),
            },
          };
        }
      }
    }
  }
  /** Tudo o que pode ser selecionado sob o cursor, da frente para trás. */
  function targets(e) {
    pointer(e);
    ray.params.Line.threshold = ray.params.Points.threshold = 7;
    const found = [];
    for (const { object, distance } of ray.intersectObjects(
      planes.filter((g) => g.visible),
      true,
    )) {
      let target = null,
        shown = true;
      for (let node = object; node; node = node.parent) {
        if (!node.visible) shown = false;
        if (target) continue;
        const { pick, surface, entity } = node.userData,
          layer = planes.indexOf(node.parent);
        if (pick) target = { kind: 'solid', layer: pick.i, id: pick.o.id, o: pick.o, part: object.userData.part };
        else if (entity) target = { kind: entity, layer, id: null };
        else if (surface !== undefined) {
          const l = editor.layers[surface];
          if (fillOf(l) !== 'none' || l.items.length) target = { kind: 'layer', layer: surface, id: null };
        }
      }
      // Linhas têm tolerância de clique. A folga evita que cubram um sólido encostado nelas.
      if (shown && target) found.push({ ...target, distance: distance + (object.isMesh ? 0 : 30) });
    }
    const box = canvas.getBoundingClientRect();
    found.push(...annotations.near(e.clientX - box.left, e.clientY - box.top));
    const seen = new Set();
    return found
      .sort((a, b) => a.distance - b.distance)
      .filter(({ kind, layer, id }) => {
        const key = [kind, layer, id].join();
        return !seen.has(key) && seen.add(key);
      });
  }
  function local(e, i, z) {
    pointer(e);
    const inv = planes[i].matrixWorld.clone().invert();
    const p = ray.ray
      .clone()
      .applyMatrix4(inv)
      .intersectPlane(new T.Plane(vec(0, 0, 1), -z), vec());
    return p ? [p.x / widthOf(editor.layers[i]), -p.y / heightOf(editor.layers[i])] : [0, 0];
  }
  canvas.oncontextmenu = (e) => e.preventDefault();
  canvas.onpointerdown = (e) => {
    if (e.button !== 0 || e.altKey || e.shiftKey || e.ctrlKey) return;
    const pick = marking && hit(e);
    if (pick) {
      e.stopPropagation();
      if (marking.type === 'support') {
        const target = planes[editor.layerIndex].worldToLocal(pick.worldPoint.clone());
        attachToSurface(target);
      } else placeAnchor(pick.anchor);
      return;
    }
    if (marking) return;
    // Os demais itens são escolhidos ao soltar, em input.js. Assim, arrastar só gira a vista.
    const [target] = targets(e);
    // Arrastar sobre um objeto bloqueado gira a vista; o clique ainda o seleciona.
    if (target?.kind !== 'solid' || isLocked(target.o, editor.layers[target.layer])) return;
    if (target.part != null) editor.partIndex = target.part;
    dragSolid(e, canvas, target.layer, target.o);
  };
  canvas.ondblclick = (e) => {
    if (e.shiftKey || e.ctrlKey || e.altKey) return;
    const [target] = targets(e);
    if (marking || target?.kind !== 'layer') return;
    select('layer', target.layer);
    setDrawingMode(true);
  };
  let focusIds = null;
  function applyFocus() {
    const keep = focusIds?.length ? new Set(focusIds) : null;
    for (const [id, holder] of solids) {
      const fixture = holder.userData.object?.fixture;
      const inFocus = !!keep && keep.has(id);
      const dim = !!keep && !inFocus && fixture !== 'opt-mesa' && fixture !== 'opt-destaque';
      holder.traverse((node) => {
        if (!node.isMesh || !node.material) return;
        if (node.userData.baseCastShadow == null) node.userData.baseCastShadow = node.castShadow;
        node.castShadow = dim ? false : node.userData.baseCastShadow;
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        for (const m of mats) {
          if (m.userData.baseOpacity == null) {
            m.userData.baseOpacity = m.opacity ?? 1;
            m.userData.baseTransparent = !!m.transparent;
            m.userData.baseDepthWrite = m.depthWrite ?? true;
            if (m.emissive) {
              m.userData.baseEmissive = m.emissive.getHex();
              m.userData.baseEmissiveIntensity = m.emissiveIntensity ?? 1;
            }
          }
          if (dim) {
            m.transparent = true;
            m.opacity = Math.min(m.userData.baseOpacity, 0.16);
            m.depthWrite = false;
            if (m.emissive) {
              m.emissive.setHex(m.userData.baseEmissive);
              m.emissiveIntensity = m.userData.baseEmissiveIntensity;
            }
          } else {
            m.opacity = m.userData.baseOpacity;
            m.transparent = m.userData.baseTransparent;
            m.depthWrite = m.userData.baseDepthWrite;
            if (m.emissive) {
              if (inFocus && m.userData.baseEmissive === 0) {
                // Brilho sutil para destacar as peças em foco da etapa.
                m.emissive.setHex(0x4c6ef5);
                m.emissiveIntensity = 0.28;
              } else {
                m.emissive.setHex(m.userData.baseEmissive);
                m.emissiveIntensity = m.userData.baseEmissiveIntensity;
              }
            }
          }
          m.needsUpdate = true;
        }
      });
    }
    invalidate();
  }
  function setFocus(ids) {
    focusIds = ids?.length ? ids.slice() : null;
    applyFocus();
  }
  return {
    centerOf,
    highlight,
    hover,
    annotations,
    buildScene,
    update,
    project,
    hit,
    targets,
    local,
    invalidate,
    refreshItem,
    setFocus,
    solids,
    optics: opticsApi,
  };
}

export { makeEngine };
