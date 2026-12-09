/**
 * Diretivas do parser Markdown estendido: preâmbulo comum (sub-bloco JSON,
 * cabeçalho chave-valor e aparência) e parsers de `:::deck`/`:::header` e `:::slide`.
 */
import {
  ESPACO_MAXIMO_DOS_BLOCOS,
  MARGEM_MAXIMA_DO_SLIDE,
  RAIO_MAXIMO_DOS_BLOCOS,
  validarAparencia,
  type AparenciaDoDeck,
  type MetadadosDeck,
} from '../deck/ndjson.ts';
import { VAZIO, validarGrade, type Grade, type Retangulo } from '../deck/grade.ts';
import { LAYOUTS } from '../data/layouts.ts';
import {
  TRANSITIONS,
  normalizeAnimationSettings,
  normalizeSlideTransitionOverride,
  type SlideMotionOverride,
} from '../slides/presentationMotionConfig.ts';
import type { BlockAppearance, LayoutKey, SlideReference, Spacing } from '../types.ts';
import { REGEX_ID_BLOCO, REGEX_ID_SLIDE, type CabecalhoParseado, type SlideParseado } from './tipos.ts';
import {
  ABERTURA_CERCA,
  converterInlineEstendido,
  ehFechamentoCerca,
  lerBool,
  lerListaNumeros,
  lerNum,
  normalizarChave,
} from './texto.ts';

const LAYOUTS_VALIDOS = new Set<string>(LAYOUTS.map((l) => l.key));
const ESPACAMENTOS_VALIDOS = new Set<string>(['normal', 'compact', 'airy']);
export const FECHAMENTO_DIRETIVA = /^:::\s*(?:end)?\s*$/i;
const CHAVES_APARENCIA = new Set([
  'cortexto',
  'corsecundaria',
  'corfundo',
  'borda',
  'alinhamento',
  'alinhamentoverticalbloco',
  'espaco',
]);

/**
 * Extrai sub-bloco cercado ```json (ou ```ndjson) de dentro de uma diretiva.
 * Retorna o JSON parseado (se houver), as linhas restantes sem o sub-bloco e possíveis erros.
 */
function extrairSubBlocoJson(
  corpo: readonly string[],
  linhaInicioCorpo: number,
  tagsAceitas: readonly ('json' | 'ndjson')[],
  erros: (msg: string, linha: number) => void,
): { json: Record<string, unknown> | null; restante: string[]; linhaJson?: number } {
  const restante: string[] = [];
  let json: Record<string, unknown> | null = null;
  let linhaJson: number | undefined;
  let i = 0;

  while (i < corpo.length) {
    const linha = corpo[i]!;
    const t = linha.trim();
    const mf = ABERTURA_CERCA.exec(t);
    if (mf) {
      const cerca = mf[1]!;
      const lang = (mf[2] ?? '').toLowerCase();
      const linhaAbertura = linhaInicioCorpo + i;
      const conteudo: string[] = [];
      i += 1;
      let fechou = false;
      while (i < corpo.length) {
        if (ehFechamentoCerca(corpo[i]!.trim(), cerca)) {
          fechou = true;
          i += 1;
          break;
        }
        conteudo.push(corpo[i]!);
        i += 1;
      }
      if (!fechou) {
        erros(`Bloco cercado ${cerca}${lang} sem fechamento.`, linhaAbertura);
        return { json, restante, linhaJson };
      }
      if ((tagsAceitas as readonly string[]).includes(lang)) {
        try {
          const parsed = JSON.parse(conteudo.join('\n'));
          if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
            erros(`Sub-bloco ${lang} deve ser um objeto JSON.`, linhaAbertura);
          } else {
            json = { ...(json ?? {}), ...(parsed as Record<string, unknown>) };
            linhaJson = linhaAbertura;
          }
        } catch (err) {
          erros(`JSON inválido no sub-bloco ${lang}: ${(err as Error).message}`, linhaAbertura);
        }
      } else {
        restante.push(linha, ...conteudo, cerca);
      }
      continue;
    }
    restante.push(linha);
    i += 1;
  }

  return { json, restante, linhaJson };
}

