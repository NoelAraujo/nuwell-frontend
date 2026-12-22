import type { Group, Vector3 } from 'three';
import { T } from '../three.js';
import { EFEITOS_DE_FLUXO, type EfeitoDeFluxo, type MarcaCena } from '../tipos.ts';
import { FITA_FRAG, FITA_VERT, PONTOS_FRAG, PONTOS_VERT } from './fluxosShaders.ts';

export type MarcaFluxo = Extract<MarcaCena, { type: 'flow' }>;

export interface EstadoDoFluxo {
  /** Escala do mundo da cena (pixels por unidade da cena). */
  escala: number;
  /** Pixels do desenho por pixel de layout. */
  razao: number;
  reduzido: boolean;
}

export interface FluxoVivo {
  /** Posiciona o fluxo entre as âncoras (mundo) e o avança. `null`: some. Devolve true enquanto anima. */
  atualizar(a: Vector3 | null, b: Vector3 | null, ms: number, estado: EstadoDoFluxo): boolean;
}

const ORDEM_DE_DESENHO = 39;
/** Aproxima o fluxo de quem olha, para as âncoras na superfície de uma peça não o cortarem. */
const AVANCO_NO_MUNDO = 10;
const TEMPO_PARADO = 1.8;
const RAIO_POR_LARGURA = 0.55;
const SEGMENTOS_DA_FITA = 64;
const PONTOS_DO_COMETA = 28;
const EFEITO_DA_FITA: Partial<Record<EfeitoDeFluxo, number>> = { caminho: 0, cachoeira: 1 };
/** Partículas por efeito com densidade 100. */
const BASE_DO_EFEITO: Record<EfeitoDeFluxo, number> = {
  caminho: 4,
  cachoeira: 200,
  chuva: 115,
  bolhas: 38,
  brasas: 96,
  cometas: 6,
  vortice: 154,
  particulas: 60,
  pulsos: 4,
};

const semente = (i: number) => Math.abs(Math.sin(i * 121.345 + 2) * 12841.67) % 1;

interface Atributos {
  semente: number[];
  indice: number[];
  total: number[];
  tipo: number[];
}
function ponto(a: Atributos, indice: number, total: number, tipo = 0) {
  const n = a.indice.length;
  a.semente.push(semente(n * 4), semente(n * 4 + 1), semente(n * 4 + 2), semente(n * 4 + 3));
  a.indice.push(indice);
  a.total.push(total);
  a.tipo.push(tipo);
}

function atributosDe(efeito: EfeitoDeFluxo, densidade: number): Atributos {
  const a: Atributos = { semente: [], indice: [], total: [], tipo: [] };
  const n = Math.max(1, Math.ceil((densidade / 100) * BASE_DO_EFEITO[efeito]));
  if (efeito === 'caminho') {
    for (let i = 0; i < n; i++) ponto(a, i, n);
    for (const fim of [-1, -2, -3, -4]) ponto(a, fim, n);
  } else if (efeito === 'cachoeira') {
    ponto(a, 0, 1, 2);
    for (let i = 0; i < 4; i++) ponto(a, i, 4, 1);
    for (let i = 0; i < n; i++) ponto(a, i, n);
  } else if (efeito === 'cometas') {
    for (let i = 0; i < n; i++) for (let k = 0; k < PONTOS_DO_COMETA; k++) ponto(a, i, n, k);
  } else for (let i = 0; i < n; i++) ponto(a, i, n);
  return a;
}

function geometriaDePontos(efeito: EfeitoDeFluxo, densidade: number) {
  const a = atributosDe(efeito, densidade);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(a.indice.length * 3), 3));
  g.setAttribute('aSeed', new T.Float32BufferAttribute(a.semente, 4));
  g.setAttribute('aIdx', new T.Float32BufferAttribute(a.indice, 1));
  g.setAttribute('aN', new T.Float32BufferAttribute(a.total, 1));
  g.setAttribute('aK', new T.Float32BufferAttribute(a.tipo, 1));
  return g;
}

function geometriaDaFita() {
  const g = new T.BufferGeometry();
  const t: number[] = [];
  const lado: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= SEGMENTOS_DA_FITA; i++) {
    t.push(i / SEGMENTOS_DA_FITA, i / SEGMENTOS_DA_FITA);
    lado.push(-1, 1);
    if (i) indices.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
  }
  g.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(t.length * 3), 3));
  g.setAttribute('aT', new T.Float32BufferAttribute(t, 1));
  g.setAttribute('aLado', new T.Float32BufferAttribute(lado, 1));
  g.setIndex(indices);
  return g;
}

