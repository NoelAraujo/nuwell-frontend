// O deck como documento Yjs. `escrever` grava só a diferença entre dois decks, então os
// gestos do editor continuam como são; `lerDeck` remonta o deck a partir do documento.
//
// slides: id -> { ordem, apagado?, g (grade), props…, blocos: id -> { ordem, apagado?,
// tipo, aparencia, visivel, data } }. Textos são nós próprios; o resto, "último grava".
import diff from 'fast-diff';
import * as Y from 'yjs';
import { renumerar } from '../deck/editar';
import { inserirLinha, remover, retangulos, validarGrade, type Grade } from '../deck/grade';
import type { Deck } from '../deck/ndjson';
import type { Block, Slide } from '../types';
import { sorteioDeSlide, sufixoDeBloco } from './ids';
import type { Midia } from './midia';
import { reordenar } from './ordem';
import { criarNoDeTexto, ehNoDeTexto, escreverTexto, lerTexto, mesmaFonte } from './modelo';

export interface Apagado {
  em: number;
  por: string;
  /** Saiu daqui porque foi para outro slide: não aparece na lixeira. */
  movido?: boolean;
}

export interface Contexto {
  midia: Midia;
  quem: string;
}

type Mapa = Y.Map<unknown>;
type Registro = Record<string, unknown>;

/** Textos que aceitam cor na tela. */
const RICOS = new Set(['titulo', 'subtitulo', 'texto', 'legenda', 'fonte', 'descricao', 'unidade', 'motivo', 'alt']);
/** Textos editados juntos letra a letra, sem cor. */
const CRUS = new Set(['codigo', 'latex', 'tikz', 'mermaid']);
/** Listas e estruturas em que duas pessoas podem mexer em itens diferentes. */
const ESTRUTURAS = new Set(['itens', 'estrutura', 'conteudo', 'cabecalhos', 'linhas']);
const CAMPOS_DO_SLIDE_EM_TEXTO: Record<string, boolean> = { category: true, footer: true, notes: false };
/** Permissões de cada máquina: um colega não pode ligar a execução de código na sua. */
const CONFIG_PESSOAL = new Set(['execucaoCodigo', 'autoEmbed']);
const FORA_DO_SLIDE = new Set(['id', 'blocks', 'grid', 'number']);
const CAMPOS_DO_DECK = ['titulo', 'metadados', 'slideSize', 'aparencia'] as const;

export const canonico = (valor: unknown): string =>
  JSON.stringify(valor, (_, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );
const igual = (a: unknown, b: unknown) => a === b || canonico(a) === canonico(b);
const objeto = (v: unknown): v is Registro => typeof v === 'object' && v !== null && !Array.isArray(v);
const copia = <T>(v: T): T => (v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T));

export const slidesDoDocumento = (doc: Y.Doc): Y.Map<Mapa> => doc.getMap('slides');
export const blocosDoSlide = (slide: Mapa): Y.Map<Mapa> => slide.get('blocos') as Y.Map<Mapa>;

// --- valores ------------------------------------------------------------------

/** Que forma `valor` toma no documento, conforme o nome do campo que o guarda. */
function forma(valor: unknown, nome: string): 'rico' | 'cru' | 'lista' | 'mapa' | 'simples' {
  if (typeof valor === 'string') {
    if (CRUS.has(nome)) return 'cru';
    return RICOS.has(nome) || ESTRUTURAS.has(nome) ? 'rico' : 'simples';
  }
  if (!ESTRUTURAS.has(nome)) return 'simples';
  return Array.isArray(valor) ? 'lista' : objeto(valor) ? 'mapa' : 'simples';
}