function validarChavesJson(
  json: Record<string, unknown> | null,
  permitidas: ReadonlySet<string>,
  linha: number,
  erros: (msg: string, linha: number) => void,
) {
  if (!json) return;
  for (const chave of Object.keys(json)) {
    if (!permitidas.has(chave)) {
      erros(`Campo desconhecido no sub-bloco JSON: "${chave}".`, linha);
    }
  }
}

/** Separa cabeçalho chave-valor (aparência + `oculto` + chaves do tipo) do corpo de uma diretiva. */
function extrairCabecalhoDiretiva(
  linhas: readonly string[],
  linhaBase: number,
  chavesDoTipo: ReadonlySet<string>,
  erros: (msg: string, linha: number) => void,
): {
  kv: Record<string, string>;
  aparencia?: BlockAppearance;
  oculto?: boolean;
  corpoRestante: string[];
} {
  const kv: Record<string, string> = {};
  const ap: Record<string, unknown> = {};
  let oculto: boolean | undefined;
  let i = 0;

  while (i < linhas.length) {
    const linha = linhas[i]!;
    const t = linha.trim();
    if (!t) {
      i += 1;
      break;
    }
    const m = /^([a-zA-ZÀ-ÿ][a-zA-ZÀ-ÿ0-9_-]{0,36}):\s*(.*)$/.exec(t);
    if (!m) break;
    const chaveRaw = m[1]!;
    const chaveNorm = normalizarChave(chaveRaw);
    const valor = m[2]!.trim();

    if (chaveNorm === 'oculto') {
      const b = lerBool(valor);
      if (b !== undefined) oculto = b;
      i += 1;
      continue;
    }
    if (CHAVES_APARENCIA.has(chaveNorm)) {
      if (chaveNorm === 'cortexto') ap.corTexto = valor;
      else if (chaveNorm === 'corsecundaria') ap.corSecundaria = valor;
      else if (chaveNorm === 'corfundo') ap.corFundo = valor;
      else if (chaveNorm === 'borda') ap.borda = valor;
      else if (chaveNorm === 'alinhamento') ap.alinhamento = valor;
      else if (chaveNorm === 'alinhamentoverticalbloco') ap.alinhamentoVertical = valor;
      else if (chaveNorm === 'espaco') {
        const n = lerNum(valor);
        if (n !== undefined) ap.espaco = n;
        else erros(`Valor numérico inválido para espaco: "${valor}".`, linhaBase + i);
      }
      i += 1;
      continue;
    }
    if (chavesDoTipo.has(chaveNorm)) {
      kv[chaveNorm] = valor;
      i += 1;
      continue;
    }
    break;
  }

  let aparencia: BlockAppearance | undefined;
  if (Object.keys(ap).length) {
    const erroAp = validarAparencia(ap);
    if (erroAp) erros(`Aparência inválida: ${erroAp}`, linhaBase);
    else aparencia = ap as BlockAppearance;
  }

  return { kv, aparencia, oculto, corpoRestante: linhas.slice(i) };
}

function anexarAparenciaTitulo(
  aparencia: BlockAppearance | undefined,
  json: Record<string, unknown> | null,
  linha: number,
  erros: (msg: string, linha: number) => void,
): BlockAppearance | undefined {
  if (!json || json.aparenciaTitulo === undefined) return aparencia;
  const combinada: Record<string, unknown> = { ...(aparencia ?? {}), titulo: json.aparenciaTitulo };
  const erroAp = validarAparencia(combinada);
  if (erroAp) {
    erros(`Aparência de título inválida: ${erroAp}`, linha);
    return aparencia;
  }
  return combinada as BlockAppearance;
}

/** Chaves aceitas no sub-bloco JSON (`json`) e no cabeçalho chave-valor (`tipo`) de uma diretiva. */
interface ChavesDaDiretiva {
  json: readonly string[];
  tipo?: readonly string[];
  tags?: readonly ('json' | 'ndjson')[];
}

/** Corpo de uma diretiva de bloco já separado em sub-bloco JSON, cabeçalho chave-valor e aparência. */
interface CorpoDeDiretiva {
  json: Record<string, unknown> | null;
  kv: Record<string, string>;
  aparencia?: BlockAppearance;
  oculto?: boolean;
  corpoRestante: string[];
}

