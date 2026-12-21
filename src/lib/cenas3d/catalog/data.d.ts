import type {
  DefinicaoCena,
  EtapaMotor,
  ItemDesenho,
  MarcaCena,
  ObjetoCena,
  ParametroPeca,
  Valores,
  ValorParametro,
} from '../tipos';

export interface OpcoesPeca {
  x?: number;
  y?: number;
  lift?: number;
  size?: number;
  turn?: number;
  name?: string;
  params?: Valores;
  locked?: boolean;
  color?: string;
  desenho?: ItemDesenho[];
  /** Endereço da imagem de fundo de uma camada, já pronto em ../imagens.js. */
  imagem?: string;
}
export function makeItem(id: string, opcoes?: OpcoesPeca): ObjetoCena;
export function fillStepParams(frames: EtapaMotor[], objects: ObjetoCena[]): void;
export function parseValue(p: ParametroPeca, bruto: unknown): ValorParametro;
export function sceneData(cena: DefinicaoCena): {
  layers: { objects: ObjetoCena[]; marks: MarcaCena[] }[];
  steps: { frames: EtapaMotor[] };
};
