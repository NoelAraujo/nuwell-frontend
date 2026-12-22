import { desenhoDaFigura, fontesTikz, guardarLeituraTikz, leituraTikz, type LeituraTikz } from '../../cenas3d/tikz.js';

async function ler(fonte: string): Promise<LeituraTikz> {
  // Só uma cena com TikZ baixa o compilador, que roda em um worker com tempo limitado.
  const [{ prepareTikzSource }, { precisaDeTex }, { compilarTikzProprio }] = await Promise.all([
    import('../../tikz/source.ts'),
    import('../../tikz/proprio/cobertura.ts'),
    import('../../tikz/proprio/execucao.ts'),
  ]);
  try {
    const preparada = prepareTikzSource(fonte);
    const motivo = precisaDeTex(preparada);
    if (motivo) return { erro: motivo.mensagem };
    return { desenho: desenhoDaFigura((await compilarTikzProprio(preparada)).figura) };
  } catch (erro) {
    return { erro: erro instanceof Error ? erro.message : String(erro) };
  }
}

/** Lê o TikZ que a cena usa e ainda não foi lido. Sem nada a ler devolve null, e a cena pode ser desenhada já. */
export function prepararTikz(cena: Parameters<typeof fontesTikz>[0]): Promise<void> | null {
  // Uma fonte com erro é tentada de novo: a falha pode ter sido do worker, não do texto.
  const faltam = fontesTikz(cena).filter((fonte) => !leituraTikz(fonte)?.desenho);
  if (!faltam.length) return null;
  return Promise.all(faltam.map(async (fonte) => guardarLeituraTikz(fonte, await ler(fonte)))).then(() => undefined);
}

/** Leituras prontas que o HTML exportado leva no lugar do compilador. */
export const leiturasDaCena = (cena: Parameters<typeof fontesTikz>[0]): [string, LeituraTikz][] =>
  fontesTikz(cena).flatMap((fonte) => {
    const leitura = leituraTikz(fonte);
    return leitura ? [[fonte, leitura]] : [];
  });
