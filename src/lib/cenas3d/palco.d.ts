import type { DirectionalLight, Light, PMREMGenerator, WebGLRenderer, WebGLRenderTarget } from 'three';

export function luzDeBancada(): DirectionalLight;
export function luzesDeEstudio(): Light[];
/** Descarte o render target devolvido com dispose(). Null se o contexto não suportar PMREM. */
export function ambienteDeEstudio(renderer: WebGLRenderer): WebGLRenderTarget | null;
export type { PMREMGenerator };
