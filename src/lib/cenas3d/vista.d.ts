import type { Quaternion } from 'three';

export function orientacao(vista: number[], camadas?: number): Quaternion;
export function definirOrientacao(vista: number[], q: Quaternion, camadas?: number): number[];
export function interpolarVista(de: number[], para: number[], t: number, camadas?: number): number[];
export function suavizar(t: number): number;
