import { completarDadosGrafos, validarDadosGrafos } from './modelo.ts';
import type { DadosGrafos, VerticeGrafo, ArestaGrafo } from './modelo.ts';

type Fonte = NonNullable<DadosGrafos['figuraTikz']>;
const numero = String.raw`[+-]?(?:\d+(?:\.\d*)?|\.\d+)`;
const nome = String.raw`\(([\w:-]+)\)\s*`;
const opcoes = String.raw`(?:\[([^\[\]{};]*)\]\s*)?`;
const no = new RegExp(
  String.raw`^\\node\s*${opcoes}${nome}at\s*\(\s*(${numero})\s*,\s*(${numero})\s*\)\s*\{([^{}\\]*)\}$`,
);
const linha = new RegExp(
  String.raw`^\\draw\s*${opcoes}${nome}(?:--|edge)\s*${opcoes}(?:node\s*${opcoes}\{\s*([^{}]+?)\s*\}\s*)?${nome}$`,
);
const valor = new RegExp('^' + numero + '$');

function simples(op: string) {
  return op
    .split(',')
    .every((s) =>
      /^(?:|circle|rectangle|draw|thick|thin|very thick|dashed|solid|rounded corners|black|blue|red|green|gray|white|(?:fill|draw|text|color|minimum size|inner sep|line width|scale|>)\s*=\s*[\w.! -]+)$/.test(
        s.trim(),
      ),
    );
}

function rotulo(s: string) {
  return s
    .trim()
    .replace(/^\$([^$]+)\$$/, '$1')
    .trim();
}

/** Reconhece o desenho completo, sem executar TeX nem descartar comandos desconhecidos. */
export function grafoDeTikz(fonte: Fonte): DadosGrafos | null {
  if (fonte.tikz.length > 150000 || fonte.tikz.includes('\\%')) return null;
  const src = fonte.tikz.replace(/%[^\n]*/g, '').trim();
  const ambiente =
    /^(?:\\usetikzlibrary\{[\w.,\s-]+\}\s*)*\\begin\{tikzpicture\}\s*(?:\[([^\[\]{};]*)\])?([\s\S]*)\\end\{tikzpicture\}$/.exec(
      src,
    );
  if (!ambiente || !simples(ambiente[1] ?? '')) return null;
  const comandos = ambiente[2]!.split(';');
  if (comandos.pop()?.trim()) return null;
  const vertices: VerticeGrafo[] = [];
  const arestas: ArestaGrafo[] = [];
  let dirigido: boolean | undefined;
  let pesos: boolean | undefined;
  for (const parte of comandos) {
    const comando = parte.trim();
    if (comando.length > 2048) return null;
    const v = no.exec(comando);
    if (v) {
      if (!simples(v[1] ?? '') || vertices.length >= 64) return null;
      vertices.push({ id: v[2]!, x: Number(v[3]), y: Number(v[4]), z: 0, rotulo: rotulo(v[5]!) || v[2]! });
      continue;
    }
    const a = linha.exec(comando);
    if (
      !a ||
      (a[4] &&
        !a[4]
          .split(',')
          .every(
            (op) =>
              /^(above|below|left|right|midway|near start|near end|sloped|pos=[.0-9]+)$/.test(op.trim()) || simples(op),
          ))
    )
      return null;
    const estilo = [a[1], a[3]]
      .filter(Boolean)
      .join(',')
      .split(',')
      .map((s) => s.trim());
    const setas: string[] = estilo.filter((s) => s === '->' || s === '<-');
    if (setas.length > 1 || !estilo.every((s) => setas.includes(s) || simples(s))) return null;
    const seta = setas[0];
    const peso = a[5] === undefined ? undefined : rotulo(a[5]);
    if (peso !== undefined && (!valor.test(peso) || !Number.isFinite(Number(peso)))) return null;
    dirigido ??= !!seta;
    pesos ??= peso !== undefined;
    if (dirigido !== !!seta || pesos !== (peso !== undefined)) return null;
    const [de, para] = seta === '<-' ? [a[6]!, a[2]!] : [a[2]!, a[6]!];
    arestas.push({ de, para, peso: Number(peso ?? 1) });
  }
  if (!arestas.length || vertices.length < 2) return null;
  const dados = completarDadosGrafos({
    vertices,
    arestas,
    dirigido,
    pesos,
    figuraTikz: fonte,
    modoInicial: 'demonstrar',
  });
  return validarDadosGrafos(dados) ? null : dados;
}

/** Só tematiza círculos sem estilo explícito. Um diagrama decorado conserva a intenção do autor. */
export function verticesTematicosTikz(tikz: string): number {
  if (!tikz || !tikz.includes('circle') || tikz.lastIndexOf('\\node') > tikz.indexOf('\\draw')) return 0;
  const grafo = grafoDeTikz({ tikz, alt: '', legenda: '' });
  if (!grafo) return 0;
  const nos = [...tikz.matchAll(/\\node\s*\[([^\]]+)\]/g)];
  if (
    nos.length !== grafo.vertices.length ||
    !nos.every((m) => ['circle,draw', 'draw,circle'].includes(m[1]!.replace(/\s/g, '')))
  )
    return 0;
  if (/\\begin\{tikzpicture\}\s*\[|\\draw\s*\[(?!\s*(?:->|<-)\s*\])|edge\s*\[/.test(tikz)) return 0;
  return nos.length;
}
