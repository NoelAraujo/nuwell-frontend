// Desenhos em TikZ usados pelas peças. O compilador é grande demais para vir com o catálogo: quem monta a cena lê
// as fontes antes (blocos/cena3d/tikz.ts) e guarda aqui o resultado, que a peça consulta na hora de desenhar.
// O HTML exportado recebe as leituras prontas, sem compilador.
import { defaultsOf, itemOf } from './catalog/registro.js';

const CORES = {
  azul: '#326dd7',
  vermelho: '#dc4431',
  laranja: '#e58a2f',
  amarelo: '#d9a514',
  verde: '#119678',
  ciano: '#2b9fc4',
  roxo: '#7a54c7',
  rosa: '#cf4f8f',
  cinza: '#8a94a6',
};
/** Folga entre o fim de um pedaço e o começo do próximo, em unidades do desenho. */
const EMENDA = 1e-3;
const COR_PADRAO = '#485677';
const leituras = new Map();
let lerAgora = null;

const arredondar = (p) => p.map((v) => Math.round(v * 1e4) / 1e4);

const distancia = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
/** Os trechos do código se sobrepõem: um `plot` aponta só para a parte dele dentro do `\draw`. */
const mesmoComando = (a, b) => !!a && !!b && a[0] < b[1] && b[0] < a[1];

/** Curvas e pontos de uma figura compilada (`tikz/proprio/modelo.ts`), em unidades do desenho. */
function desenhoDaFigura({ elementos }) {
  const [curvas, pontos] = [[], []];
  let anterior = null;
  for (const e of elementos) {
    if (e.oculto) continue;
    if (e.tipo !== 'traco') {
      pontos.push({ ponto: arredondar(e.centro ?? e.pos), texto: e.tex ?? '', raio: e.raio ?? 0 });
      continue;
    }
    for (const trecho of e.trechos) {
      const lugares = (trecho.fechado ? [...trecho.pontos, trecho.pontos[0]] : trecho.pontos).map(arredondar);
      if (lugares.length < 2) continue;
      // O compilador parte um `\draw` em arcos, plots e retas. Quem escreveu vê uma curva só, e o corpo segue por ela.
      if (
        anterior &&
        mesmoComando(anterior.origem, e.origem) &&
        distancia(anterior.curva.pontos.at(-1), lugares[0]) < EMENDA
      ) {
        anterior.curva.pontos.push(...lugares.slice(1));
        anterior.curva.seta ||= !!e.setaFim;
        continue;
      }
      const curva = {
        nome: `Curva ${curvas.length + 1}`,
        cor: e.cor || CORES[e.papel] || COR_PADRAO,
        seta: !!e.setaFim,
        pontos: lugares,
      };
      curvas.push(curva);
      anterior = { curva, origem: e.origem };
    }
  }
  if (!curvas.length && !pontos.length) throw Error('Não encontrei curvas nem pontos no TikZ.');
  return { curvas, pontos };
}

/** `{ desenho }`, `{ erro }` ou undefined, quando a fonte ainda não foi lida. */
function leituraTikz(fonte) {
  if (!leituras.has(fonte) && lerAgora) {
    try {
      guardarLeituraTikz(fonte, { desenho: desenhoDaFigura(lerAgora(fonte)) });
    } catch (e) {
      guardarLeituraTikz(fonte, { erro: e.message });
    }
  }
  return leituras.get(fonte);
}
const guardarLeituraTikz = (fonte, leitura) => void leituras.set(fonte, leitura);
/** Compilador síncrono, para quem já o tem carregado (o editor offline). */
const usarLeitorTikz = (compilar) => void (lerAgora = compilar);

/** Fontes TikZ que a cena mostra em alguma etapa. */
function fontesTikz({ objetos, etapas }) {
  const fontes = new Set();
  for (const objeto of objetos) {
    const definicao = itemOf(objeto);
    const campos = definicao?.params?.filter((p) => p.linguagem === 'tikz') ?? [];
    if (!campos.length) continue;
    for (const params of [objeto.params, ...etapas.map((e) => e.params?.[objeto.id])]) {
      const valores = { ...defaultsOf(definicao), ...params };
      for (const p of campos) if (p.when?.(valores) ?? true) fontes.add(String(valores[p.key]));
    }
  }
  return [...fontes];
}

export { desenhoDaFigura, fontesTikz, guardarLeituraTikz, leituraTikz, usarLeitorTikz };
