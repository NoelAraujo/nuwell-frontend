import type { DadosDeducao, LinhaConta, PassoDeducao } from './tipos.ts';

export interface QuadroDeducao {
  passo: number;
  fase: 'limpa' | 'nota' | 'conta';
  /** Linha da conta à parte; 0 é o próprio alvo. */
  linha?: number;
}

export const linhasDaConta = (passo: PassoDeducao): LinhaConta[] =>
  (passo.conta ?? []).map((l) => (typeof l === 'string' ? { latex: l } : l)).filter((l) => l.latex.trim());

const semDestaques = (latex: string) =>
  latex.replace(/\\textcolor\s*\{[^}]*\}|\\alvo(?![a-zA-Z])/g, '').replace(/[\s{}]/g, '');
export const mesmaFormula = (a: string, b: string) => semDestaques(a) === semDestaques(b);

const temNota = (passo: PassoDeducao) =>
  Boolean(passo.nota?.trim() || passo.regras?.some((r) => r.latex.trim()) || passo.latex.includes('\\alvo'));

/** Um quadro por clique. O slide conta os cliques e o palco desenha a partir desta mesma lista. */
export function quadrosDeducao({ modo, passos, independentes }: DadosDeducao): QuadroDeducao[] {
  const quadros: QuadroDeducao[] = [];
  passos.forEach((dados, passo) => {
    const ultimo = passo === passos.length - 1;
    // A mesma fórmula, só com outro termo marcado ou colorido: vai direto à próxima nota, sem um clique que nada muda.
    const junto = independentes && Boolean(dados.nota?.trim());
    if (!junto && (ultimo || !passo || !mesmaFormula(passos[passo - 1]!.latex, dados.latex)))
      quadros.push({ passo, fase: 'limpa' });
    if (ultimo) {
      if (dados.nota?.trim()) quadros.push({ passo, fase: 'nota' });
      return;
    }
    const conta = modo === 'conta' ? linhasDaConta(dados) : [];
    if (conta.length) for (let linha = 0; linha <= conta.length; linha++) quadros.push({ passo, fase: 'conta', linha });
    else if (temNota(dados)) quadros.push({ passo, fase: 'nota' });
  });
  return quadros.length ? quadros : [{ passo: 0, fase: 'limpa' }];
}

export const deducaoAtiva = (dados?: { deducao?: DadosDeducao } | null): DadosDeducao | undefined =>
  dados?.deducao?.ativo && dados.deducao.passos.length ? dados.deducao : undefined;