/** Cria o valor dentro do pai (`pôr` o liga ao documento) e só depois o preenche. */
function criar(por: (v: unknown) => void, valor: unknown, nome: string, ctx: Contexto): void {
  const tipo = forma(valor, nome);
  if (tipo === 'rico' || tipo === 'cru') {
    const no = new Y.Map<unknown>();
    por(no);
    criarNoDeTexto(no, valor as string, tipo === 'rico');
  } else if (tipo === 'mapa') {
    const mapa = new Y.Map<unknown>();
    por(mapa);
    for (const [chave, item] of Object.entries(valor as Registro))
      if (item !== undefined) criar((v) => mapa.set(chave, v), item, chave, ctx);
  } else if (tipo === 'lista') {
    const lista = new Y.Array<unknown>();
    por(lista);
    for (const item of valor as unknown[]) criar((v) => lista.push([v]), item, nome, ctx);
  } else por(ctx.midia.mapear(valor, ctx.midia.paraSala));
}

/** Leva o que está no documento de `antes` até `depois`. */
function atualizar(
  atual: unknown,
  trocar: (v: unknown) => void,
  antes: unknown,
  depois: unknown,
  nome: string,
  ctx: Contexto,
): void {
  if (igual(antes, depois)) return;
  const tipo = forma(depois, nome);
  if ((tipo === 'rico' || tipo === 'cru') && ehNoDeTexto(atual)) escreverTexto(atual, depois as string);
  else if (tipo === 'mapa' && atual instanceof Y.Map && !ehNoDeTexto(atual))
    atualizarMapa(atual, objeto(antes) ? antes : {}, depois as Registro, ctx);
  else if (tipo === 'lista' && atual instanceof Y.Array)
    atualizarLista(atual, Array.isArray(antes) ? antes : [], depois as unknown[], nome, ctx);
  else criar(trocar, depois, nome, ctx);
}

function atualizarMapa(mapa: Mapa, antes: Registro, depois: Registro, ctx: Contexto): void {
  for (const chave of new Set([...Object.keys(antes), ...Object.keys(depois)])) {
    if (depois[chave] === undefined) {
      if (antes[chave] !== undefined) mapa.delete(chave);
    } else if (!mapa.has(chave)) {
      criar((v) => mapa.set(chave, v), depois[chave], chave, ctx);
    } else atualizar(mapa.get(chave), (v) => mapa.set(chave, v), antes[chave], depois[chave], chave, ctx);
  }
}

function atualizarLista(lista: Y.Array<unknown>, antes: unknown[], depois: unknown[], nome: string, ctx: Contexto) {
  const letras = new Map<string, string>();
  const codificar = (itens: unknown[]) =>
    itens
      .map((item) => {
        const chave = canonico(item);
        let letra = letras.get(chave);
        if (!letra) letras.set(chave, (letra = String.fromCharCode(0x100 + letras.size)));
        return letra;
      })
      .join('');
  const passos = diff(codificar(antes), codificar(depois));
  let i = 0; // posição na lista do documento
  let a = 0;
  let d = 0;
  for (let p = 0; p < passos.length; p++) {
    const [tipo, trecho] = passos[p]!;
    if (tipo === diff.EQUAL) {
      i += trecho.length;
      a += trecho.length;
      d += trecho.length;
      continue;
    }
    const proximo = passos[p + 1];
    const par = proximo && proximo[0] !== diff.EQUAL && proximo[0] !== tipo ? proximo : null;
    let saem = tipo === diff.DELETE ? trecho.length : par && par[0] === diff.DELETE ? par[1].length : 0;
    let entram = tipo === diff.INSERT ? trecho.length : par && par[0] === diff.INSERT ? par[1].length : 0;
    if (par) p++;
    // Item trocado no mesmo lugar é item alterado: preserva o que outros escrevem nele.
    for (; saem && entram; saem--, entram--, i++, a++, d++) {
      const indice = i;
      atualizar(
        lista.get(indice),
        (v) => {
          lista.delete(indice);
          lista.insert(indice, [v]);
        },
        antes[a],
        depois[d],
        nome,
        ctx,
      );
    }
    if (saem && i < lista.length) lista.delete(i, Math.min(saem, lista.length - i));
    a += saem;
    for (; entram; entram--, i++, d++) {
      const indice = Math.min(i, lista.length);
      criar((v) => lista.insert(indice, [v]), depois[d], nome, ctx);
    }
  }
}

