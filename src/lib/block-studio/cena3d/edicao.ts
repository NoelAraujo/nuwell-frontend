import type {
  AncoraMontagem,
  EtapaMontagem,
  MarcaMontagem,
  MontagemCena,
  PecaMontagem,
  Valores,
} from '../../cenas3d/tipos.ts';
import type { Transformacoes } from '../../cenas3d/motor/contrato.ts';

// Transformações puras da montagem de uma cena 3D. Cada função devolve uma montagem nova e
// mantém as referências coerentes: marcas, foco e parâmetros nunca citam uma peça que não existe.

type Vista = EtapaMontagem['vista'];
type CamposDaPeca = Partial<Omit<PecaMontagem, 'id' | 'peca'>>;
export type Escopo = 'cena' | number;

/** Resultado de mexer nas etapas: `mapa` leva o índice antigo de uma etapa ao novo. */
export interface ResultadoEtapas {
  montagem: MontagemCena;
  mapa: (indice: number) => number;
}

const DESLOCAMENTO_DUPLICATA = 60;
const clonar = <T>(valor: T): T => JSON.parse(JSON.stringify(valor)) as T;
const semVazios = <T extends object>(objeto: T): T =>
  Object.fromEntries(Object.entries(objeto).filter(([, valor]) => valor !== undefined)) as T;
const ancorasValidas = (m: MarcaMontagem) => m.ancoras.length >= (m.tipo === 'pin' ? 1 : 2);

function idLivre(ocupados: Iterable<string>): string {
  const usados = new Set(ocupados);
  let n = usados.size + 1;
  while (usados.has(`p${n}`)) n++;
  return `p${n}`;
}

// ----- Peças -----

/** Nome de cada peça para listas; quando há nomes repetidos, acrescenta a ordem ("Pêndulo simples 2"). */
export function rotulosDasPecas(pecas: PecaMontagem[], nomePadrao: (peca: string) => string): Map<string, string> {
  const nomes = pecas.map((p) => p.nome || nomePadrao(p.peca));
  const vistos = new Map<string, number>();
  return new Map(
    pecas.map((p, i) => {
      const nome = nomes[i]!;
      const n = (vistos.get(nome) ?? 0) + 1;
      vistos.set(nome, n);
      return [p.id, nomes.filter((outro) => outro === nome).length > 1 ? `${nome} ${n}` : nome];
    }),
  );
}

export function adicionarPeca(montagem: MontagemCena, peca: string, x = 0, y = 0) {
  const id = idLivre(montagem.pecas.map((p) => p.id));
  return { id, montagem: { ...montagem, pecas: [...montagem.pecas, { id, peca, x, y }] } };
}

export function editarPeca(montagem: MontagemCena, id: string, campos: CamposDaPeca): MontagemCena {
  const pecas = montagem.pecas.map((p) => (p.id === id ? (semVazios({ ...p, ...campos }) as PecaMontagem) : p));
  return { ...montagem, pecas };
}

export function duplicarPeca(montagem: MontagemCena, id: string) {
  const origem = montagem.pecas.find((p) => p.id === id);
  if (!origem) return { id: '', montagem };
  const novoId = idLivre(montagem.pecas.map((p) => p.id));
  const copia = { ...clonar(origem), id: novoId, x: origem.x + DESLOCAMENTO_DUPLICATA };
  return { id: novoId, montagem: { ...montagem, pecas: [...montagem.pecas, copia] } };
}

/** Tira a peça e tudo que a cita: âncoras (a marca some se sobrar menos que o mínimo), foco e parâmetros por etapa. */
export function removerPeca(montagem: MontagemCena, id: string): MontagemCena {
  const marcas = montagem.marcas
    .map((m) => ({ ...m, ancoras: m.ancoras.filter((a) => a.peca !== id) }) as MarcaMontagem)
    .filter(ancorasValidas);
  const etapas = montagem.etapas.map((e) => {
    const { [id]: _removido, ...params } = e.params ?? {};
    const foco = e.foco?.filter((f) => f !== id);
    return semVazios({
      ...e,
      params: Object.keys(params).length ? params : undefined,
      foco: foco?.length ? foco : undefined,
    });
  });
  return { pecas: montagem.pecas.filter((p) => p.id !== id), marcas, etapas };
}