/**
 * Preâmbulo comum das diretivas de bloco, na ordem exigida pelo formato:
 * sub-bloco `json`/`ndjson` → validação das chaves → cabeçalho chave-valor
 * (aparência, `oculto` e chaves do tipo) → aparência de título vinda do JSON.
 */
export function lerCorpoDeDiretiva(
  corpo: readonly string[],
  linhaInicio: number,
  chaves: ChavesDaDiretiva,
  erros: (msg: string, linha: number) => void,
): CorpoDeDiretiva {
  const { json, restante, linhaJson } = extrairSubBlocoJson(
    corpo,
    linhaInicio + 1,
    chaves.tags ?? ['json', 'ndjson'],
    erros,
  );
  validarChavesJson(json, new Set(chaves.json), linhaJson ?? linhaInicio, erros);
  const { kv, aparencia, oculto, corpoRestante } = extrairCabecalhoDiretiva(
    restante,
    linhaInicio + 1,
    new Set(chaves.tipo),
    erros,
  );
  return {
    json,
    kv,
    aparencia: anexarAparenciaTitulo(aparencia, json, linhaJson ?? linhaInicio, erros),
    oculto,
    corpoRestante,
  };
}

/** Parseia cabeçalho de diretiva: `:::tipo #id resto` ou `:::bloco tipo #id resto`. */
export function parsearAberturaDiretiva(
  linhaTrimmed: string,
  linhaNum: number,
  erros: (msg: string, linha: number) => void,
): { nome: string; idExplicito?: string; resto: string } | null {
  if (!linhaTrimmed.startsWith(':::') || FECHAMENTO_DIRETIVA.test(linhaTrimmed)) return null;
  const sem = linhaTrimmed.slice(3).trim();
  if (!sem) return null;
  const tokens = sem.split(/\s+/);
  let nome = tokens[0]!.toLowerCase();
  let idx = 1;
  if ((nome === 'bloco' || nome === 'block') && tokens[1]) {
    nome = tokens[1]!.toLowerCase();
    idx = 2;
  }
  let idExplicito: string | undefined;
  if (tokens[idx]?.startsWith('#')) {
    const candidato = tokens[idx]!.slice(1);
    if (!REGEX_ID_BLOCO.test(candidato)) {
      erros(`ID de bloco inválido "#${candidato}" (use [a-z][a-z0-9-]*).`, linhaNum);
    } else {
      idExplicito = candidato;
    }
    idx += 1;
  }
  const resto = tokens.slice(idx).join(' ').trim();
  return { nome, idExplicito, resto };
}

/** Parseia `:::deck` ou `:::header`. */
export function parsearDiretivaDeck(
  nome: string,
  corpo: readonly string[],
  linhaInicio: number,
  linhaFim: number,
  erros: (msg: string, linha: number) => void,
): CabecalhoParseado {
  const completo = nome === 'deck';
  const { json, restante, linhaJson } = extrairSubBlocoJson(corpo, linhaInicio + 1, ['json', 'ndjson'], erros);
  validarChavesJson(json, new Set(['referencias']), linhaJson ?? linhaInicio, erros);

  let titulo: string | undefined;
  const meta: MetadadosDeck = {};
  let largura: number | undefined;
  let altura: number | undefined;
  const ap: AparenciaDoDeck = {};

  for (let i = 0; i < restante.length; i += 1) {
    const t = restante[i]!.trim();
    if (!t) continue;
    const m = /^([^:]+):\s*(.*)$/.exec(t);
    if (!m) continue;
    const chave = normalizarChave(m[1]!);
    const val = m[2]!.trim();
    if (chave === 'titulo' || chave === 'title') titulo = completo ? val : converterInlineEstendido(val);
    else if (chave === 'autor' || chave === 'author' || chave === 'nome' || chave === 'name') meta.autor = val;
    else if (chave === 'instituicao' || chave === 'institution') meta.instituicao = val;
    else if (chave === 'data' || chave === 'date') meta.data = val;
    else if (chave === 'assunto' || chave === 'subject') meta.assunto = val;
    else if (chave === 'idioma' || chave === 'language') meta.idioma = val;
    else if (chave === 'largura' || chave === 'width') largura = lerNum(val);
    else if (chave === 'altura' || chave === 'height') altura = lerNum(val);
    else if (chave === 'raio') {
      const n = lerNum(val);
      if (n === undefined || n < 0 || n > RAIO_MAXIMO_DOS_BLOCOS)
        erros(`raio deve estar entre 0 e ${RAIO_MAXIMO_DOS_BLOCOS}.`, linhaInicio + 1 + i);
      else ap.raio = n;
    } else if (chave === 'espaco') {
      const n = lerNum(val);
      if (n === undefined || n < 0 || n > ESPACO_MAXIMO_DOS_BLOCOS)
        erros(`espaco deve estar entre 0 e ${ESPACO_MAXIMO_DOS_BLOCOS}.`, linhaInicio + 1 + i);
      else ap.espaco = n;
    } else if (chave === 'margem') {
      const n = lerNum(val);
      if (n === undefined || n < 0 || n > MARGEM_MAXIMA_DO_SLIDE)
        erros(`margem deve estar entre 0 e ${MARGEM_MAXIMA_DO_SLIDE}.`, linhaInicio + 1 + i);
      else ap.margem = n;
    }
  }

  if (json?.referencias && typeof json.referencias === 'object' && !Array.isArray(json.referencias)) {
    meta.referencias = json.referencias as Record<string, string>;
  }

  return {
    ...(titulo !== undefined ? { titulo } : {}),
    ...(Object.keys(meta).length ? { metadados: meta } : {}),
    ...(largura !== undefined && altura !== undefined ? { slideSize: { widthPx: largura, heightPx: altura } } : {}),
    ...(Object.keys(ap).length ? { aparencia: ap } : {}),
    completo,
    explicito: true,
    linhaInicio,
    linhaFim,
  };
}