function ler(valor: unknown, anterior: unknown, ctx: Contexto): unknown {
  if (ehNoDeTexto(valor)) {
    const texto = lerTexto(valor);
    // Preserva a escrita original quando o desenho é o mesmo.
    return typeof anterior === 'string' && valor.get('r') && mesmaFonte(anterior, texto) ? anterior : texto;
  }
  if (valor instanceof Y.Map) {
    const velho = objeto(anterior) ? anterior : {};
    return Object.fromEntries([...valor].map(([k, v]) => [k, ler(v, velho[k], ctx)]));
  }
  if (valor instanceof Y.Array) {
    const velho = Array.isArray(anterior) ? anterior : [];
    return valor.toArray().map((v, i) => ler(v, velho[i], ctx));
  }
  return ctx.midia.mapear(copia(valor), ctx.midia.daSala);
}

// --- escrita ------------------------------------------------------------------

const naGrade = (slide: Slide, id: string) => retangulos(slide.grid).has(id);

function propsDoSlide(slide: Slide | undefined): Registro {
  if (!slide) return {};
  return Object.fromEntries(Object.entries(slide).filter(([k]) => !FORA_DO_SLIDE.has(k)));
}

function escreverProp(mapa: Mapa, chave: string, antes: unknown, depois: unknown, ctx: Contexto) {
  if (depois === undefined) {
    if (antes !== undefined) mapa.delete(chave);
    return;
  }
  if (chave in CAMPOS_DO_SLIDE_EM_TEXTO && typeof depois === 'string') {
    const no = mapa.get(chave);
    if (ehNoDeTexto(no)) {
      if (antes !== depois) escreverTexto(no, depois);
    } else {
      const novo = new Y.Map<unknown>();
      mapa.set(chave, novo);
      criarNoDeTexto(novo, depois, CAMPOS_DO_SLIDE_EM_TEXTO[chave]!);
    }
  } else if (!mapa.has(chave) || !igual(antes, depois))
    mapa.set(chave, ctx.midia.mapear(copia(depois), ctx.midia.paraSala));
}

function escreverBloco(mapa: Mapa, antes: Block | undefined, depois: Block, visivel: boolean, ctx: Contexto) {
  if (mapa.get('tipo') !== depois.type) {
    mapa.set('tipo', depois.type);
    const dados = new Y.Map<unknown>();
    mapa.set('data', dados);
    atualizarMapa(dados, {}, depois.data as unknown as Registro, ctx);
  } else if (!antes) {
    // Voltou depois de apagado: a referência é o que está guardado.
    const dados = mapa.get('data') as Mapa;
    atualizarMapa(dados, ler(dados, depois.data, ctx) as Registro, depois.data as unknown as Registro, ctx);
  } else if (antes.data !== depois.data) {
    atualizarMapa(mapa.get('data') as Mapa, antes.data as unknown as Registro, depois.data as unknown as Registro, ctx);
  }
  escreverProp(mapa, 'aparencia', antes?.aparencia, depois.aparencia, ctx);
  if (mapa.get('visivel') !== visivel) mapa.set('visivel', visivel);
}

