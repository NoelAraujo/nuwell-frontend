import type { Group } from 'three';
import { T } from '../three.js';
import { itemOf, valuesOf } from '../catalog/registro.js';
import { mountItem, type PecaMontada } from '../catalog/mount.js';
import type { CenaMotor, ObjetoCena } from '../tipos.ts';
import { liberarArvore } from './liberar.ts';

/** Quanto a montagem pode ocupar o quadro antes de ceder a vez ao navegador. */
const ORCAMENTO_MS = 10;

export interface OpcoesMontagem {
  cancelado: () => boolean;
  /** Devolve o controle ao navegador (entrada, pintura) e volta depois. */
  ceder: () => Promise<void>;
}

export interface Pecas {
  /** Um grupo por peça; `userData.item` guarda a peça do catálogo e `userData.id` o id. */
  solids: Map<string, Group>;
  objetos: Map<string, ObjetoCena>;
  montar(objetos: ObjetoCena[], opcoes: OpcoesMontagem): Promise<void>;
  /** Avança as animações (segundos). Devolve true se alguma peça se moveu. */
  animar(agora: number): boolean;
  /** Refaz uma peça depois de mudar seus parâmetros. */
  refazer(id: string): void;
  limpar(): void;
}

/** Velocidade da peça que gira sozinha (rad/s). */
const VELOCIDADE_DO_GIRO = 0.7;
const menosMovimento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Baixa os modelos que as peças usam em qualquer etapa. Devolve null se nada falta, e a cena pode ser montada já. */
export function prepararPecas({ objetos, etapas }: CenaMotor): Promise<unknown> | null {
  const esperas = objetos.flatMap((o) =>
    [o.params, ...etapas.map((e) => e.params?.[o.id])].map(
      (params) => params && itemOf(o)?.prepare?.(valuesOf({ ...o, params })),
    ),
  );
  const faltam = esperas.filter((espera) => !!espera);
  return faltam.length ? Promise.all(faltam) : null;
}

/** As peças de uma cena, num grupo. Cada instância tem os seus relógios: os ids se repetem entre cenas. */
export function criarPecas(grupo: Group): Pecas {
  const solids = new Map<string, Group>();
  const objetos = new Map<string, ObjetoCena>();
  const relogios = new Map<string, number>();
  const camada = { visible: true };

  function posicionar(o: ObjetoCena) {
    const holder = solids.get(o.id);
    if (!holder) return;
    holder.visible = !o.hidden;
    holder.scale.setScalar(o.size3);
    holder.rotation.set((o.lean * Math.PI) / 180, ((o.bank ?? 0) * Math.PI) / 180, (-o.turn * Math.PI) / 180, 'ZXY');
    holder.position.set(o.x, -o.y, o.lift);
  }

  function adicionar(o: ObjetoCena) {
    const holder = new T.Group();
    const rotor = new T.Group();
    holder.add(rotor);
    holder.userData.id = o.id;
    // Formato que `aplicarFoco` espera: a mesa nunca fica esmaecida.
    holder.userData.pick = { o };
    holder.userData.item = mountItem(rotor, o, camada, relogios);
    grupo.add(holder);
    solids.set(o.id, holder);
    objetos.set(o.id, o);
    posicionar(o);
  }

  return {
    solids,
    objetos,
    async montar(lista, { cancelado, ceder }) {
      let inicio = performance.now();
      for (const o of lista) {
        if (!itemOf(o)) {
          console.warn(`cena 3D: peça desconhecida "${o.fixture}"`);
          continue;
        }
        adicionar(o);
        if (performance.now() - inicio < ORCAMENTO_MS) continue;
        await ceder();
        if (cancelado()) return;
        inicio = performance.now();
      }
    },
    animar(agora) {
      let moveu = false;
      const parado = menosMovimento();
      for (const [id, holder] of solids) {
        if ((holder.userData.item as PecaMontada).tick(agora)) moveu = true;
        if (objetos.get(id)?.spin) moveu = girarSozinha(holder, agora, parado) || moveu;
      }
      return moveu;
    },
    refazer(id) {
      (solids.get(id)?.userData.item as PecaMontada | undefined)?.refresh();
    },
    limpar() {
      liberarArvore(grupo);
      grupo.clear();
      solids.clear();
      objetos.clear();
      relogios.clear();
    },
  };
}

/** Gira só o rotor (primeiro filho): lugar, giro e inclinação da peça não mudam. */
function girarSozinha(holder: Group, agora: number, parado: boolean): boolean {
  const rotor = holder.children[0];
  if (!rotor || !holder.visible) return false;
  rotor.rotation.z = parado ? 0 : -agora * VELOCIDADE_DO_GIRO;
  return !parado;
}