const ESPUMA = new T.Color('#ebffff');
function uniformesComuns(cor: InstanceType<typeof T.Color>) {
  return {
    uA: { value: new T.Vector3() },
    uB: { value: new T.Vector3() },
    uU: { value: new T.Vector3(1, 0, 0) },
    uBend: { value: new T.Vector3() },
    uCor: { value: cor },
    uEspuma: { value: ESPUMA },
    uBias: { value: AVANCO_NO_MUNDO },
    uT: { value: 0 },
  };
}
function materialDosPontos(cor: InstanceType<typeof T.Color>, efeito: number) {
  return new T.ShaderMaterial({
    vertexShader: PONTOS_VERT,
    fragmentShader: PONTOS_FRAG,
    uniforms: {
      ...uniformesComuns(cor),
      uV: { value: new T.Vector3(0, 1, 0) },
      uR: { value: 40 },
      uEscala: { value: 1 },
      uRazao: { value: 1 },
      uEfeito: { value: efeito },
    },
    transparent: true,
    depthWrite: false,
  });
}
function materialDaFita(cor: InstanceType<typeof T.Color>, modo: number) {
  return new T.ShaderMaterial({
    vertexShader: FITA_VERT,
    fragmentShader: FITA_FRAG,
    uniforms: { ...uniformesComuns(cor), uLarg: { value: 6 }, uModo: { value: modo } },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
  });
}

interface Faixa {
  pontos: InstanceType<typeof T.Points>;
  fita: InstanceType<typeof T.Mesh> | null;
}

/** Um fluxo animado: uma nuvem de pontos (e, no caminho e na cachoeira, uma fita) calculada na placa de vídeo. */
export function criarFluxo(rig: Group, marca: MarcaFluxo): FluxoVivo {
  const { efeito } = marca;
  const cor = new T.Color(marca.color);
  const numero = EFEITOS_DE_FLUXO.indexOf(efeito);
  const modoDaFita = EFEITO_DA_FITA[efeito];
  const geometriaPontos = geometriaDePontos(efeito, marca.densidade);
  const geometriaFita = modoDaFita === undefined ? null : geometriaDaFita();
  const faixas: Faixa[] = [];
  const sentidos = marca.idaEVolta ? 2 : 1;
  for (let s = 0; s < sentidos; s++) {
    const pontos = new T.Points(geometriaPontos, materialDosPontos(cor, numero));
    // Só o caminho tem uma fita por sentido: a cachoeira de volta seria um segundo lençol sobre o primeiro.
    const fita =
      geometriaFita && (s === 0 || efeito === 'caminho')
        ? new T.Mesh(geometriaFita, materialDaFita(cor, modoDaFita!))
        : null;
    for (const no of [fita, pontos]) {
      if (!no) continue;
      no.frustumCulled = false;
      no.renderOrder = ORDEM_DE_DESENHO + (no === pontos ? 1 : 0);
      rig.add(no);
    }
    faixas.push({ pontos, fita });
  }

  const dir = new T.Vector3();
  const lado = new T.Vector3();
  const fundo = new T.Vector3();
  const olhar = new T.Vector3(0, 0, 1);

  function orientar(origem: Vector3, destino: Vector3, uniformes: Record<string, { value: unknown }>, raio: number) {
    dir.subVectors(destino, origem);
    lado.crossVectors(dir, olhar);
    if (lado.lengthSq() < 1e-6 * Math.max(1, dir.lengthSq())) lado.set(1, 0, 0);
    lado.normalize();
    fundo.crossVectors(dir, lado).normalize();
    (uniformes.uA!.value as Vector3).copy(origem);
    (uniformes.uB!.value as Vector3).copy(destino);
    (uniformes.uU!.value as Vector3).copy(lado);
    (uniformes.uBend!.value as Vector3).copy(lado).multiplyScalar(raio * 1.2);
    (uniformes.uV as { value: Vector3 } | undefined)?.value.copy(fundo);
  }

  return {
    atualizar(a, b, ms, { escala, razao, reduzido }) {
      const visivel = !!a && !!b && a.distanceToSquared(b) > 25;
      const t = ((reduzido ? TEMPO_PARADO : ms / 1000) * marca.velocidade) / 5;
      const raio = Math.max(2, marca.largura * escala * RAIO_POR_LARGURA);
      faixas.forEach(({ pontos, fita }, i) => {
        pontos.visible = visivel;
        if (fita) fita.visible = visivel;
        if (!visivel) return;
        const [de, para] = i ? [b!, a!] : [a!, b!];
        for (const no of [fita, pontos]) {
          if (!no) continue;
          const u = (no.material as InstanceType<typeof T.ShaderMaterial>).uniforms as Record<
            string,
            { value: unknown }
          >;
          orientar(de, para, u, raio);
          u.uT!.value = t;
          if (no === pontos) {
            u.uR!.value = raio;
            u.uEscala!.value = escala;
            u.uRazao!.value = razao;
          } else u.uLarg!.value = efeito === 'caminho' ? 6 : raio * 2;
        }
      });
      return visivel && !reduzido;
    },
  };
}