/** Grava no documento o que mudou de `antes` (o que ele já representa) para `depois`. */
export function escrever(doc: Y.Doc, antes: Deck | null, depois: Deck, ctx: Contexto): void {
  const deck = doc.getMap('deck');
  for (const campo of CAMPOS_DO_DECK) escreverProp(deck, campo, antes?.[campo], depois[campo], ctx);
  for (const [chave, valor] of Object.entries(depois.config ?? {}).filter(([k]) => !CONFIG_PESSOAL.has(k)))
    escreverProp(deck, `config.${chave}`, (antes?.config as Registro | undefined)?.[chave], valor, ctx);

  const slides = slidesDoDocumento(doc);
  const velhos = new Map((antes?.slides ?? []).map((s) => [s.id, s]));
  const novos = new Set(depois.slides.map((s) => s.id));
  const blocosNovos = new Set(
    depois.slides.flatMap((s) =>
      s.blocks.filter((b) => !velhos.get(s.id)?.blocks.some((v) => v.id === b.id)).map((b) => canonico(b.data)),
    ),
  );

  for (const [id] of velhos) {
    const mapa = slides.get(String(id));
    if (!novos.has(id) && mapa && !mapa.get('apagado')) mapa.set('apagado', { em: Date.now(), por: ctx.quem });
  }

  const mudouOrdem =
    !antes ||
    !igual(
      antes.slides.map((s) => s.id),
      depois.slides.map((s) => s.id),
    );
  for (const slide of depois.slides) {
    const velho = velhos.get(slide.id);
    let mapa = slides.get(String(slide.id));
    if (!mapa) {
      mapa = new Y.Map();
      slides.set(String(slide.id), mapa);
      mapa.set('blocos', new Y.Map());
    }
    if (mapa.get('apagado') && !velho) mapa.delete('apagado');
    if (velho === slide) continue;
    const antigas = propsDoSlide(velho);
    const atuais = propsDoSlide(slide);
    for (const chave of new Set([...Object.keys(antigas), ...Object.keys(atuais)]))
      escreverProp(mapa, chave, antigas[chave], atuais[chave], ctx);
    escreverProp(mapa, 'g', velho?.grid, slide.grid, ctx);

    const blocos = blocosDoSlide(mapa);
    const idsNovos = new Set(slide.blocks.map((b) => b.id));
    for (const bloco of velho?.blocks ?? []) {
      const alvo = blocos.get(bloco.id);
      if (!idsNovos.has(bloco.id) && alvo && !alvo.get('apagado'))
        alvo.set('apagado', { em: Date.now(), por: ctx.quem, movido: blocosNovos.has(canonico(bloco.data)) });
    }
    for (const bloco of slide.blocks) {
      const anterior = velho?.blocks.find((b) => b.id === bloco.id);
      let alvo = blocos.get(bloco.id);
      if (!alvo) {
        alvo = new Y.Map();
        blocos.set(bloco.id, alvo);
      }
      if (alvo.get('apagado') && !anterior) alvo.delete('apagado');
      escreverBloco(alvo, anterior, bloco, naGrade(slide, bloco.id), ctx);
    }
    const ids = slide.blocks.map((b) => b.id);
    if (
      !velho ||
      !igual(
        velho.blocks.map((b) => b.id),
        ids,
      )
    ) {
      const chaves = reordenar(ids.map((id) => blocos.get(id)!.get('ordem') as string | undefined));
      ids.forEach((id, i) => {
        if (blocos.get(id)!.get('ordem') !== chaves[i]) blocos.get(id)!.set('ordem', chaves[i]);
      });
    }
  }
  if (mudouOrdem) {
    const mapas = depois.slides.map((s) => slides.get(String(s.id))!);
    const chaves = reordenar(mapas.map((m) => m.get('ordem') as string | undefined));
    mapas.forEach((m, i) => {
      if (m.get('ordem') !== chaves[i]) m.set('ordem', chaves[i]);
    });
  }
}

// --- leitura ------------------------------------------------------------------

const vivos = (mapa: Y.Map<Mapa>): [string, Mapa][] =>
  [...mapa]
    .filter(([, item]) => !item.get('apagado'))
    .sort(([i, a], [j, b]) => {
      const x = `${a.get('ordem') as string}\0${i}`;
      const y = `${b.get('ordem') as string}\0${j}`;
      return x < y ? -1 : x > y ? 1 : 0;
    });

/**
 * Duas pessoas podem reorganizar a grade ao mesmo tempo: uma vence. Quem sumiu da
 * grade volta no fim dela, e nome de bloco que não existe mais sai. Determinístico.
 */
