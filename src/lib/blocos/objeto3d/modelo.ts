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

interface Regra {
  type?: string;
  enum?: unknown[];
  properties?: Record<string, unknown>;
  required?: string[];
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  maxItems?: number;
  items?: unknown;
}
const falha = (caminho: string, motivo: string) => `${caminho}: ${motivo}.`;

/** O mesmo esquema governa validação em memória e o contrato publicado. Devolve a primeira falha, ou `null`. */
function conferir(valor: unknown, regra: Regra, caminho: string): string | null {
  if (regra.enum && !regra.enum.includes(valor)) return falha(caminho, 'valor inválido');
  switch (regra.type) {
    case 'object':
      return conferirObjeto(valor, regra, caminho);
    case 'number':
      return conferirNumero(valor, regra, caminho);
    case 'boolean':
      return typeof valor === 'boolean' ? null : falha(caminho, 'precisa ser booleano');
    case 'string':
      return conferirTexto(valor, regra, caminho);
    case 'array':
      return conferirLista(valor, regra, caminho);
    default:
      return null;
  }
}

function conferirObjeto(valor: unknown, regra: Regra, caminho: string): string | null {
  if (!objeto(valor)) return falha(caminho, 'precisa ser objeto');
  const campos = regra.properties ?? {};
  for (const chave of Object.keys(valor)) {
    if (!Object.hasOwn(campos, chave)) return falha(caminho, `campo desconhecido "${chave}"`);
    const erro = conferir(valor[chave], campos[chave] as Regra, `${caminho}.${chave}`);
    if (erro) return erro;
  }
  for (const chave of regra.required ?? []) {
    if (!Object.hasOwn(valor, chave)) return falha(caminho, `${chave} é obrigatório`);
  }
  return null;
}

function conferirNumero(valor: unknown, regra: Regra, caminho: string): string | null {
  const { minimum, maximum, exclusiveMinimum } = regra;
  const valido =
    typeof valor === 'number' &&
    Number.isFinite(valor) &&
    (minimum === undefined || valor >= minimum) &&
    (maximum === undefined || valor <= maximum) &&
    (exclusiveMinimum === undefined || valor > exclusiveMinimum);
  return valido ? null : falha(caminho, 'número fora dos limites');
}

function conferirTexto(valor: unknown, regra: Regra, caminho: string): string | null {
  if (typeof valor !== 'string') return falha(caminho, 'precisa ser texto');
  const tamanho = [...valor].length;
  if (
    (regra.minLength !== undefined && tamanho < regra.minLength) ||
    (regra.maxLength !== undefined && tamanho > regra.maxLength)
  ) {
    return falha(caminho, 'comprimento inválido');
  }
  if (regra.pattern && !new RegExp(regra.pattern).test(valor)) return falha(caminho, 'formato inválido');
  return null;
}

function conferirLista(valor: unknown, regra: Regra, caminho: string): string | null {
  if (!Array.isArray(valor)) return falha(caminho, 'precisa ser lista');
  if (regra.maxItems !== undefined && valor.length > regra.maxItems)
    return falha(caminho, 'quantidade acima do limite');
  for (const [indice, item] of valor.entries()) {
    const erro = conferir(item, regra.items as Regra, `${caminho}[${indice}]`);
    if (erro) return erro;
  }
  return null;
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