export const removerPecas = (montagem: MontagemCena, ids: string[]) => ids.reduce(removerPeca, montagem);

/** Aplica lugar, tamanho e giro novos a várias peças. */
export function transformarPecas(montagem: MontagemCena, mudancas: Transformacoes): MontagemCena {
  const pecas = montagem.pecas.map((p) => (mudancas[p.id] ? { ...p, ...mudancas[p.id] } : p));
  return { ...montagem, pecas };
}

/** Cola cópias das peças com ids novos. O deslocamento evita que a cópia fique escondida atrás da original. */
export function colarPecas(montagem: MontagemCena, copiadas: PecaMontagem[], deslocamento = DESLOCAMENTO_DUPLICATA) {
  const pecas = [...montagem.pecas];
  const ids = copiadas.map((peca) => {
    const id = idLivre(pecas.map((p) => p.id));
    const { travada: _travada, oculta: _oculta, ...copia } = clonar(peca);
    pecas.push({ ...copia, id, x: peca.x + deslocamento });
    return id;
  });
  return { ids, montagem: { ...montagem, pecas } };
}

/** Liga em todas, ou desliga se todas já estão ligadas. */
export function alternarNasPecas(montagem: MontagemCena, ids: string[], campo: 'oculta' | 'travada'): MontagemCena {
  const alvo = new Set(ids);
  const ligar = !montagem.pecas.every((p) => !alvo.has(p.id) || p[campo]);
  // `travada: false` é gravado porque algumas peças do catálogo (mesas) já nascem travadas.
  const valor = ligar || (campo === 'travada' ? false : undefined);
  return ids.reduce((m, id) => editarPeca(m, id, { [campo]: valor }), montagem);
}

type Eixo = 'x' | 'y' | 'altura';

/** Põe todas no mesmo valor do eixo que a última escolhida. */
export function alinharPecas(montagem: MontagemCena, ids: string[], eixo: Eixo): MontagemCena {
  const valor = montagem.pecas.find((p) => p.id === ids.at(-1))?.[eixo] ?? 0;
  return ids.reduce((m, id) => editarPeca(m, id, { [eixo]: valor }), montagem);
}

/** Espaços iguais entre a primeira e a última peça do eixo. Precisa de três ou mais. */
export function distribuirPecas(montagem: MontagemCena, ids: string[], eixo: Eixo): MontagemCena {
  const valorDe = (p: PecaMontagem) => p[eixo] ?? 0;
  const ordem = montagem.pecas.filter((p) => ids.includes(p.id)).sort((a, b) => valorDe(a) - valorDe(b));
  if (ordem.length < 3) return montagem;
  const inicio = valorDe(ordem[0]!);
  const passo = (valorDe(ordem.at(-1)!) - inicio) / (ordem.length - 1);
  return ordem.reduce((m, p, i) => editarPeca(m, p.id, { [eixo]: Math.round(inicio + i * passo) }), montagem);
}

// ----- Marcas (anotações, feixes e fluxos) -----

export const adicionarMarca = (montagem: MontagemCena, marca: MarcaMontagem) => ({
  indice: montagem.marcas.length,
  montagem: { ...montagem, marcas: [...montagem.marcas, marca] },
});

export function editarMarca(montagem: MontagemCena, indice: number, campos: Partial<MarcaMontagem>): MontagemCena {
  const marcas = montagem.marcas.map((m, i) => (i === indice ? (semVazios({ ...m, ...campos }) as MarcaMontagem) : m));
  return { ...montagem, marcas };
}

