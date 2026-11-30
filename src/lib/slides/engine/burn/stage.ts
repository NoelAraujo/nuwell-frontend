/* =======================================================================
   burn/stage.ts — o canvas de fogo e o encanamento de WebGL.

   Um canvas para o app inteiro, criado no primeiro uso e reaproveitado:
   contexto WebGL não é barato e recriá-lo a cada transição vazaria
   contextos. O canvas vive na camada de transição, como último filho —
   assim fica acima da camada que sai sem precisar de `z-index`.

   Sem `mix-blend-mode`: sobre papel claro um `screen` resultaria em branco
   e as chamas sumiriam. A composição é alfa normal, e é isso que permite a
   fuligem escura aparecer.

   Tudo aqui degrada para `null` quando não há WebGL (jsdom, navegador sem
   suporte): quem chama decide o que fazer sem chamas.
   ======================================================================= */

import { AMP, PAD } from './geometry.ts';
import { FRAG, VERT } from './shader.ts';
import { DEFAULT_PALETTE } from './palette.ts';
import type { BurnPalette } from './palette.ts';
import type { BurnVariant } from './mask.ts';

/* A lista é a fonte única: `collectUniforms` itera por ela e o TIPO sai dela.
   Antes a união era escrita à mão ao lado da lista — um uniform novo no tipo e
   esquecido na lista ficava sem `getUniformLocation` e não dava erro. */
const UNIFORM_NAMES = [
  'u_res',
  'u_time',
  'u_prog',
  'u_dir',
  'u_amp',
  'u_pad',
  'u_rag',
  'u_colMid',
  'u_colHot',
  'u_colCore',
  'u_colEmber',
  'u_colChar',
  'u_colSpark',
  'u_rnd',
  'u_scale',
  'u_speed',
  'u_lean',
  'u_flare',
] as const;

type UniformName = (typeof UNIFORM_NAMES)[number];

export interface BurnStage {
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  uniforms: Record<UniformName, WebGLUniformLocation | null>;
  texture: WebGLTexture | null;
  cssWidth: number;
  cssHeight: number;
}

export interface FirePersonality {
  seed: [number, number, number];
  scale: number;
  speed: number;
  lean: number;
  flare: number;
}

export interface BurnFrame extends FirePersonality {
  progress: number;
  direction: number;
}

/** Teto de densidade: acima disso o ganho visual não paga o custo. */
const MAX_DPR = 1.75;

const CANVAS_STYLE = {
  position: 'absolute',
  inset: '0',
  width: '100%',
  height: '100%',
  pointerEvents: 'none',
  opacity: '0',
  transition: 'opacity .18s linear',
};

/** O canvas compartilhado; `null` enquanto não houver um pedido. */
let stage: BurnStage | null = null;

/** Compila e linka o programa; `null` se o driver recusar o shader. */
function linkProgram(gl: WebGLRenderingContext): WebGLProgram | null {
  const compile = (type: number, source: string): WebGLShader | null => {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  };

  const vertex = compile(gl.VERTEX_SHADER, VERT);
  const fragment = compile(gl.FRAGMENT_SHADER, FRAG);
  if (!vertex || !fragment) {
    if (vertex) gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
    return null;
  }

  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  /* Depois do link os shaders já não são necessários. */
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  gl.useProgram(program);
  return program;
}

/** Um triângulo que cobre a tela: dispensa buffer de vértices. */
function bindFullscreenTriangle(gl: WebGLRenderingContext, program: WebGLProgram): void {
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const location = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(location);
  gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 0, 0);
}

function collectUniforms(
  gl: WebGLRenderingContext,
  program: WebGLProgram,
): Record<UniformName, WebGLUniformLocation | null> {
  const uniforms = {} as Record<UniformName, WebGLUniformLocation | null>;
  UNIFORM_NAMES.forEach((name) => {
    uniforms[name] = gl.getUniformLocation(program, name);
  });
  return uniforms;
}

/** Textura 1D com a irregularidade da linha — a ponte com a máscara. */
function createRaggednessTexture(
  gl: WebGLRenderingContext,
  uniforms: Record<UniformName, WebGLUniformLocation | null>,
): WebGLTexture | null {
  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.uniform1i(uniforms.u_rag, 0);
  return texture;
}

function createStage(): BurnStage | null {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl', {
      alpha: true,
      premultipliedAlpha: false,
      antialias: false,
      depth: false,
    });
    if (!gl) return null;

    const program = linkProgram(gl);
    if (!program) return null;

    Object.assign(canvas.style, CANVAS_STYLE);
    canvas.setAttribute('aria-hidden', 'true');

    bindFullscreenTriangle(gl, program);
    const uniforms = collectUniforms(gl, program);
    const texture = createRaggednessTexture(gl, uniforms);

    /* Alfa não pré-multiplicado: a cor sai intacta do framebuffer. */
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const created: BurnStage = { canvas, gl, uniforms, texture, cssWidth: 0, cssHeight: 0 };
    setPalette(created, DEFAULT_PALETTE);
    return created;
  } catch {
    return null;
  }
}