function reparar(grade: Grade, blocos: Block[], visiveis: Set<string>): Grade {
  let saida = grade;
  const existentes = new Set(blocos.map((b) => b.id));
  for (const nome of retangulos(saida).keys()) if (!existentes.has(nome)) saida = remover(saida, nome);
  const presentes = retangulos(saida);
  for (const { id } of blocos) if (visiveis.has(id) && !presentes.has(id)) saida = inserirLinha(saida, id, null, true);
  if (validarGrade(saida).length) {
    const ids = blocos.filter((b) => visiveis.has(b.id)).map((b) => b.id);
    saida = {
      colunas: [1],
      linhas: ids.length ? ids.map(() => 1) : [1],
      areas: ids.length ? ids.map((i) => [i]) : [['.']],
    };
  }
  return saida;
}

export function lerSlide(id: string, mapa: Mapa, anterior: Slide | undefined, ctx: Contexto): Slide {
  const props: Registro = {};
  for (const [chave, valor] of mapa) {
    if (chave === 'blocos' || chave === 'ordem' || chave === 'apagado' || chave === 'g') continue;
    props[chave] = ler(valor, (anterior as unknown as Registro | undefined)?.[chave], ctx);
  }
  const visiveis = new Set<string>();
  const blocks = vivos(blocosDoSlide(mapa)).map(([blocoId, bloco]) => {
    if (bloco.get('visivel')) visiveis.add(blocoId);
    const velho = anterior?.blocks.find((b) => b.id === blocoId);
    const data = ler(bloco.get('data'), velho?.data, ctx) as Registro;
    // Na lista, `itens` repete o primeiro nível de `estrutura`.
    if (bloco.get('tipo') === 'lista' && Array.isArray(data.estrutura))
      data.itens = (data.estrutura as Registro[]).map((item) => String(item.texto ?? ''));
    const aparencia = bloco.get('aparencia');
    return {
      id: blocoId,
      type: bloco.get('tipo'),
      data,
      ...(aparencia !== undefined && { aparencia: copia(aparencia) }),
    } as Block;
  });
  return {
    ...props,
    id: Number(id),
    number: anterior?.number ?? '',
    blocks,
    grid: reparar(copia(mapa.get('g')) as Grade, blocks, visiveis),
  } as Slide;
}

export function lerDeck(doc: Y.Doc, anterior: Deck | null, ctx: Contexto): Deck {
  const velhos = new Map((anterior?.slides ?? []).map((s) => [s.id, s]));
  let visiveis = vivos(slidesDoDocumento(doc));
  if (!visiveis.length) {
    // Duas pessoas apagaram os últimos slides ao mesmo tempo: o apagado por último
    // volta, o mesmo para todos, porque um deck sem slide não abre.
    const quando = (m: Mapa) => (m.get('apagado') as Apagado).em;
    visiveis = [...slidesDoDocumento(doc)]
      .sort(([i, a], [j, b]) => quando(b) - quando(a) || (i < j ? -1 : 1))
      .slice(0, 1);
  }
  const slides = visiveis.map(([id, mapa]) => lerSlide(id, mapa, velhos.get(Number(id)), ctx));
  const deck: Registro = {};
  const config: Registro = {};
  for (const [chave, valor] of doc.getMap('deck')) {
    const lido = ctx.midia.mapear(copia(valor), ctx.midia.daSala);
    if (chave.startsWith('config.')) {
      if (!CONFIG_PESSOAL.has(chave.slice(7))) config[chave.slice(7)] = lido;
    } else deck[chave] = lido;
  }
  return {
    ...deck,
    // O que não é compartilhado continua como está neste computador.
    ...((anterior?.config || Object.keys(config).length) && { config: { ...anterior?.config, ...config } }),
    slides: renumerar(slides),
  } as unknown as Deck;
}

// --- identificadores ----------------------------------------------------------

/**
 * Slide ou bloco criado aqui ganha identificador aleatório, para duas pessoas não
 * criarem "o mesmo". Devolve `null` quando não há nada a renomear.
 */