export const removerMarca = (montagem: MontagemCena, indice: number): MontagemCena => ({
  ...montagem,
  marcas: montagem.marcas.filter((_, i) => i !== indice),
});

// ----- Parâmetros -----

/** Valor que a peça mostra em uma etapa: ajuste da etapa, depois o da cena, depois o padrão da definição. */
export function valoresDaPeca(montagem: MontagemCena, id: string, etapa: number, padroes: Valores): Valores {
  const peca = montagem.pecas.find((p) => p.id === id);
  return { ...padroes, ...peca?.params, ...montagem.etapas[etapa]?.params?.[id] };
}

/**
 * Muda um parâmetro para a cena toda (apaga o ajuste que alguma etapa tinha) ou só para uma etapa.
 * O motor só reaplica os parâmetros das peças citadas na etapa, então quem é citada em uma é citada em todas.
 */
export function definirParametro(
  montagem: MontagemCena,
  id: string,
  chave: string,
  valor: Valores[string],
  escopo: Escopo,
) {
  const pecas = montagem.pecas.map((p) =>
    p.id === id && escopo === 'cena' ? { ...p, params: { ...p.params, [chave]: valor } } : p,
  );
  const etapas = montagem.etapas.map((e, i) => {
    const atual = { ...e.params?.[id] };
    if (escopo === 'cena') delete atual[chave];
    else if (i === escopo) atual[chave] = valor;
    return { ...e, params: { ...e.params, [id]: atual } };
  });
  return completarEtapas({ ...montagem, pecas, etapas }, id);
}

/** Se nenhuma etapa guarda ajuste da peça, tira as entradas vazias; senão todas passam a ter uma. */
function completarEtapas(montagem: MontagemCena, id: string): MontagemCena {
  const alguma = montagem.etapas.some((e) => Object.keys(e.params?.[id] ?? {}).length);
  const etapas = montagem.etapas.map((e) => {
    const { [id]: atual, ...resto } = e.params ?? {};
    const params = alguma ? { ...resto, [id]: atual ?? {} } : resto;
    return semVazios({ ...e, params: Object.keys(params).length ? params : undefined });
  });
  return { ...montagem, etapas };
}

// ----- Etapas -----

const identidade = (indice: number) => indice;

/** Remapeia as etapas citadas por marcas (`etapas`): índices que somem saem da lista. */
function remapearMarcas(marcas: MarcaMontagem[], mapa: (antigo: number) => number | null): MarcaMontagem[] {
  return marcas.map((m) => {
    if (m.tipo !== 'pin' || !m.etapas) return m;
    const etapas = [...new Set(m.etapas.map(mapa).filter((i): i is number => i !== null))];
    return semVazios({ ...m, etapas: etapas.length ? etapas : undefined });
  });
}

function reordenar(montagem: MontagemCena, ordem: number[]): ResultadoEtapas {
  const novoIndice = new Map(ordem.map((antigo, novo) => [antigo, novo]));
  const etapas = ordem.map((antigo) => montagem.etapas[antigo]!);
  const marcas = remapearMarcas(montagem.marcas, (i) => novoIndice.get(i) ?? null);
  return { montagem: { ...montagem, marcas, etapas }, mapa: (i) => novoIndice.get(i) ?? 0 };
}

export function mudarEtapa(montagem: MontagemCena, indice: number, campos: Partial<EtapaMontagem>): MontagemCena {
  const etapas = montagem.etapas.map((e, i) => (i === indice ? (semVazios({ ...e, ...campos }) as EtapaMontagem) : e));
  return { ...montagem, etapas };
}

export function moverEtapa(montagem: MontagemCena, indice: number, delta: -1 | 1): ResultadoEtapas {
  const destino = indice + delta;
  if (destino < 0 || destino >= montagem.etapas.length) return { montagem, mapa: identidade };
  const ordem = montagem.etapas.map((_, i) => i);
  [ordem[indice], ordem[destino]] = [destino, indice];
  return reordenar(montagem, ordem);
}

