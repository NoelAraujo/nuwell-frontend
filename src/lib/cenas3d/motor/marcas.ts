import type { BufferGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, Vector3 } from 'three';
import { T, vec } from '../three.js';
import { EFEITOS_DE_FLUXO, type AncoraCena, type MarcaCena } from '../tipos.ts';
import { liberarArvore } from './liberar.ts';
import { projetar } from './enquadramento.ts';
import { criarFluxo, type FluxoVivo, type MarcaFluxo } from './fluxos.ts';
import { criarRealce, type Realce } from './realce.ts';
import './marcas.css';

type MarcaPin = Extract<MarcaCena, { type: 'pin' }>;
type MarcaFeixe = Extract<MarcaCena, { type: 'beam' }>;
type Malha = Mesh<BufferGeometry, MeshBasicMaterial>;

interface Pin {
  indice: number;
  marca: MarcaPin;
  cartao: HTMLDivElement;
  guia: HTMLElement;
  /** Onde o cartão está agora (null: fora do enquadramento ou de outra etapa). */
  pos: PosicaoPin | null;
}
interface Feixe {
  indice: number;
  marca: MarcaFeixe;
  pontos: Malha[];
  raios: Malha[][];
  pulso: Malha;
}
interface Fluxo {
  indice: number;
  marca: MarcaFluxo;
  vivo: FluxoVivo;
  caminho: Vector3[];
}
interface PosicaoPin {
  x: number;
  y: number;
  esquerda: number;
  topo: number;
}

export interface EstadoDoPalco {
  largura: number;
  altura: number;
  etapa: number;
  /** Ampliação da cena em relação ao palco em que os pins foram posicionados. */
  ampliacao: number;
  /** Sem pulso animado. */
  reduzido: boolean;
  /** Escala do mundo da cena e pixels do desenho por pixel de layout: o tamanho dos fluxos acompanha. */
  escala: number;
  razao: number;
}

export interface Marcas {
  reconstruir(marcas: MarcaCena[]): void;
  /** Posiciona pins, feixes e fluxos. Devolve true enquanto algum deles estiver animado. */
  pintar(ms: number, estado: EstadoDoPalco): boolean;
  /** Desenha os pins visíveis num canvas 2D do tamanho do palco. */
  desenhar(ctx: CanvasRenderingContext2D, estado: EstadoDoPalco): void;
  /** Marcas (pelo índice em `reconstruir`) sob o ponto, em pixels de layout do palco. Pins primeiro. */
  acertar(x: number, y: number, estado: EstadoDoPalco): number[];
  /** Realce das marcas escolhidas. */
  destacar(indices: number[]): void;
  liberar(): void;
}

const ESPESSURAS = [1, 3, 6];
const OPACIDADES = [1, 0.23, 0.075];
const VOLTA_DO_PULSO_MS = 2400;
/** Distância (px) do cursor ao ponto de um pin, ou a um feixe ou fluxo, para contar como acerto. */
const TOLERANCIA_DO_PIN = 6;
const TOLERANCIA_DO_TRAJETO = 8;
/** Letra dos pins (px): acompanha a cena, sem ficar ilegível num bloco pequeno nem enorme num grande. */
const letraDoPin = (ampliacao: number) => Math.max(13, Math.min(28, 14 * ampliacao));

function distanciaAoSegmento(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const comprimento = dx * dx + dy * dy;
  const t = comprimento ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / comprimento)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function malha(rig: Group, geometria: BufferGeometry, cor: string | number, opacidade = 1) {
  const m = new T.Mesh(
    geometria,
    new T.MeshBasicMaterial({ color: cor, transparent: true, opacity: opacidade, depthWrite: false }),
  );
  m.renderOrder = 40;
  rig.add(m);
  return m as Malha;
}

function criarFeixe(rig: Group, marca: MarcaFeixe, indice: number): Feixe {
  const pontos = marca.anchors.map(() => malha(rig, new T.SphereGeometry(3, 14, 10), marca.color));
  const raios = marca.anchors
    .slice(1)
    .map(() => ESPESSURAS.map((r, i) => malha(rig, new T.CylinderGeometry(r, r, 1, 10), marca.color, OPACIDADES[i])));
  const pulso = malha(rig, new T.SphereGeometry(2.7, 12, 10), 0xffffff);
  pulso.renderOrder = 41;
  return { indice, marca, pontos, raios, pulso };
}

