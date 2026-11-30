import type { Camera, Vetor3 } from './modelo.ts';

const clamp = (valor: number, min: number, max: number) => Math.max(min, Math.min(max, valor));
const produto = (a: Vetor3, b: Vetor3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norma = (v: Vetor3) => Math.hypot(...v);
const normalizar = (v: Vetor3): Vetor3 => {
  const n = norma(v) || 1;
  return [v[0] / n, v[1] / n, v[2] / n];
};
const cruz = (a: Vetor3, b: Vetor3): Vetor3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const girar = (v: Vetor3, eixo: Vetor3, angulo: number): Vetor3 => {
  const c = Math.cos(angulo),
    s = Math.sin(angulo),
    d = produto(eixo, v),
    x = cruz(eixo, v);
  return [
    v[0] * c + x[0] * s + eixo[0] * d * (1 - c),
    v[1] * c + x[1] * s + eixo[1] * d * (1 - c),
    v[2] * c + x[2] * s + eixo[2] * d * (1 - c),
  ];
};
function eixoHorizontal(cima: Vetor3, direcao: Vetor3): Vetor3 {
  let eixo = cruz(cima, direcao);
  if (norma(eixo) < 1e-10) {
    const referencia: Vetor3 = Math.abs(cima[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0];
    eixo = cruz(cima, referencia);
  }
  return normalizar(eixo);
}

/** Orbita ao redor do alvo usando o eixo cima da câmera, sem alterar o modelo. */
export function orbitarCamera(camera: Camera, deltaX: number, deltaY: number, sensibilidade = 0.005): Camera {
  const offset: Vetor3 = [
    camera.posicao[0] - camera.alvo[0],
    camera.posicao[1] - camera.alvo[1],
    camera.posicao[2] - camera.alvo[2],
  ];
  const distancia = norma(offset);
  const cima = normalizar([...camera.cima]);
  if (
    !Number.isFinite(distancia) ||
    distancia < 1e-10 ||
    ![...cima, deltaX, deltaY, sensibilidade].every(Number.isFinite)
  ) {
    return { posicao: [...camera.posicao], alvo: [...camera.alvo], cima };
  }
  const yaw = girar(offset, cima, -deltaX * sensibilidade);
  const direcao = normalizar(yaw);
  const elevacao = Math.asin(clamp(produto(direcao, cima), -1, 1));
  const pitch = clamp(-deltaY * sensibilidade, -Math.PI, Math.PI);
  const novaElevacao = clamp(elevacao + pitch, -Math.PI / 2 + 0.01, Math.PI / 2 - 0.01);
  const girado = girar(yaw, eixoHorizontal(cima, direcao), novaElevacao - elevacao);
  return {
    posicao: [camera.alvo[0] + girado[0], camera.alvo[1] + girado[1], camera.alvo[2] + girado[2]],
    alvo: [...camera.alvo],
    cima,
  };
}
