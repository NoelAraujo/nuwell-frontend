import { itemOf } from '../../cenas3d/catalog/registro.js';
import { montagemDoMotor } from '../../cenas3d/montagem.ts';
import type { CenaMotor, EtapaMotor, MarcaCena, MontagemCena, ObjetoCena } from '../../cenas3d/tipos.ts';

// Conversão entre a cena do bloco e a cena do editor de formas 3D (mockups/formas-3d), que é um superconjunto:
// camadas, gráficos, trajetórias etc. O que o slide ainda não desenha é listado em `foraDoSlide`.
// As disciplinas das peças precisam estar carregadas.

interface CamadaDoEstudio {
  name?: string;
  items?: unknown[];
  objects?: (ObjetoCena & Record<string, unknown>)[];
  marks?: MarcaCena[];
  visible?: boolean;
  base?: boolean;
  [campo: string]: unknown;
}
interface QuadroDoEstudio extends EtapaMotor {
  initial?: number[];
  appearances?: Record<string, unknown>;
}
export interface CenaDoEstudio {
  layers: CamadaDoEstudio[];
  index: number;
  steps: { frames: QuadroDoEstudio[]; current: number; duration?: number };
}

/** A cena do bloco no formato que o editor abre: uma camada, sem folha nem desenho próprios. */
export function cenaDoEstudio(
  { objetos, marcas, etapas }: CenaMotor,
  { titulo, etapa, transicao }: { titulo: string; etapa: number; transicao: number },
): CenaDoEstudio {
  return {
    layers: [
      {
        name: titulo,
        scene: titulo,
        items: [],
        visible: true,
        base: false,
        objects: objetos as CamadaDoEstudio['objects'],
        marks: marcas,
      },
    ],
    index: 0,
    steps: {
      frames: etapas.map((e) => ({ ...e, values: e.values.slice(), initial: e.values.slice() })),
      current: Math.max(0, Math.min(etapa, etapas.length - 1)),
      duration: transicao,
    },
  };
}

const CAMPOS_DA_PECA = new Set(
  'kind,id,name,fixture,color,x,y,lift,size3,turn,lean,bank,spin,params,hidden,locked,desenho,imagem,material'.split(
    ',',
  ),
);

/** Valor que muda algo na tela (o editor cria campos zerados em objetos intocados). */
const usado = (valor: unknown) =>
  Array.isArray(valor) ? valor.length > 0 : !!valor && (typeof valor !== 'object' || Object.keys(valor).length > 0);

function efeitosDaPeca(o: Record<string, unknown>): boolean {
  return Object.entries(o).some(
    ([campo, valor]) => !CAMPOS_DA_PECA.has(campo) && usado(valor) && !(campo === 'alpha' && valor === 100),
  );
}

const temFolha = (l: CamadaDoEstudio) => l.visible !== false && (!!l.base || (!!l.fill && l.fill !== 'none'));
const temConteudo = (l: CamadaDoEstudio) =>
  usado(l.objects) || usado(l.marks) || usado(l.items) || !!l.motion || !!l.plot || temFolha(l);

const arredondar = (n = 0) => Math.round(n * 1000) / 1000 || 0;

export function doEstudio({ layers, steps }: CenaDoEstudio): {
  montagem: MontagemCena;
  transicao: number;
  foraDoSlide: string[];
} {
  const fora = new Set<string>();
  const camadas = layers.filter(temConteudo);
  if (camadas.filter((l) => usado(l.objects) || usado(l.marks)).length > 1) fora.add('a separação em camadas');
  const objetos: ObjetoCena[] = [];
  const marcas: MarcaCena[] = [];
  for (const l of camadas) {
    if (usado(l.items)) fora.add('desenhos feitos na folha da camada');
    if (l.motion) fora.add('trajetórias');
    if (l.plot) fora.add('gráficos 3D por código');
    if (temFolha(l)) fora.add('o fundo das camadas');
    if (l.target != null && l.target !== '') fora.add('fluxos entre camadas');
    if (l.pitch || l.roll) fora.add('a inclinação das camadas');
    for (const o of l.objects ?? []) {
      if (o.model || !itemOf(o)) {
        fora.add('sólidos básicos e modelos importados');
        continue;
      }
      if (efeitosDaPeca(o)) fora.add('efeitos aplicados a peças');
      objetos.push(l.visible === false ? { ...o, hidden: true } : o);
    }
    for (const m of l.marks ?? []) {
      if (m.anchors.some((a) => (a as { part?: unknown }).part != null || !objetos.some((o) => o.id === a.object)))
        fora.add('marcações presas fora das peças');
      else marcas.push(m);
    }
  }
  const n = layers.length;
  const etapas = steps.frames.map((f): EtapaMotor => {
    if (usado(f.appearances)) fora.add('efeitos gravados nas etapas');
    const [, giro = 0, inclinacao = 0, zoom = 100] = f.values;
    // Depois das profundidades (uma por camada) vêm o giro lateral e o deslocamento.
    const [lateral, panX, panY] = [f.values[4 + n], f.values[5 + n], f.values[6 + n]].map(arredondar);
    return {
      ...f,
      values: [0, arredondar(giro), arredondar(inclinacao), arredondar(zoom), 0, lateral!, panX!, panY!],
    };
  });
  return {
    montagem: montagemDoMotor({ objetos, marcas, etapas }),
    transicao: Math.max(0, Math.min(5000, Math.round(steps.duration ?? 1050))),
    foraDoSlide: [...fora],
  };
}