export function idsAleatorios(doc: Y.Doc, antes: Deck, depois: Deck): Deck | null {
  const slides = slidesDoDocumento(doc);
  const velhos = new Map(antes.slides.map((s) => [s.id, s]));
  let mudou = false;
  const saida = depois.slides.map((slide) => {
    const velho = velhos.get(slide.id);
    const mapa = slides.get(String(slide.id));
    let novo = slide;
    if (!velho && !mapa && slide.id < 1_000_000) {
      let id: number;
      do id = sorteioDeSlide();
      while (slides.has(String(id)));
      novo = { ...slide, id };
      mudou = true;
    }
    const nomes = new Map<string, string>();
    for (const bloco of slide.blocks) {
      if (velho?.blocks.some((b) => b.id === bloco.id)) continue;
      if (mapa && blocosDoSlide(mapa).has(bloco.id)) continue;
      if (/-x[a-z0-9]{5}$/.test(bloco.id)) continue;
      nomes.set(bloco.id, `${bloco.id.replace(/-\d+$/, '')}-${sufixoDeBloco()}`);
    }
    if (!nomes.size) return novo;
    mudou = true;
    const nome = (id: string) => nomes.get(id) ?? id;
    return {
      ...novo,
      blocks: novo.blocks.map((b) => ({ ...b, id: nome(b.id) })),
      grid: {
        ...novo.grid,
        areas: novo.grid.areas.map((linha) => linha.map(nome)),
        ...(novo.grid.unificacoes && { unificacoes: novo.grid.unificacoes.map((g) => g.map(nome)) }),
      },
    };
  });
  return mudou ? { ...depois, slides: saida } : null;
}

// --- lixeira ------------------------------------------------------------------

export interface ItemDaLixeira extends Apagado {
  slideId: string;
  blocoId?: string;
  rotulo: string;
}

const resumo = (bloco: Mapa): string => {
  const dados = bloco.get('data') as Mapa;
  for (const valor of dados.values())
    if (ehNoDeTexto(valor)) {
      const texto = lerTexto(valor).trim();
      if (texto) return `${bloco.get('tipo') as string}: ${texto.slice(0, 50)}`;
    }
  return bloco.get('tipo') as string;
};

export function lixeira(doc: Y.Doc): ItemDaLixeira[] {
  const itens: ItemDaLixeira[] = [];
  for (const [slideId, slide] of slidesDoDocumento(doc)) {
    const apagado = slide.get('apagado') as Apagado | undefined;
    if (apagado) {
      const primeiro = [...blocosDoSlide(slide).values()][0];
      itens.push({ ...apagado, slideId, rotulo: `slide (${primeiro ? resumo(primeiro) : 'vazio'})` });
      continue;
    }
    for (const [blocoId, bloco] of blocosDoSlide(slide)) {
      const saiu = bloco.get('apagado') as Apagado | undefined;
      if (saiu && !saiu.movido) itens.push({ ...saiu, slideId, blocoId, rotulo: resumo(bloco) });
    }
  }
  return itens.sort((a, b) => b.em - a.em);
}

export function restaurarDaLixeira(doc: Y.Doc, item: ItemDaLixeira): void {
  const slide = slidesDoDocumento(doc).get(item.slideId);
  const alvo = item.blocoId ? slide && blocosDoSlide(slide).get(item.blocoId) : slide;
  alvo?.delete('apagado');
}

/** O nó de texto de um campo do slide (`field` é o caminho em `data`, como `estrutura.2.texto`). */
export function noDoCampo(doc: Y.Doc, slideId: number, blocoId: string, field: string) {
  const slide = slidesDoDocumento(doc).get(String(slideId));
  let atual: unknown = slide && blocosDoSlide(slide)?.get(blocoId)?.get('data');
  for (const parte of field.split('.')) {
    if (atual instanceof Y.Array) atual = atual.get(Number(parte));
    else if (atual instanceof Y.Map) atual = atual.get(parte);
    else return null;
  }
  return ehNoDeTexto(atual) && atual.get('r') ? atual : null;
}
