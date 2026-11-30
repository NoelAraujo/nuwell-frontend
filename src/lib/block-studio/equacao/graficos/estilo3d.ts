export type EstiloVisual3D = 'default' | 'editorial' | 'blueprint' | 'custom';
export type VelocidadeRotacao3D = 'slow' | 'normal' | 'fast';

export interface CoresPersonalizadas3D {
  background: string;
  mesh: string;
  accent: string;
}

export const CORES_EDITORIAL: Readonly<CoresPersonalizadas3D> = {
  background: '#ffffff',
  mesh: '#243c30',
  accent: '#256779',
};

export const CORES_BLUEPRINT: Readonly<CoresPersonalizadas3D> = {
  background: '#0b1824',
  mesh: '#7eb3ff',
  accent: '#e6ad54',
};

const HEX_COR = /^#[\da-f]{6}$/i;

function corHexValida(valor: unknown, padrao: string): string {
  return typeof valor === 'string' && HEX_COR.test(valor) ? valor : padrao;
}

export function estiloVisual3D(opcoes?: Record<string, unknown>): EstiloVisual3D {
  const bruto = opcoes?.visualStyle;
  return bruto === 'editorial' || bruto === 'blueprint' || bruto === 'custom' ? bruto : 'default';
}

export function coresPersonalizadas3D(opcoes?: Record<string, unknown>): CoresPersonalizadas3D {
  const bruto = opcoes?.customColors;
  const mapa = bruto && typeof bruto === 'object' ? (bruto as Record<string, unknown>) : {};
  return {
    background: corHexValida(mapa.background, CORES_BLUEPRINT.background),
    mesh: corHexValida(mapa.mesh, CORES_BLUEPRINT.mesh),
    accent: corHexValida(mapa.accent, CORES_BLUEPRINT.accent),
  };
}

export function coresAtivas3D(opcoes?: Record<string, unknown>): CoresPersonalizadas3D | null {
  const estilo = estiloVisual3D(opcoes);
  if (estilo === 'editorial') return { ...CORES_EDITORIAL };
  if (estilo === 'blueprint') return { ...CORES_BLUEPRINT };
  if (estilo === 'custom') return coresPersonalizadas3D(opcoes);
  return null;
}

export function velocidadeRotacao3D(opcoes?: Record<string, unknown>): VelocidadeRotacao3D {
  const bruto = opcoes?.autoRotateSpeed;
  return bruto === 'slow' || bruto === 'fast' ? bruto : 'normal';
}
