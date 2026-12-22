import { T } from './three.js';

// O contorno nasce de uma máscara do item, desenhada depois da cena. Não cria
// malhas na cena, então não interfere no clique nem no desfoque.
const CHOSEN = 1,
  HOVERED = 2;
function outlineRenderer(renderer, scene, camera) {
  const target = new T.WebGLRenderTarget(1, 1, { samples: 4 });
  const tint = (color) =>
    new T.MeshBasicMaterial({
      color,
      side: T.DoubleSide,
      blending: T.AdditiveBlending,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
  const tints = { [CHOSEN]: tint(0xff0000), [HOVERED]: tint(0x00ff00) };
  const screen = new T.Scene(),
    ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1),
    size = new T.Vector2();
  const mat = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    transparent: true,
    premultipliedAlpha: true,
    uniforms: { mask: { value: target.texture }, px: { value: new T.Vector2() } },
    vertexShader: 'varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `uniform sampler2D mask;
    uniform vec2 px;
    varying vec2 coord;
    void main(){
      vec2 inside=texture2D(mask,coord).rg;
      vec2 near=vec2(0.);
      float line=0.,halo=0.;
      for(int i=0;i<12;i++){
        float a=float(i)*.5235988;
        vec2 d=vec2(cos(a),sin(a))*px;
        near=max(near,texture2D(mask,coord+d*1.4).rg);
        line=max(line,texture2D(mask,coord+d*2.6).r);
        halo=max(halo,texture2D(mask,coord+d*4.).r);
      }
      line=clamp(max(line,near.r)-inside.r,0.,1.);
      halo=clamp(max(halo,line)-inside.r,0.,1.);
      float hover=clamp(near.g-inside.g,0.,1.)*(1.-halo);
      vec4 c=vec4(.85*halo);
      c=mix(c,vec4(.345,.271,.851,1.),line);
      gl_FragColor=mix(c,vec4(.478,.412,.922,1.),hover);
    }`,
  });
  screen.add(new T.Mesh(new T.PlaneGeometry(2, 2), mat));
  // Mantém as luzes iguais nos dois passes e evita recompilar materiais.
  scene.traverse((node) => node.isLight && node.layers.enableAll());

  return function paint(chosen, hovered) {
    const groups = [
      [chosen, CHOSEN],
      [hovered, HOVERED],
    ].filter(([nodes]) => nodes.length);
    if (!groups.length) return;
    const tagged = [];
    for (const [nodes, channel] of groups)
      for (const node of nodes)
        node.traverse((child) => {
          if (!child.isMesh && !child.isLine) return;
          child.layers.enable(channel);
          tagged.push([child, channel]);
        });
    renderer.getDrawingBufferSize(size);
    target.setSize(size.x, size.y);
    mat.uniforms.px.value.set(renderer.getPixelRatio() / size.x, renderer.getPixelRatio() / size.y);
    const mask = camera.layers.mask;
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.autoClear = false;
    for (const [, channel] of groups) {
      camera.layers.set(channel);
      scene.overrideMaterial = tints[channel];
      renderer.render(scene, camera);
    }
    scene.overrideMaterial = null;
    camera.layers.mask = mask;
    renderer.setRenderTarget(null);
    renderer.render(screen, ortho);
    renderer.autoClear = true;
    for (const [node, channel] of tagged) node.layers.disable(channel);
  };
}

export { outlineRenderer };
