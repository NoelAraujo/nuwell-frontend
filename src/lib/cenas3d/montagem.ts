import { makeItem, sceneData } from './catalog/data.js';
import { itemOf, valuesOf } from './catalog/registro.js';
import type {
  AncoraCena,
  AncoraMontagem,
  CenaMotor,
  DefinicaoCena,
  EtapaMontagem,
  EtapaMotor,
  Fluxo,
  MarcaCena,
  MarcaMontagem,
  MontagemCena,
  ObjetoCena,
  PecaMontagem,
  Valores,
} from './tipos.ts';

// Conversões entre a cena pronta, a montagem salva no deck e o que o motor desenha.
// As disciplinas das peças precisam estar carregadas (./carregar.js).

const ESCALA = 80;
const MESA = 'opt-mesa';
/** Os mesmos limites de `idPeca` no esquema do bloco. */
const ID_DE_PECA = /^[a-z][a-z0-9-]{0,31}$/;
/** Cena em branco: sem peças, com uma etapa em perspectiva. */
export const montagemEmBranco = (nomeDaEtapa = 'Vista 1'): MontagemCena => ({
  pecas: [],
  marcas: [],
  etapas: [{ nome: nomeDaEtapa, vista: { giro: -28, inclinacao: 64, zoom: 100 } }],
});

const arredondar = (n: number) => Math.round(n * 1e4) / 1e4;

function comHorizonte(cena: Omit<CenaMotor, 'horizonteFixo'>): CenaMotor {
  return { ...cena, horizonteFixo: cena.objetos.some((o) => o.fixture === MESA) };
}

export function motorDeCena(cena: DefinicaoCena): CenaMotor {
  const { layers, steps } = sceneData(cena);
  const [camada] = layers;
  return comHorizonte({ objetos: camada!.objects, marcas: camada!.marks, etapas: steps.frames });
}

export function motorDeMontagem({ pecas, marcas, etapas }: MontagemCena): CenaMotor {
  const objetos = pecas.map(objetoDaPeca);
  const porId = new Map(objetos.map((o) => [o.id, o]));
  // Peça que muda em alguma etapa volta ao valor da cena nas outras, em qualquer ordem de navegação.
  const mudam = [...new Set(etapas.flatMap((e) => Object.keys(e.params ?? {})))];
  return comHorizonte({
    objetos,
    marcas: marcas.map(marcaDoMotor),
    etapas: etapas.map((e) => etapaDoMotor(e, porId, mudam)),
  });
}

/** Cópia editável de uma cena pronta, com ids curtos e só os parâmetros fora do padrão. */
export const montagemDeCena = (cena: DefinicaoCena): MontagemCena => montagemDoMotor(motorDeCena(cena));

/**
 * O caminho inverso de `motorDeMontagem`. Ids que o deck aceita são mantidos; os demais viram p1, p2…
 * Referências a peças que já não existem (âncoras, foco, parâmetros) são descartadas.
 */
export function montagemDoMotor({ objetos, marcas, etapas }: Omit<CenaMotor, 'horizonteFixo'>): MontagemCena {
  const ids = new Map<string, string>();
  const usados = new Set(objetos.map((o) => o.id).filter((id) => ID_DE_PECA.test(id)));
  let numero = 0;
  for (const { id } of objetos) {
    let novo = id;
    if (!ID_DE_PECA.test(id)) {
      do novo = `p${++numero}`;
      while (usados.has(novo));
    }
    ids.set(id, novo);
  }
  const novoId = (id: string) => ids.get(id)!;
  marcas = marcas.filter((m) => m.anchors.every((a) => ids.has(a.object)));
  etapas = etapas.map((e) => ({
    ...e,
    ...(e.params && { params: Object.fromEntries(Object.entries(e.params).filter(([id]) => ids.has(id))) }),
    ...(e.focus && { focus: e.focus.filter((id) => ids.has(id)) }),
  }));
  return {
    pecas: objetos.map((o) => pecaDoObjeto(o, novoId(o.id))),
    marcas: marcas.map((m) => marcaDaMontagem(m, novoId)),
    etapas: etapas.map((e) => etapaDaMontagem(e, novoId)),
  };
}

function objetoDaPeca(p: PecaMontagem): ObjetoCena {
  const objeto = makeItem(p.peca, {
    x: p.x,
    y: p.y,
    lift: p.altura,
    size: p.tamanho,
    turn: p.giro,
    name: p.nome,
    color: p.cor,
    params: p.params,
  });
  return {
    ...objeto,
    id: p.id,
    ...(p.inclinaX && { lean: p.inclinaX }),
    ...(p.inclinaY && { bank: p.inclinaY }),
    ...(p.girando && { spin: true }),
    ...(p.oculta && { hidden: true }),
    ...(p.travada !== undefined && { locked: p.travada }),
    ...(p.desenho && { desenho: p.desenho }),
    ...(p.imagem && { imagem: p.imagem }),
  };
}

