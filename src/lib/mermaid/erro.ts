/** Erros tipados do renderizador Mermaid. O bloco mostra `mensagem` ao usuário. */
export type CodigoErroMermaid = 'fonte-vazia' | 'fonte-longa' | 'sintaxe' | 'tempo' | 'renderizacao' | 'sanitizacao';

export interface OpcoesErroMermaid {
  detalhe?: string;
  cause?: unknown;
}

/** Erro previsível do Mermaid: a fonte é do usuário, então falhar não pode derrubar o deck. */
export class ErroMermaid extends Error {
  readonly codigo: CodigoErroMermaid;
  readonly detalhe?: string;

  constructor(codigo: CodigoErroMermaid, mensagem: string, opcoes: OpcoesErroMermaid = {}) {
    super(mensagem, opcoes.cause === undefined ? undefined : { cause: opcoes.cause });
    this.name = 'ErroMermaid';
    this.codigo = codigo;
    this.detalhe = opcoes.detalhe;
  }
}

/** Texto curto e útil a partir do erro do parser (que costuma trazer linha e trecho). */
export function detalheDoErro(cause: unknown): string {
  const bruto = cause instanceof Error ? cause.message : String(cause ?? '');
  const limpo = bruto.replace(/\r\n?/g, '\n').trim();
  if (!limpo) return 'erro desconhecido';
  const linhas = limpo
    .split('\n')
    .map((linha) => linha.trimEnd())
    .filter(Boolean);
  const primeira = linhas[0] ?? limpo;
  const linha = /(?:parse error|error)\s+on\s+line\s+(\d+)/i.exec(primeira)?.[1];
  const resumo = primeira
    .replace(/^parse error on line \d+:\s*/i, '')
    .replace(/^error:\s*/i, '')
    .slice(0, 220);
  if (linha && !resumo) return `linha ${linha}`;
  return linha ? `linha ${linha}: ${resumo}` : resumo;
}

/** Erro do Mermaid pronto para o usuário. */
export function erroDeRenderizacao(cause: unknown, detalhe = detalheDoErro(cause)): ErroMermaid {
  const bruto = cause instanceof Error ? cause.message : String(cause ?? '');
  const sintaxe = /parse|syntax|lexical|expecting|unexpected|invalid/i.test(`${bruto}\n${detalhe}`);
  return new ErroMermaid(
    sintaxe ? 'sintaxe' : 'renderizacao',
    sintaxe ? `Sintaxe Mermaid inválida (${detalhe}).` : `Não foi possível renderizar o diagrama Mermaid (${detalhe}).`,
    { detalhe, cause },
  );
}