/** Pins (cartões HTML sobre o canvas), feixes e fluxos (objetos na cena) ancorados nas peças. */
export function criarMarcas(
  scene: Scene,
  camera: PerspectiveCamera,
  solids: () => Map<string, Group>,
  camadaPins: HTMLElement,
): Marcas {
  const rig = new T.Group();
  scene.add(rig);
  let pins: Pin[] = [];
  let feixes: Feixe[] = [];
  let fluxos: Fluxo[] = [];
  let marcasAtuais: MarcaCena[] = [];
  let indicesRealcados: number[] = [];
  const realce: Realce = criarRealce(scene, (indice) => marcasAtuais[indice]?.anchors.map((a) => ponto(a)) ?? []);

  function ponto({ object, point }: AncoraCena, saida = new T.Vector3()): Vector3 | null {
    const no = solids().get(object)?.children[0];
    if (!no) return null;
    for (let p = no.parent; p; p = p.parent) if (!p.visible) return null;
    return no.localToWorld(saida.set(...point));
  }
  const caminho = (marca: MarcaCena) => marca.anchors.map((a) => ponto(a));
  const noEtapa = (marca: MarcaPin, etapa: number) => !marca.steps || marca.steps.includes(etapa);

  /** O cartão fica a `dx, dy` do ponto, dentro do palco. Fora do enquadramento, some. */
  function posicionar(
    marca: MarcaPin,
    p: Vector3,
    { largura, altura, ampliacao }: EstadoDoPalco,
    cartao: [number, number],
  ): PosicaoPin | null {
    const { x, y, visivel } = projetar(camera, p, largura, altura);
    if (!visivel || x < 12 || x > largura - 12 || y < 12 || y > altura - 12) return null;
    const [w, h] = cartao;
    const margem = Math.min(largura / 2 - 8, w / 2 + 10);
    return {
      x,
      y,
      esquerda: Math.max(margem, Math.min(largura - margem, x + marca.dx * ampliacao)),
      topo: Math.max(h / 2 + 8, Math.min(altura - h / 2 - 8, y + marca.dy * ampliacao)),
    };
  }

  function pintarPin(pin: Pin, estado: EstadoDoPalco) {
    const { marca, cartao, guia } = pin;
    const ancora = caminho(marca)[0];
    const pos =
      ancora &&
      noEtapa(marca, estado.etapa) &&
      posicionar(marca, ancora, estado, [cartao.offsetWidth || 120, cartao.offsetHeight || 36]);
    pin.pos = pos || null;
    cartao.hidden = guia.hidden = !pos;
    if (!pos) return;
    cartao.style.cssText = `left:${pos.esquerda}px;top:${pos.topo}px;--pin:${marca.color}`;
    const dx = pos.esquerda - pos.x;
    const dy = pos.topo - pos.y;
    guia.style.cssText = `left:${pos.x}px;top:${pos.y}px;width:${Math.hypot(dx, dy)}px;transform:rotate(${Math.atan2(dy, dx)}rad);--pin:${marca.color}`;
  }

  function pintarFeixe({ marca, pontos, raios, pulso }: Feixe, { reduzido }: EstadoDoPalco, ms: number): boolean {
    const trajeto = caminho(marca);
    const visivel = trajeto.every(Boolean);
    for (const no of [...pontos, ...raios.flat(), pulso]) no.visible = visivel;
    if (!visivel) return false;
    const pontosMundo = trajeto as Vector3[];
    const distancias: number[] = [];
    pontos.forEach((no, i) => {
      no.position.copy(pontosMundo[i]!);
      if (!i) return;
      const d = pontosMundo[i]!.clone().sub(pontosMundo[i - 1]!);
      const comprimento = d.length();
      const direcao = d.normalize();
      distancias.push(comprimento);
      for (const raio of raios[i - 1]!) {
        raio.position.lerpVectors(pontosMundo[i - 1]!, pontosMundo[i]!, 0.5);
        raio.scale.y = comprimento;
        raio.quaternion.setFromUnitVectors(vec(0, 1, 0), direcao);
      }
    });
    const total = distancias.reduce((soma, d) => soma + d, 0);
    pulso.visible = marca.animate && total > 0 && !reduzido;
    if (!pulso.visible) return false;
    let s = ((ms / VOLTA_DO_PULSO_MS) % 1) * total;
    for (const [k, d] of distancias.entries()) {
      if (s < d) {
        pulso.position.lerpVectors(pontosMundo[k]!, pontosMundo[k + 1]!, s / d);
        break;
      }
      s -= d;
    }
    return true;
  }

  function pintarFluxo({ marca, vivo, caminho: pontos }: Fluxo, estado: EstadoDoPalco, ms: number): boolean {
    const [primeira, segunda] = marca.anchors;
    const a = primeira && ponto(primeira, pontos[0]);
    const b = segunda && ponto(segunda, pontos[1]);
    return vivo.atualizar(a || null, b || null, ms, estado);
  }

  function limpar() {
    liberarArvore(rig);
    rig.clear();
    camadaPins.replaceChildren();
    pins = [];
    feixes = [];
    fluxos = [];
    realce.limpar();
  }

  function acertaPin({ pos, cartao }: Pin, x: number, y: number) {
    if (!pos) return false;
    const [w, h] = [cartao.offsetWidth, cartao.offsetHeight];
    const dentro = Math.abs(x - pos.esquerda) <= w / 2 && Math.abs(y - pos.topo) <= h / 2;
    return dentro || Math.hypot(x - pos.x, y - pos.y) <= TOLERANCIA_DO_PIN;
  }
  function menorDistancia(marca: MarcaCena, x: number, y: number, { largura, altura }: EstadoDoPalco) {
    const trajeto = caminho(marca);
    if (!trajeto.every(Boolean)) return Infinity;
    const telas = (trajeto as Vector3[]).map((p) => projetar(camera, p, largura, altura));
    let menor = Infinity;
    for (let i = 1; i < telas.length; i++)
      menor = Math.min(menor, distanciaAoSegmento(x, y, telas[i - 1]!.x, telas[i - 1]!.y, telas[i]!.x, telas[i]!.y));
    return menor;
  }

  return {
    reconstruir(marcas) {
      limpar();
      marcasAtuais = marcas;
      marcas.forEach((marca, indice) => {
        if (marca.type === 'beam') {
          feixes.push(criarFeixe(rig, marca, indice));
          return;
        }
        if (marca.type === 'flow' && (EFEITOS_DE_FLUXO as readonly string[]).includes(marca.efeito)) {
          fluxos.push({ indice, marca, vivo: criarFluxo(rig, marca), caminho: [vec(0, 0, 0), vec(0, 0, 0)] });
          return;
        }
        if (marca.type !== 'pin') return;
        const guia = document.createElement('i');
        const cartao = document.createElement('div');
        guia.className = 'cena3d-guia';
        cartao.className = 'cena3d-pin';
        cartao.textContent = marca.text || 'Anotação';
        guia.hidden = cartao.hidden = true;
        camadaPins.append(guia, cartao);
        pins.push({ indice, marca, cartao, guia, pos: null });
      });
      this.destacar(indicesRealcados);
    },
    pintar(ms, estado) {
      camadaPins.style.setProperty('--letra-do-pin', `${letraDoPin(estado.ampliacao)}px`);
      for (const pin of pins) pintarPin(pin, estado);
      let animando = false;
      for (const feixe of feixes) if (pintarFeixe(feixe, estado, ms)) animando = true;
      for (const fluxo of fluxos) if (pintarFluxo(fluxo, estado, ms)) animando = true;
      realce.acompanhar();
      return animando;
    },
    acertar(x, y, estado) {
      const dosPins = pins.filter((pin) => acertaPin(pin, x, y)).map((pin) => pin.indice);
      const dosTrajetos = [...feixes, ...fluxos]
        .map(({ indice, marca }) => ({ indice, d: menorDistancia(marca, x, y, estado) }))
        .filter(({ d }) => d <= TOLERANCIA_DO_TRAJETO)
        .sort((a, b) => a.d - b.d)
        .map(({ indice }) => indice);
      return [...dosPins, ...dosTrajetos];
    },
    destacar(indices) {
      indicesRealcados = indices;
      const escolhidos = new Set(indices);
      for (const pin of pins) pin.cartao.classList.toggle('cena3d-pin--destacado', escolhidos.has(pin.indice));
      realce.definir([...feixes, ...fluxos].map((m) => m.indice).filter((i) => escolhidos.has(i)));
    },
    desenhar(ctx, estado) {
      const fonte = letraDoPin(estado.ampliacao);
      ctx.font = `600 ${fonte}px system-ui, sans-serif`;
      ctx.textBaseline = 'middle';
      for (const { marca, cartao } of pins) {
        const ancora = caminho(marca)[0];
        const linhas = quebrarLinhas(ctx, cartao.textContent ?? '', fonte * (LARGURA_DO_PIN_EM - 2));
        const w = Math.max(...linhas.map((l) => ctx.measureText(l).width)) + fonte * 2;
        const h = fonte * (0.8 + 1.3 * linhas.length);
        const pos = ancora && noEtapa(marca, estado.etapa) && posicionar(marca, ancora, estado, [w, h]);
        if (pos) desenharPin(ctx, marca, linhas, pos, [w, h], fonte);
      }
    },
    liberar() {
      limpar();
      realce.liberar();
      rig.removeFromParent();
    },
  };
}