export function duplicarEtapa(montagem: MontagemCena, indice: number): ResultadoEtapas {
  const original = montagem.etapas[indice];
  if (!original) return { montagem, mapa: identidade };
  const copia = { ...clonar(original), nome: `${original.nome} (2)` };
  const etapas = [...montagem.etapas.slice(0, indice + 1), copia, ...montagem.etapas.slice(indice + 1)];
  const marcas = remapearMarcas(montagem.marcas, (i) => (i > indice ? i + 1 : i));
  return { montagem: { ...montagem, marcas, etapas }, mapa: (i) => (i > indice ? i + 1 : i) };
}

/** Uma montagem sempre precisa de pelo menos uma etapa. */
export function removerEtapa(montagem: MontagemCena, indice: number): ResultadoEtapas {
  if (montagem.etapas.length < 2 || !montagem.etapas[indice]) return { montagem, mapa: identidade };
  const mapa = (i: number) => (i > indice ? i - 1 : i === indice ? Math.max(0, indice - 1) : i);
  const etapas = montagem.etapas.filter((_, i) => i !== indice);
  const marcas = remapearMarcas(montagem.marcas, (i) => (i === indice ? null : mapa(i)));
  return { montagem: { ...montagem, marcas, etapas }, mapa };
}

/** Nova etapa no fim, com a vista dada e os mesmos ajustes de parâmetros da última. */
export function adicionarEtapa(montagem: MontagemCena, nome: string, vista: Vista): ResultadoEtapas {
  const ultima = montagem.etapas.at(-1);
  const params = ultima?.params && clonar(ultima.params);
  const etapas = [...montagem.etapas, semVazios({ nome, vista, params })];
  return { montagem: { ...montagem, etapas }, mapa: identidade };
}

export const definirVista = (montagem: MontagemCena, indice: number, vista: Vista) =>
  mudarEtapa(montagem, indice, { vista });

/** Mantém a etapa inicial dentro do que existe. */
export const limitarEtapa = (indice: number, total: number) => Math.min(Math.max(0, indice), Math.max(0, total - 1));

/**
 * Parte da montagem que obriga o motor a refazer a cena. Lugar, tamanho, giro e parâmetros de peças comuns
 * são aplicados peça a peça; só os de peças citadas por etapas (que o motor guarda por etapa) entram aqui.
 */
export function chaveEstrutural(montagem: MontagemCena): string {
  const citadas = new Set(montagem.etapas.flatMap((e) => Object.keys(e.params ?? {})));
  const pecas = montagem.pecas.map(({ params, ...peca }) => {
    const { x: _x, y: _y, altura: _a, tamanho: _t, giro: _g, inclinaX: _ix, inclinaY: _iy, ...resto } = peca;
    return {
      ...resto,
      ...(citadas.has(resto.id) && { params }),
    };
  });
  const etapas = montagem.etapas.map(({ nome: _nome, ...resto }) => resto);
  return JSON.stringify({ pecas, marcas: montagem.marcas, etapas });
}

// ----- Gestos no palco -----

const arredondarA = (n: number, casas = 0) => Math.round(n * 10 ** casas) / 10 ** casas;
const entre = (n: number, min: number, max: number) => Math.min(Math.max(n, min), max);

/** Limites do esquema (`blocos/cena3d/esquema.ts`) para o que o gesto pode produzir. */
const LIMITES: Record<keyof Transformacoes[string], [number, number]> = {
  x: [-600, 600],
  y: [-600, 600],
  altura: [-250, 500],
  tamanho: [8, 500],
  giro: [-360, 360],
  inclinaX: [-180, 180],
  inclinaY: [-180, 180],
};
const CASAS: Partial<Record<keyof Transformacoes[string], number>> = { giro: 1, inclinaX: 1, inclinaY: 1 };

