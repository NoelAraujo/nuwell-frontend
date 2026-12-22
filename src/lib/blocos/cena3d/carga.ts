import type { CenaMotor, IdDisciplina } from '../../cenas3d/tipos.ts';
import { disciplinasDe, type DadosCena3d } from './modelo.ts';

// Tudo o que é pesado das cenas 3D (Three.js, motor, catálogo de uma disciplina) entra só por aqui, com
// `import()`: o pacote inicial do deck não os contém. Cada pedido é memorizado e uma falha não fica guardada.

function uma<T>(baixar: () => Promise<T>): () => Promise<T> {
  let pedido: Promise<T> | null = null;
  return () => {
    pedido ??= baixar().catch((erro: unknown) => {
      pedido = null;
      throw erro;
    });
    return pedido;
  };
}

export const carregarMotor = uma(() => import('../../cenas3d/motor/motor.ts'));
export const carregarMontagem = uma(() => import('../../cenas3d/montagem.ts'));
const carregarCatalogo = uma(() => import('../../cenas3d/carregar.js'));

export async function carregarDisciplinas(ids: IdDisciplina[]) {
  return (await carregarCatalogo()).carregarDisciplinas(ids);
}

const carregarTikz = uma(() => import('./tikz.ts'));
const carregarImagens = uma(() => import('./imagens.ts'));

/** A cena do bloco pronta para o motor, com as disciplinas baixadas, o TikZ lido e as imagens do `projeto` abertas. */
export async function carregarConteudo(
  dados: Pick<DadosCena3d, 'cena' | 'montagem'>,
  projeto?: string,
): Promise<CenaMotor | undefined> {
  const [disciplinas, { motorDeCena, motorDeMontagem }, { prepararTikz }, { prepararImagens }] = await Promise.all([
    carregarDisciplinas(disciplinasDe(dados)),
    carregarMontagem(),
    carregarTikz(),
    carregarImagens(),
  ]);
  const pronta = disciplinas.flatMap((d) => d.scenes).find((c) => c.id === dados.cena);
  const conteudo = dados.montagem ? motorDeMontagem(dados.montagem) : pronta && motorDeCena(pronta);
  if (conteudo) await Promise.all([prepararTikz(conteudo), prepararImagens(conteudo, projeto)]);
  return conteudo;
}
/** O que o HTML exportado precisa levar junto com os dados: o TikZ já lido. */
export async function carregarLeiturasTikz(dados: Pick<DadosCena3d, 'cena' | 'montagem'>) {
  const [conteudo, { leiturasDaCena }] = await Promise.all([carregarConteudo(dados), carregarTikz()]);
  return conteudo ? leiturasDaCena(conteudo) : [];
}

/** Pôster 16:9 da primeira etapa de uma cena pronta, gerado na exportação das cenas. */
export const urlDoPoster = (cena: string) => `${import.meta.env.BASE_URL}cenas3d/${cena}.webp`;
