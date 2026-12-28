import { DISCIPLINA_DO_PREFIXO } from '../../cenas3d/prefixos.ts';
import { EFEITOS_DE_FLUXO } from '../../cenas3d/tipos.ts';

const prefixos = Object.keys(DISCIPLINA_DO_PREFIXO).join('|');
const idCatalogo = { type: 'string', maxLength: 64, pattern: `^(?:${prefixos})-[a-z0-9-]+$` };
const idPeca = { type: 'string', maxLength: 32, pattern: '^[a-z][a-z0-9-]*$' };
const texto = (maxLength: number) => ({ type: 'string', maxLength });
const numero = (minimum: number, maximum: number) => ({ type: 'number', minimum, maximum });
const cor = { type: 'string', pattern: '^#(?:[a-fA-F0-9]{3}|[a-fA-F0-9]{6})$' };
const logico = { type: 'boolean' };
const etapaIndice = { type: 'integer', minimum: 0, maximum: 39 };
const objeto = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: 'object',
  additionalProperties: false,
  required,
  properties,
});
/** Mapa de chaves livres; os valores são conferidos contra o catálogo em ./modelo.ts. */
const mapa = { type: 'object', additionalProperties: true };

const itemDesenho = objeto(
  {
    tipo: { enum: ['retangulo', 'elipse', 'triangulo', 'traco', 'texto'] },
    x: numero(-400, 800),
    y: numero(-400, 800),
    w: numero(1, 800),
    h: numero(1, 800),
    cor,
    texto: texto(120),
    pontos: { type: 'array', maxItems: 800, items: numero(-1, 2) },
    opacidade: numero(0, 100),
    organico: numero(0, 100),
    suave: numero(0, 20),
  },
  ['tipo', 'x', 'y', 'w', 'h', 'cor'],
);
const peca = objeto(
  {
    id: idPeca,
    peca: idCatalogo,
    nome: texto(60),
    cor,
    x: numero(-600, 600),
    y: numero(-600, 600),
    altura: numero(-250, 500),
    tamanho: numero(8, 500),
    giro: numero(-360, 360),
    inclinaX: numero(-180, 180),
    inclinaY: numero(-180, 180),
    girando: logico,
    oculta: logico,
    travada: logico,
    params: mapa,
    desenho: { type: 'array', maxItems: 80, items: itemDesenho },
    imagem: {
      type: 'string',
      maxLength: 120,
      pattern: '^[a-zA-Z0-9][a-zA-Z0-9._-]*[.](?:png|jpe?g|webp|gif|svg|avif)$',
    },
  },
  ['id', 'peca', 'x', 'y'],
);
const ancora = objeto({ peca: idPeca, ponto: { type: 'array', maxItems: 3, items: numero(-1000, 1000) } }, [
  'peca',
  'ponto',
]);
const marca = objeto(
  {
    tipo: { enum: ['pin', 'feixe', 'fluxo'] },
    texto: texto(160),
    ancoras: { type: 'array', maxItems: 24, items: ancora },
    dx: numero(-600, 600),
    dy: numero(-600, 600),
    cor,
    animado: logico,
    efeito: { enum: [...EFEITOS_DE_FLUXO] },
    largura: numero(4, 400),
    densidade: numero(10, 150),
    velocidade: numero(1, 10),
    idaEVolta: logico,
    etapas: { type: 'array', maxItems: 40, items: etapaIndice },
  },
  ['tipo', 'ancoras', 'cor'],
);
const etapa = objeto(
  {
    nome: texto(60),
    vista: objeto(
      {
        giro: numero(-360, 360),
        inclinacao: numero(-360, 360),
        zoom: numero(20, 400),
        panX: numero(-3, 3),
        panY: numero(-3, 3),
        lateral: numero(-360, 360),
      },
      ['giro', 'inclinacao', 'zoom'],
    ),
    params: mapa,
    nota: texto(400),
    destaque: texto(80),
    fase: { enum: ['in', 'out'] },
    foco: { type: 'array', maxItems: 60, items: idPeca },
  },
  ['nome', 'vista'],
);

export const ESQUEMA_DADOS_CENA3D = objeto({
  cena: { type: 'string', maxLength: 64, pattern: `^(?:(?:${prefixos})-[a-z0-9-]+)?$` },
  montagem: objeto(
    {
      pecas: { type: 'array', maxItems: 60, items: peca },
      marcas: { type: 'array', maxItems: 80, items: marca },
      etapas: { type: 'array', maxItems: 40, items: etapa },
    },
    ['pecas', 'marcas', 'etapas'],
  ),
  titulo: texto(240),
  /** A cena inteira do editor de formas 3D, quando o motor do slide não a desenha (camadas, gráficos, diagrama...). */
  estudio: mapa,
  etapa: etapaIndice,
  porEtapas: logico,
  notas: logico,
  girar: logico,
  transicao: { type: 'integer', minimum: 0, maximum: 5000 },
});