/** O motor entrega números quebrados durante o gesto; o bloco guarda inteiros (graus com uma casa) dentro dos limites. */
export function arredondarTransformacoes(mudancas: Transformacoes): Transformacoes {
  return Object.fromEntries(
    Object.entries(mudancas).map(([id, campos]) => [
      id,
      Object.fromEntries(
        Object.entries(campos).map(([campo, valor]) => {
          const chave = campo as keyof Transformacoes[string];
          const [min, max] = LIMITES[chave];
          return [campo, entre(arredondarA(valor as number, CASAS[chave] ?? 0), min, max)];
        }),
      ),
    ]),
  );
}

/** Peças que um gesto começado em `id` leva junto: toda a seleção livre se `id` está nela; senão só `id`. */
export function pecasDoGesto(montagem: MontagemCena, selecionadas: string[], id: string): string[] {
  const livre = (p?: PecaMontagem) => !!p && !p.travada;
  const porId = new Map(montagem.pecas.map((p) => [p.id, p]));
  if (!selecionadas.includes(id)) return livre(porId.get(id)) ? [id] : [];
  return selecionadas.filter((outro) => livre(porId.get(outro)));
}

/** Soma deslocamentos (em unidades da cena) às peças livres. */
export function deslocarPecas(
  montagem: MontagemCena,
  ids: string[],
  delta: { x?: number; y?: number; altura?: number },
): MontagemCena {
  const alvo = new Set(ids);
  const pecas = montagem.pecas.map((p) =>
    alvo.has(p.id) && !p.travada
      ? {
          ...p,
          x: entre(p.x + (delta.x ?? 0), ...LIMITES.x),
          y: entre(p.y + (delta.y ?? 0), ...LIMITES.y),
          ...((delta.altura || p.altura) && {
            altura: entre((p.altura ?? 0) + (delta.altura ?? 0), ...LIMITES.altura),
          }),
        }
      : p,
  );
  return { ...montagem, pecas };
}

/** Gira em torno do eixo vertical, em graus (uma casa decimal), mantendo o valor entre -360 e 360. */
export function girarPecas(montagem: MontagemCena, ids: string[], graus: number): MontagemCena {
  const alvo = new Set(ids);
  const pecas = montagem.pecas.map((p) => {
    if (!alvo.has(p.id) || p.travada) return p;
    const giro = arredondarA(((((p.giro ?? 0) + graus) % 360) + 360) % 360, 1);
    return semVazios({ ...p, giro: giro > 180 ? arredondarA(giro - 360, 1) : giro || undefined }) as PecaMontagem;
  });
  return { ...montagem, pecas };
}

/** Peças que podem ser desenhadas: só as camadas. */
export const ehCamada = (peca: string) => peca === 'for-camada';

// ----- Marcação: anotações, feixes e fluxos criados com cliques -----

export type TipoDeMarca = 'pin' | 'feixe' | 'fluxo';
/** Âncoras que cada tipo de marca precisa para existir; o feixe aceita mais. */
export const ANCORAS_MINIMAS: Record<TipoDeMarca, number> = { pin: 1, feixe: 2, fluxo: 2 };
export const ANCORAS_MAXIMAS: Record<TipoDeMarca, number> = { pin: 1, feixe: 24, fluxo: 2 };

const COR_DA_ANOTACAO = '#4053bb';
const COR_DO_FEIXE = '#ff233f';
const COR_DO_FLUXO = '#1c7ed6';

/** Marca nova com valores que já ficam bons na tela; `texto` só vale para a anotação. */
export function marcaNova(tipo: TipoDeMarca, ancoras: AncoraMontagem[], texto = 'Anotação'): MarcaMontagem {
  if (tipo === 'pin') return { tipo, texto, ancoras, dx: 0, dy: -60, cor: COR_DA_ANOTACAO };
  if (tipo === 'feixe') return { tipo, ancoras, cor: COR_DO_FEIXE, animado: true };
  return {
    tipo,
    ancoras,
    cor: COR_DO_FLUXO,
    efeito: 'caminho',
    largura: 40,
    densidade: 60,
    velocidade: 4,
    idaEVolta: false,
  };
}