/** Parseia `:::slide [sNNNNNNN]`. */
export function parsearDiretivaSlide(
  resto: string,
  corpo: readonly string[],
  linhaInicio: number,
  erros: (msg: string, linha: number) => void,
): Partial<SlideParseado> {
  const resultado: Partial<SlideParseado> = { temDiretivaSlide: true };

  if (resto) {
    const tokenId = resto.split(/\s+/)[0]!;
    const mId = REGEX_ID_SLIDE.exec(tokenId);
    if (!mId || tokenId === 's0000000') {
      erros(`ID de slide inválido "${tokenId}" (use s + 7 dígitos, ex.: s0000001).`, linhaInicio);
    } else {
      resultado.idExplicito = Number(mId[1]!);
    }
  }

  const { json, restante, linhaJson } = extrairSubBlocoJson(corpo, linhaInicio + 1, ['json', 'ndjson'], erros);
  validarChavesJson(
    json,
    new Set(['vagas', 'referencias', 'origem', 'fundo', 'notas', 'transicao', 'animacao']),
    linhaJson ?? linhaInicio,
    erros,
  );
  const transicoesValidas = new Set<string>(TRANSITIONS.map((t) => t.id));
  let motionSlide: SlideMotionOverride | undefined;

  let colunas: number[] | undefined;
  let linhasGrade: number[] | undefined;
  let rolagem: boolean | undefined;
  let vagas: Retangulo[] | undefined;
  const areas: string[][] = [];
  let lendoAreas = false;

  for (let i = 0; i < restante.length; i += 1) {
    const linha = restante[i]!;
    const t = linha.trim();
    if (!t) {
      lendoAreas = false;
      continue;
    }
    if (lendoAreas && (/^\s+/.test(linha) || !t.includes(':'))) {
      areas.push(t.split(/\s+/));
      continue;
    }
    lendoAreas = false;

    const m = /^([^:]+):\s*(.*)$/.exec(t);
    if (!m) continue;
    const chave = normalizarChave(m[1]!);
    const val = m[2]!.trim();

    if (chave === 'layout' || chave === 'base') {
      if (!LAYOUTS_VALIDOS.has(val)) erros(`Layout desconhecido: "${val}".`, linhaInicio + 1 + i);
      else resultado.layout = val as LayoutKey;
    } else if (chave === 'categoria' || chave === 'category') resultado.category = val;
    else if (chave === 'rodape' || chave === 'footer') resultado.footer = val;
    else if (chave === 'credito' || chave === 'credit') resultado.credit = val;
    else if (chave === 'espacamento' || chave === 'spacing') {
      if (!ESPACAMENTOS_VALIDOS.has(val)) erros(`Espaçamento inválido: "${val}".`, linhaInicio + 1 + i);
      else resultado.spacing = val as Spacing;
    } else if (chave === 'escalatexto' || chave === 'contentscale') {
      const n = lerNum(val);
      if (n === undefined || n < 0.5 || n > 5) erros(`escalaTexto deve estar entre 0.5 e 5.`, linhaInicio + 1 + i);
      else resultado.contentScale = n;
    } else if (chave === 'cantosretos' || chave === 'square') resultado.square = lerBool(val);
    else if (chave === 'semrotulos') resultado.semRotulos = lerBool(val);
    else if (chave === 'fragmentacaoautomatica' || chave === 'autofragment') resultado.autoFragment = lerBool(val);
    else if (chave === 'oculto' || chave === 'hidden') resultado.hidden = lerBool(val);
    else if (chave === 'marcado' || chave === 'marked') resultado.marked = lerBool(val);
    else if (chave === 'subslide') resultado.subslide = lerBool(val);
    else if (chave === 'transicao' || chave === 'transition') {
      const partes = val.split(/\s+/).filter(Boolean);
      const idTrans = partes[0]?.toLowerCase() ?? '';
      if (!transicoesValidas.has(idTrans)) {
        erros(`Transição desconhecida: "${val}".`, linhaInicio + 1 + i);
      } else {
        const vel = partes[1] !== undefined ? lerNum(partes[1]) : 1;
        const norm = normalizeSlideTransitionOverride({ transition: idTrans, speed: vel ?? 1 });
        if (norm) motionSlide = { ...motionSlide, transition: norm };
      }
    } else if (chave === 'secao') resultado.secao = val;
    else if (chave === 'subsecao') resultado.subsecao = val;
    else if (chave === 'notas' || chave === 'notes') resultado.notes = val;
    else if (chave === 'colunas') colunas = lerListaNumeros(val);
    else if (chave === 'linhas') linhasGrade = lerListaNumeros(val);
    else if (chave === 'rolagem') rolagem = lerBool(val);
    else if (chave === 'areas') {
      lendoAreas = true;
      if (val) areas.push(val.split(/\s+/));
    } else if (chave === 'vagas' && val) {
      try {
        vagas = JSON.parse(val) as Retangulo[];
      } catch {
        erros(`vagas inválido na diretiva :::slide.`, linhaInicio + 1 + i);
      }
    }
  }

  if (json?.notas !== undefined && typeof json.notas === 'string') resultado.notes = json.notas;
  if (json?.vagas !== undefined && Array.isArray(json.vagas)) vagas = json.vagas as Retangulo[];
  if (json?.referencias !== undefined && Array.isArray(json.referencias)) {
    resultado.referencias = json.referencias as SlideReference[];
  }
  if (json?.origem && typeof json.origem === 'object') resultado.origem = json.origem as SlideParseado['origem'];
  if (json?.fundo && typeof json.fundo === 'object') resultado.fundo = json.fundo as SlideParseado['fundo'];
  if (json?.transicao !== undefined) {
    const norm = normalizeSlideTransitionOverride(json.transicao);
    if (norm) motionSlide = { ...motionSlide, transition: norm };
    else erros(`transicao inválida na diretiva :::slide.`, linhaJson ?? linhaInicio);
  }
  if (json?.animacao !== undefined && typeof json.animacao === 'object' && json.animacao !== null) {
    motionSlide = { ...motionSlide, animation: normalizeAnimationSettings(json.animacao) };
  }
  if (motionSlide) resultado.motion = motionSlide;

  if (areas.length || colunas || linhasGrade) {
    const colFinal = colunas ?? (areas[0] ? areas[0].map(() => 1) : [1]);
    const linFinal = linhasGrade ?? (areas.length ? areas.map(() => 1) : [1]);
    const grade: Grade = {
      colunas: colFinal,
      linhas: linFinal,
      areas: areas.length ? areas : [colFinal.map(() => VAZIO)],
      ...(rolagem ? { rolagem: true } : {}),
      ...(vagas !== undefined ? { vagas } : {}),
    };
    const errosGrade = validarGrade(grade);
    if (errosGrade.length) {
      for (const e of errosGrade) erros(`Grade inválida em :::slide: ${e}`, linhaInicio);
    } else {
      resultado.grid = grade;
    }
  }

  return resultado;
}
