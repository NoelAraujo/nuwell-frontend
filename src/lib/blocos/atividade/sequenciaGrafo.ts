/**
 * Atividade "sequência no grafo": o aluno toca nos vértices, um depois do outro.
 *
 * O backend não conhece a modalidade. Ela viaja como `open-response.text`: o desenho do grafo vai no
 * enunciado (`<pre class="atv-grafo">`) e a resposta volta como texto (`A → B → C`). O gabarito não é
 * enviado aos alunos.
 */
import { projetarPontosSvg } from '../grafos/svg.ts';
import { quadrosGrafo } from '../../grafos/algoritmos.ts';
import type { AlgoritmoGrafo, DadosGrafos } from '../../grafos/tipos.ts';

export const SEPARADOR_SEQUENCIA = ' → ';
/** Acima disto o backend tira o HTML da resposta (`INLINE_PROMPT_HTML_LIMIT`) e o aluno ficaria sem o grafo. */
export const LIMITE_HTML_SEQUENCIA = 8192;

export interface VerticeDoMapa {
  id: string;
  rotulo: string;
  x: number;
  y: number;
}

export interface MapaGrafo {
  v: VerticeDoMapa[];
  /** `[índice de origem, índice de destino, peso?]` */
  a: [number, number, number?][];
  dirigido: boolean;
  /** Vértice que já começa marcado na tela do aluno. */
  inicio?: string;
}

export function mapaDoGrafo(dados: DadosGrafos, gabarito: readonly string[] = []): MapaGrafo {
  const pontos = projetarPontosSvg(dados);
  const indices = new Map(dados.vertices.map((v, i) => [v.id, i]));
  return {
    v: dados.vertices.map((v) => ({
      id: v.id,
      rotulo: v.rotulo || v.id,
      x: Math.round(pontos.get(v.id)?.x ?? 0),
      y: Math.round(pontos.get(v.id)?.y ?? 0),
    })),
    a: dados.arestas.flatMap((aresta): MapaGrafo['a'] => {
      const de = indices.get(aresta.de);
      const para = indices.get(aresta.para);
      if (de === undefined || para === undefined) return [];
      return [dados.pesos ? [de, para, aresta.peso] : [de, para]];
    }),
    dirigido: dados.dirigido,
    ...(dados.origem && gabarito[0] === dados.origem ? { inicio: dados.origem } : {}),
  };
}

/** Raio do vértice nos desenhos do aluno e do mapa de calor. */
export const RAIO_VERTICE = 34;

/** `viewBox` que enquadra os vértices com folga para o raio e o selo. */
export function areaDoMapa(mapa: MapaGrafo) {
  const xs = mapa.v.map((v) => v.x);
  const ys = mapa.v.map((v) => v.y);
  const margem = 56;
  const x = Math.min(...xs) - margem;
  const y = Math.min(...ys) - margem;
  return { x, y, largura: Math.max(...xs) - x + margem, altura: Math.max(...ys) - y + margem };
}

const escapar = (texto: string) => texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const desescapar = (texto: string) => texto.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

export const htmlDoMapa = (mapa: MapaGrafo): string => `<pre class="atv-grafo">${escapar(JSON.stringify(mapa))}</pre>`;

const MARCADOR = /<pre class="atv-grafo">([\s\S]*?)<\/pre>/;

const finito = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/** Separa o grafo do restante do enunciado. Conteúdo malformado é tratado como ausência de grafo. */
export function lerMapa(html: string | undefined | null): { mapa: MapaGrafo; html: string } | null {
  const achado = html ? MARCADOR.exec(html) : null;
  if (!html || !achado) return null;
  try {
    const mapa = JSON.parse(desescapar(achado[1]!)) as MapaGrafo;
    const valido =
      Array.isArray(mapa.v) &&
      mapa.v.length > 0 &&
      mapa.v.every((v) => typeof v.id === 'string' && typeof v.rotulo === 'string' && finito(v.x) && finito(v.y)) &&
      Array.isArray(mapa.a) &&
      mapa.a.every((a) => Array.isArray(a) && mapa.v[a[0]] !== undefined && mapa.v[a[1]] !== undefined);
    return valido ? { mapa, html: html.replace(MARCADOR, '') } : null;
  } catch {
    return null;
  }
}

export const escreverSequencia = (ids: readonly string[]): string => ids.join(SEPARADOR_SEQUENCIA);

/** Aceita o texto enviado pelo aluno e também o que o professor digita (`A, B, C` ou `A -> B`). */
export const lerSequencia = (texto: string): string[] =>
  texto
    .split(/\s*(?:→|->|,|;)\s*/)
    .map((id) => id.trim())
    .filter(Boolean);

export type TipoGabarito = 'ordem' | 'caminho';

/** Gabarito calculado pelo próprio algoritmo do bloco de grafos. Sem caminho até o destino, devolve `[]`. */
export function gabaritoDoAlgoritmo(dados: DadosGrafos, algoritmo: AlgoritmoGrafo, tipo: TipoGabarito): string[] {
  const quadros = quadrosGrafo({ ...dados, algoritmo });
  const ultimo = quadros.at(-1);
  const indices = (tipo === 'caminho' ? ultimo?.rota : ultimo?.visited) ?? [];
  return indices.flatMap((i) => dados.vertices[i]?.id ?? []);
}

/** Junta respostas iguais, da mais frequente para a menos frequente. */
export function agruparRespostas(respostas: readonly { aluno: string; texto: string }[]) {
  const grupos = new Map<string, { sequencia: string[]; alunos: string[] }>();
  for (const { aluno, texto } of respostas) {
    const sequencia = lerSequencia(texto);
    const chave = escreverSequencia(sequencia);
    const grupo = grupos.get(chave) ?? { sequencia, alunos: [] };
    grupo.alunos.push(aluno);
    grupos.set(chave, grupo);
  }
  return [...grupos]
    .map(([texto, grupo]) => ({ texto, ...grupo }))
    .sort((a, b) => b.alunos.length - a.alunos.length || a.texto.localeCompare(b.texto));
}

/** Em cada vértice, quantos alunos o marcaram, sem importar a ordem nem de onde vieram. */
export function acessosPorVertice(sequencias: readonly (readonly string[])[]): Map<string, number> {
  const acessos = new Map<string, number>();
  for (const sequencia of sequencias) {
    for (const id of new Set(sequencia)) acessos.set(id, (acessos.get(id) ?? 0) + 1);
  }
  return acessos;
}

/** Máximo de degraus de cor no mapa de calor (sem contar o zero, que fica vazio). */
export const MAX_FAIXAS_DE_CALOR = 5;

export interface FaixaDeCalor {
  de: number;
  ate: number;
  /** Intensidade da cor, de 0 (mais fraca) a 4 (mais forte). */
  tom: number;
}

/**
 * Degraus da escala de calor para `total` respostas: até 5 alunos, um degrau por valor; acima disso,
 * 5 faixas de números inteiros com larguras que diferem no máximo em 1. O último degrau usa sempre o
 * tom mais forte.
 */
export function faixasDeCalor(total: number): FaixaDeCalor[] {
  const quantas = Math.max(0, Math.min(MAX_FAIXAS_DE_CALOR, Math.floor(total)));
  return Array.from({ length: quantas }, (_, i) => ({
    de: Math.round((i * total) / quantas) + 1,
    ate: Math.round(((i + 1) * total) / quantas),
    tom: quantas === 1 ? 4 : Math.round((i * 4) / (quantas - 1)),
  }));
}
