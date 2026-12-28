import type { DirectionalLight, Light, Object3D, PMREMGenerator, WebGLRenderer, WebGLRenderTarget } from 'three';

export function luzDeBancada(): DirectionalLight;
export function luzesDeEstudio(): Light[];
/** Descarte o render target devolvido com dispose(). Null se o contexto não suportar PMREM. */
export function ambienteDeEstudio(renderer: WebGLRenderer): WebGLRenderTarget | null;
/** Desliga `shadowMap.autoUpdate`; o retorno marca a sombra para refazer quando quem a projeta muda. */
export function sombrasSobDemanda(renderer: WebGLRenderer): (raiz: Object3D) => void;
export type { PMREMGenerator };