function pecaDoObjeto(o: ObjetoCena, id: string): PecaMontagem {
  const padrao = makeItem(o.fixture);
  const params = diferencas(valuesOf(o), padrao.params);
  return {
    id,
    peca: o.fixture,
    x: arredondar(o.x),
    y: arredondar(-o.y),
    ...(o.name !== padrao.name && { nome: o.name }),
    ...(o.color !== padrao.color && { cor: o.color }),
    ...(o.lift && { altura: arredondar(o.lift) }),
    ...(o.size3 !== padrao.size3 && { tamanho: o.size3 }),
    ...(o.turn && { giro: arredondar(o.turn) }),
    ...(o.lean && { inclinaX: arredondar(o.lean) }),
    ...(o.bank && { inclinaY: arredondar(o.bank) }),
    ...(o.spin && { girando: true }),
    ...(!!o.locked !== !!padrao.locked && { travada: !!o.locked }),
    ...(o.hidden && { oculta: true }),
    ...(o.desenho && { desenho: o.desenho }),
    // Só o nome do arquivo do projeto; endereços (data:, http:) não cabem no deck.
    ...(o.imagem && !/[:/]/.test(o.imagem) && { imagem: o.imagem }),
    ...(params && { params }),
  };
}

function diferencas(valores: Valores, base: Valores): Valores | undefined {
  const mudou = Object.entries(valores).filter(([chave, valor]) => base[chave] !== valor);
  return mudou.length ? Object.fromEntries(mudou) : undefined;
}

const ancoraDoMotor = ({ peca, ponto: [x, y, z] }: AncoraMontagem): AncoraCena => ({
  object: peca,
  point: [x / ESCALA, y / ESCALA, z / ESCALA],
});

const fluxoDe = ({ efeito, largura, densidade, velocidade, idaEVolta }: Fluxo): Fluxo => ({
  efeito,
  largura,
  densidade,
  velocidade,
  idaEVolta,
});

function marcaDoMotor(m: MarcaMontagem, indice: number): MarcaCena {
  const comum = { id: `m${indice + 1}`, color: m.cor, anchors: m.ancoras.map(ancoraDoMotor) };
  if (m.tipo === 'feixe') return { ...comum, type: 'beam', animate: m.animado };
  if (m.tipo === 'fluxo') return { ...comum, type: 'flow', ...fluxoDe(m) };
  return { ...comum, type: 'pin', text: m.texto, dx: m.dx, dy: m.dy, ...(m.etapas && { steps: m.etapas }) };
}

function marcaDaMontagem(m: MarcaCena, novoId: (id: string) => string): MarcaMontagem {
  const ancoras = m.anchors.map(({ object, point: [x, y, z] }): AncoraMontagem => ({
    peca: novoId(object),
    ponto: [arredondar(x * ESCALA), arredondar(y * ESCALA), arredondar(z * ESCALA)],
  }));
  if (m.type === 'beam') return { tipo: 'feixe', ancoras, cor: m.color, animado: m.animate };
  if (m.type === 'flow') return { tipo: 'fluxo', ancoras, cor: m.color, ...fluxoDe(m) };
  return { tipo: 'pin', texto: m.text, ancoras, dx: m.dx, dy: m.dy, cor: m.color, ...(m.steps && { etapas: m.steps }) };
}

/** A etapa salva só as mudanças; o motor recebe o conjunto completo das peças que `mudam` na cena. */
function etapaDoMotor(e: EtapaMontagem, objetos: Map<string, ObjetoCena>, mudam: string[]): EtapaMotor {
  const { giro, inclinacao, zoom, panX = 0, panY = 0, lateral = 0 } = e.vista;
  const params = mudam.flatMap((id) => {
    const objeto = objetos.get(id);
    return objeto ? [[id, { ...objeto.params, ...e.params?.[id] }] as const] : [];
  });
  return {
    name: e.nome,
    values: [0, giro, inclinacao, zoom, 0, lateral, panX, panY],
    params: Object.fromEntries(params),
    ...(e.nota && { note: e.nota }),
    ...(e.destaque && { badge: e.destaque }),
    ...(e.fase && { phase: e.fase }),
    ...(e.foco?.length && { focus: e.foco }),
  };
}

function etapaDaMontagem(e: EtapaMotor, novoId: (id: string) => string): EtapaMontagem {
  const [, giro = 0, inclinacao = 0, zoom = 100, , lateral = 0, panX = 0, panY = 0] = e.values;
  const params = Object.fromEntries(
    Object.entries(e.params ?? {}).map(([id, valores]) => [novoId(id), { ...valores }]),
  );
  return {
    nome: e.name,
    vista: { giro, inclinacao, zoom, ...(lateral && { lateral }), ...(panX && { panX }), ...(panY && { panY }) },
    ...(Object.keys(params).length && { params }),
    ...(e.note && { nota: e.note }),
    ...(e.badge && { destaque: e.badge }),
    ...(e.phase && { fase: e.phase }),
    ...(e.focus?.length && { foco: e.focus.map(novoId) }),
  };
}

/** Peças de uma montagem que não existem no catálogo desta versão. */
export const pecasDesconhecidas = (montagem: MontagemCena) =>
  montagem.pecas.filter((p) => !itemOf({ fixture: p.peca })).map((p) => p.peca);