/** Mesma largura máxima de `.cena3d-pin` em marcas.css. */
const LARGURA_DO_PIN_EM = 18;
function quebrarLinhas(ctx: CanvasRenderingContext2D, texto: string, maximo: number): string[] {
  const linhas: string[] = [];
  for (const palavra of texto.split(' ')) {
    const junta = linhas.length ? `${linhas.at(-1)} ${palavra}` : palavra;
    if (linhas.length && ctx.measureText(junta).width <= maximo) linhas[linhas.length - 1] = junta;
    else linhas.push(palavra);
  }
  return linhas;
}

function desenharPin(
  ctx: CanvasRenderingContext2D,
  marca: MarcaPin,
  linhas: string[],
  { x, y, esquerda, topo }: PosicaoPin,
  [w, h]: [number, number],
  fonte: number,
) {
  ctx.strokeStyle = marca.color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(esquerda, topo);
  ctx.stroke();
  ctx.fillStyle = marca.color;
  ctx.beginPath();
  ctx.arc(x, y, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#c9d1e4';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(esquerda - w / 2, topo - h / 2, w, h, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = marca.color;
  ctx.beginPath();
  ctx.arc(esquerda - w / 2 + fonte * 0.8, topo, fonte * 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1c2540';
  linhas.forEach((linha, i) => {
    ctx.fillText(linha, esquerda - w / 2 + fonte * 1.4, topo + (i - (linhas.length - 1) / 2) * fonte * 1.3);
  });
}