/**
 * O canvas, criado se ainda não existir e recolocado na camada se alguém
 * tiver limpado o contêiner. `null` quando não há WebGL.
 */
export function acquireStage(layer: HTMLElement | null): BurnStage | null {
  if (!layer) return null;
  /* Contexto perdido (GPU reiniciada, aba em segundo plano): o programa, a
     textura e os uniforms morreram junto. Descarta o singleton e recria. */
  if (stage?.gl.isContextLost()) {
    stage.canvas.remove();
    stage = null;
  }
  if (!stage) stage = createStage();
  if (!stage) return null;
  if (stage.canvas.parentNode !== layer) layer.appendChild(stage.canvas);
  return stage;
}

/** Sobe a paleta do destaque ativo para os uniforms. */
export function setPalette(target: BurnStage, palette: BurnPalette): void {
  const { gl, uniforms } = target;
  gl.uniform3fv(uniforms.u_colMid, palette.mid);
  gl.uniform3fv(uniforms.u_colHot, palette.hot);
  gl.uniform3fv(uniforms.u_colCore, palette.core);
  gl.uniform3fv(uniforms.u_colEmber, palette.ember);
  gl.uniform3fv(uniforms.u_colChar, palette.char);
  gl.uniform3fv(uniforms.u_colSpark, palette.spark);
}

/** A irregularidade desta transição, para o fogo nascer na mesma linha. */
export function setRaggedness(target: BurnStage, variant: BurnVariant): void {
  const { gl, texture, uniforms } = target;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.LUMINANCE,
    variant.textureWidth,
    1,
    0,
    gl.LUMINANCE,
    gl.UNSIGNED_BYTE,
    variant.texture,
  );
  gl.uniform1f(uniforms.u_amp, AMP);
  gl.uniform1f(uniforms.u_pad, PAD);
}

/** Acompanha o tamanho do palco, com teto de DPR. */
export function resizeStage(target: BurnStage, cssWidth: number, cssHeight: number): void {
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
  const pixelWidth = Math.max(1, Math.round(cssWidth * dpr));
  const pixelHeight = Math.max(1, Math.round(cssHeight * dpr));

  if (target.canvas.width !== pixelWidth || target.canvas.height !== pixelHeight) {
    target.canvas.width = pixelWidth;
    target.canvas.height = pixelHeight;
    target.gl.viewport(0, 0, pixelWidth, pixelHeight);
  }

  target.cssWidth = cssWidth;
  target.cssHeight = cssHeight;
}

/** Mostra/esconde o canvas do fogo. */
export function setStageVisible(target: BurnStage | null, visible: boolean): void {
  if (target) target.canvas.style.opacity = visible ? '1' : '0';
}

/** Esconde o canvas compartilhado — usado na limpeza, sem precisar da ref. */
export function hideStage(): void {
  if (stage) stage.canvas.style.opacity = '0';
}

/**
 * Um quadro do fogo. `frame` traz o progresso já suavizado e a
 * personalidade sorteada para esta transição.
 */
export function drawBurn(target: BurnStage, frame: BurnFrame, time: number): void {
  if (!target.cssWidth || !target.cssHeight) return;

  const { gl, canvas, uniforms } = target;
  gl.uniform2f(uniforms.u_res, canvas.width, canvas.height);
  gl.uniform1f(uniforms.u_time, time);
  gl.uniform1f(uniforms.u_prog, frame.progress);
  gl.uniform1f(uniforms.u_dir, frame.direction);
  gl.uniform1f(uniforms.u_scale, frame.scale);
  gl.uniform1f(uniforms.u_speed, frame.speed);
  gl.uniform1f(uniforms.u_lean, frame.lean);
  gl.uniform1f(uniforms.u_flare, frame.flare);
  gl.uniform3f(uniforms.u_rnd, frame.seed[0], frame.seed[1], frame.seed[2]);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

/**
 * Personalidade do fogo, sorteada a cada transição: escala das línguas,
 * velocidade, vento e intensidade dos lambejos. É o que faz duas queimas
 * não serem a mesma queima.
 */
export function randomFire(): FirePersonality {
  const random = Math.random;
  return {
    seed: [random() * 100, random() * 100, random() * 100],
    scale: 4.2 + random() * 6.5,
    speed: 1.7 + random() * 1.8,
    lean: random() * 2 - 1,
    flare: 0.15 + random() * 0.75,
  };
}
