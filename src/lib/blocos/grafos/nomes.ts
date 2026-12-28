import type { ArestaGrafo, DadosGrafos, VerticeGrafo } from '../../grafos/tipos.ts';

const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Posição do vértice na sequência: `v3` é sempre o terceiro, mesmo depois de apagar o segundo. */
function ordem(v: VerticeGrafo, indice: number) {
  const n = /^v(\d+)$/.exec(v.id)?.[1];
  return n ? Number(n) - 1 : indice;
}

/** Texto desenhado no nó; vazio quando o grafo está sem rótulos. O rótulo do autor sempre vence. */
export function nomeVertice(d: Pick<DadosGrafos, 'nomes'>, v: VerticeGrafo, indice: number): string {
  if (v.rotulo) return v.rotulo;
  if (d.nomes === 'nenhum') return '';
  const n = ordem(v, indice);
  if (d.nomes === 'numeros') return String(n + 1);
  if (d.nomes === 'letras') return ALFABETO[n % 26]! + (n >= 26 ? Math.floor(n / 26) : '');
  return v.id;
}

/** Texto da ligação: o escrito pelo autor, acompanhado do peso só quando o peso diz algo (diferente de 1). */
export function textoAresta(d: Pick<DadosGrafos, 'pesos'>, a: ArestaGrafo): string {
  if (a.rotulo === '') return '';
  if (a.rotulo) return d.pesos && a.peso !== 1 ? `${a.rotulo} ${a.peso}` : a.rotulo;
  return String(a.peso);
}

/** O que foi digitado no campo da ligação: número é peso; qualquer outra coisa é texto. */
export function arestaDeTexto(texto: string): Pick<ArestaGrafo, 'peso' | 'rotulo'> {
  const limpo = texto.trim();
  const numero = Number(limpo.replace(',', '.'));
  if (limpo && Number.isFinite(numero) && numero >= 0) return { peso: numero, rotulo: undefined };
  return { peso: 1, rotulo: limpo };
}
