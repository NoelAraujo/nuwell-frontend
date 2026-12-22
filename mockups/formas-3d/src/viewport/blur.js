import { T } from './three.js';

// Two separable Gaussian passes on premultiplied RGBA. Keep the other
// objects sharp and use the opaque scene depth to mask occluded fragments.
function softRenderer(renderer, scene, camera) {
  const targets = [0, 1].map(
    () => new T.WebGLRenderTarget(1, 1, { minFilter: T.LinearFilter, magFilter: T.LinearFilter }),
  );
  const screen = new T.Scene(),
    ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mat = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    transparent: true,
    premultipliedAlpha: true,
    uniforms: { image: { value: null }, direction: { value: new T.Vector2() }, finalPass: { value: false } },
    vertexShader: 'varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `uniform sampler2D image;
    uniform vec2 direction;
    uniform bool finalPass;
    varying vec2 coord;
    void main(){
      vec4 sum=vec4(0.);float weight=0.;
      for(int i=-12;i<=12;i++){
        float k=float(i)*.25;
        float w=exp(-.5*k*k);
        sum+=texture2D(image,coord+k*direction)*w;weight+=w;
      }
      vec4 rgba=sum/weight;
      if(finalPass){
        rgba.rgb/=max(rgba.a,.00001);
        rgba.rgb=sRGBTransferOETF(rgba).rgb*rgba.a;
      }
      gl_FragColor=rgba;
    }`,
  });
  screen.add(new T.Mesh(new T.PlaneGeometry(2, 2), mat));
  const occluder = new T.MeshBasicMaterial({ colorWrite: false, side: T.DoubleSide });
  const samples = new Map();
  return function paint(soft) {
    if (!soft.size) {
      renderer.render(scene, camera);
      return;
    }
    const [a, b] = targets,
      w = renderer.domElement.width,
      h = renderer.domElement.height;
    const ratio = renderer.getPixelRatio();
    for (const rt of targets) rt.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
    samples.clear();
    for (const [mesh, sigma] of soft) {
      mesh.visible = false;
      if (!samples.has(sigma)) samples.set(sigma, []);
      samples.get(sigma).push(mesh);
    }
    renderer.render(scene, camera);
    const sharp = [];
    scene.traverseVisible((node) => {
      if (node.material) sharp.push([node, node.material]);
    });
    renderer.autoClear = false;
    for (const [sigma, meshes] of samples) {
      for (const [node, m] of sharp) {
        if (node.isMesh && !m.transparent) node.material = occluder;
        else node.visible = false;
      }
      meshes.forEach((mesh) => (mesh.visible = true));
      renderer.setRenderTarget(a);
      renderer.clear();
      renderer.render(scene, camera);
      meshes.forEach((mesh) => (mesh.visible = false));
      for (const [node, m] of sharp) {
        node.material = m;
        node.visible = true;
      }
      const u = mat.uniforms;
      u.image.value = a.texture;
      u.direction.value.set((sigma * ratio) / w, 0);
      u.finalPass.value = false;
      renderer.setRenderTarget(b);
      renderer.clear();
      renderer.render(screen, ortho);
      u.image.value = b.texture;
      u.direction.value.set(0, (sigma * ratio) / h);
      u.finalPass.value = true;
      renderer.setRenderTarget(null);
      renderer.render(screen, ortho);
    }
    for (const mesh of soft.keys()) mesh.visible = true;
    renderer.autoClear = true;
  };
}

export { softRenderer };