/** Troca uma âncora de uma marca que já existe. */
export function trocarAncora(montagem: MontagemCena, indice: number, posicao: number, ancora: AncoraMontagem) {
  const marca = montagem.marcas[indice];
  if (!marca || posicao < 0 || posicao >= marca.ancoras.length) return montagem;
  const ancoras = marca.ancoras.map((a, i) => (i === posicao ? ancora : a));
  return editarMarca(montagem, indice, { ancoras });
}

/** Ponto de uma peça no mundo da cena (mesmos eixos da montagem), com o giro e o tamanho dela. */
export function pontoNoMundo(peca: PecaMontagem, ponto: [number, number, number]): [number, number, number] {
  const escala = (peca.tamanho ?? 80) / 80;
  const t = ((peca.giro ?? 0) * Math.PI) / 180;
  const [px, py, pz] = ponto.map((v) => v * escala) as [number, number, number];
  return [
    peca.x + px * Math.cos(t) + py * Math.sin(t),
    peca.y - px * Math.sin(t) + py * Math.cos(t),
    (peca.altura ?? 0) + pz,
  ];
}

/** Pousa a peça `id` no ponto clicado em outra peça. Sobre si mesma, não faz nada. */
export function apoiarPeca(montagem: MontagemCena, id: string, ancora: AncoraMontagem): MontagemCena {
  const alvo = montagem.pecas.find((p) => p.id === ancora.peca);
  if (!alvo || alvo.id === id) return montagem;
  const [x, y, altura] = pontoNoMundo(alvo, ancora.ponto);
  return editarPeca(montagem, id, {
    x: arredondarA(entre(x, ...LIMITES.x)),
    y: arredondarA(entre(y, ...LIMITES.y)),
    altura: arredondarA(entre(altura, ...LIMITES.altura)) || undefined,
  });
}

/** Texto de uma marca para listas: a anotação, ou o caminho entre as peças ("A → B"). */
export function rotuloDaMarca(marca: MarcaMontagem, nomeDaPeca: (id: string) => string, nomes: [string, string, string]) {
  if (marca.tipo === 'pin') return marca.texto || nomes[0];
  const [de, ate] = [marca.ancoras[0], marca.ancoras.at(-1)];
  const caminho = de && ate ? ` ${nomeDaPeca(de.peca)} → ${nomeDaPeca(ate.peca)}` : '';
  return (marca.tipo === 'feixe' ? nomes[1] : nomes[2]) + caminho;
}

// ----- Mudanças que o motor aplica sem refazer a cena -----

export interface DiferencasAoVivo {
  transformar: Transformacoes;
  /** Peças cujos parâmetros mudaram (o motor refaz só elas). */
  parametros: string[];
}

const CAMPOS_TRANSFORMAVEIS = ['x', 'y', 'altura', 'tamanho', 'giro', 'inclinaX', 'inclinaY'] as const;

/**
 * O que mudou entre duas montagens e o motor aplica peça a peça. Só vale quando a chave estrutural é a mesma
 * (`chaveEstrutural`): o resto exige carregar a cena de novo.
 */
export function diferencasAoVivo(antiga: MontagemCena, nova: MontagemCena): DiferencasAoVivo {
  const anteriores = new Map(antiga.pecas.map((p) => [p.id, p]));
  const transformar: Transformacoes = {};
  const parametros: string[] = [];
  for (const peca of nova.pecas) {
    const antes = anteriores.get(peca.id);
    if (!antes) continue;
    const campos = CAMPOS_TRANSFORMAVEIS.filter((c) => (antes[c] ?? 0) !== (peca[c] ?? 0));
    if (campos.length) transformar[peca.id] = Object.fromEntries(campos.map((c) => [c, peca[c] ?? 0]));
    if (JSON.stringify(antes.params ?? {}) !== JSON.stringify(peca.params ?? {})) parametros.push(peca.id);
  }
  return { transformar, parametros };
}
