import { conferir } from '../conferirEsquema.ts';
import { ESQUEMA_DADOS_OBJETO3D } from './esquema.ts';
export { LIMITES_OBJETO3D } from './esquema.ts';

export interface VetorObjeto3d {
  x: number;
  y: number;
  z: number;
}
/** Somente escolhas salvas. Câmera em graus e distância relativa ao maior lado = 1.
 * Pontos/alvo/pivô na caixa centrada [-0,5; 0,5]; caixas dos rótulos em [0; 1]. */
export interface DadosObjeto3d {
  modelo: { arquivo: string; nome: string; escala: number; orientacao: VetorObjeto3d; pivo: VetorObjeto3d };
  credito: { autor: string; licenca: string; fonte: string; exigeAtribuicao: boolean };
  camera: {
    azimute: number;
    elevacao: number;
    distancia: number;
    alvo: VetorObjeto3d;
    permitirGiro: boolean;
    zoomMin: number;
    zoomMax: number;
  };
  luz: { predefinicao: 'estudio' | 'suave' | 'contraste'; intensidade: number; sombraContato: boolean };
  fundo: { tipo: 'transparente' | 'tema'; cor: string };
  animacao: { clipe: string; laco: boolean; velocidade: number };
  rotacao: { eixo: 'x' | 'y' | 'z'; velocidade: number; modo: 'desligada' | 'automatica'; pausarAoInteragir: boolean };
  rotulos: { id: string; texto: string; ponto: VetorObjeto3d; caixa: { x: number; y: number } }[];
  poster?: { imagem: string; proporcao: number };
}
const vetor = (): VetorObjeto3d => ({ x: 0, y: 0, z: 0 });
/** Cada chamada produz objetos independentes; vazio é um estado persistente válido. */
export function criarDadosObjeto3d(): DadosObjeto3d {
  return {
    modelo: { arquivo: '', nome: '', escala: 1, orientacao: vetor(), pivo: vetor() },
    credito: { autor: '', licenca: '', fonte: '', exigeAtribuicao: false },
    camera: { azimute: 30, elevacao: 20, distancia: 2, alvo: vetor(), permitirGiro: true, zoomMin: 0.5, zoomMax: 10 },
    luz: { predefinicao: 'estudio', intensidade: 1, sombraContato: true },
    fundo: { tipo: 'transparente', cor: '' },
    animacao: { clipe: '', laco: true, velocidade: 1 },
    rotacao: { eixo: 'y', velocidade: 15, modo: 'desligada', pausarAoInteragir: true },
    rotulos: [],
  };
}
const objeto = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
/** Completa só ausências: null e valores errados continuam visíveis ao validador. */
function completar(dados: Record<string, unknown>, base: Record<string, unknown>): Record<string, unknown> {
  const resultado = { ...dados };
  for (const [campo, padrao] of Object.entries(base)) {
    if (dados[campo] === undefined) resultado[campo] = padrao;
    else if (objeto(dados[campo]) && objeto(padrao)) resultado[campo] = completar(dados[campo], padrao);
  }
  return resultado;
}
export function completarDadosObjeto3d(dados: Record<string, unknown>): Record<string, unknown> {
  return completar(dados, criarDadosObjeto3d() as unknown as Record<string, unknown>);
}

/** Regras que o esquema não expressa: relações entre campos. */
export function validarDadosObjeto3d(valor: unknown): string | null {
  const erro = conferir(valor, ESQUEMA_DADOS_OBJETO3D, 'objeto3d');
  if (erro) return erro;
  const d = completarDadosObjeto3d(valor as Record<string, unknown>) as unknown as DadosObjeto3d;
  if (d.camera.zoomMin > d.camera.zoomMax) return 'objeto3d.camera: zoomMin deve ser menor ou igual a zoomMax.';
  if (d.camera.distancia < d.camera.zoomMin || d.camera.distancia > d.camera.zoomMax)
    return 'objeto3d.camera.distancia: precisa estar entre zoomMin e zoomMax.';
  if (new Set(d.rotulos.map((r) => r.id)).size !== d.rotulos.length)
    return 'objeto3d.rotulos: IDs precisam ser únicos.';
  return null;
}
