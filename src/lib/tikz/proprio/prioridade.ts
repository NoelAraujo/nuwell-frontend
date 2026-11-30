import { validarFiguraModelo } from './modelo.ts';
import type { Figura, TikzMotor } from './modelo.ts';
import type { BlockData } from '../../types.ts';

type DadosFigura = Partial<BlockData['figura']> & Record<string, unknown>;
type EdicaoRasterFigura = NonNullable<BlockData['figura']['edicaoFigura']>;

export type ResolucaoFiguraTikz =
  | { tipo: 'edicao-imagem'; dados: unknown; conflitoModelo: boolean }
  | { tipo: 'modelo'; figura: Figura }
  | { tipo: 'erro-modelo'; mensagem: string; recuperavel: true }
  | { tipo: 'erro-motor'; mensagem: string; recuperavel: true }
  | { tipo: 'erro-fonte'; mensagem: string; recuperavel: true }
  | { tipo: 'tikz'; motor: TikzMotor; tikz: string; bibliotecas: string[]; opcoesLatex?: string }
  | { tipo: 'imagem' };

function objeto(valor: unknown): DadosFigura | null {
  return valor !== null && typeof valor === 'object' && !Array.isArray(valor) ? (valor as DadosFigura) : null;
}

function contem(dados: DadosFigura, chave: string): boolean {
  return Object.prototype.hasOwnProperty.call(dados, chave);
}

function texto(dados: DadosFigura, chave: string): string | undefined {
  return typeof dados[chave] === 'string' ? (dados[chave] as string) : undefined;
}

/** Resolve a apresentação sem alterar os dados persistidos. */
export function resolverPrioridadeFigura(valor: unknown): ResolucaoFiguraTikz {
  const dados = objeto(valor);
  if (!dados) return { tipo: 'imagem' };

  const edicaoImagem = contem(dados, 'edicaoFigura') && dados.edicaoFigura != null;
  const temModelo = contem(dados, 'figuraModelo');
  if (edicaoImagem) {
    return {
      tipo: 'edicao-imagem',
      dados: dados.edicaoFigura,
      conflitoModelo: temModelo,
    };
  }

  if (temModelo) {
    const erro = validarFiguraModelo(dados.figuraModelo);
    if (erro) return { tipo: 'erro-modelo', mensagem: erro, recuperavel: true };
    return { tipo: 'modelo', figura: dados.figuraModelo as Figura };
  }

  const tikz = texto(dados, 'tikz');
  if (tikz === undefined) return { tipo: 'imagem' };
  const motorValor = contem(dados, 'tikzMotor') ? dados.tikzMotor : 'auto';
  if (motorValor !== 'proprio' && motorValor !== 'tex' && motorValor !== 'auto') {
    return { tipo: 'erro-motor', mensagem: 'Motor TikZ inválido.', recuperavel: true };
  }
  const motor: TikzMotor = motorValor;
  if (
    contem(dados, 'tikzBibliotecas') &&
    (!Array.isArray(dados.tikzBibliotecas) || !dados.tikzBibliotecas.every((item) => typeof item === 'string'))
  ) {
    return { tipo: 'erro-fonte', mensagem: 'Lista de bibliotecas TikZ inválida.', recuperavel: true };
  }
  if (contem(dados, 'opcoesLatex') && typeof dados.opcoesLatex !== 'string') {
    return { tipo: 'erro-fonte', mensagem: 'Opções LaTeX inválidas.', recuperavel: true };
  }
  const bibliotecas = (dados.tikzBibliotecas ?? []) as string[];
  const opcoesLatex = texto(dados, 'opcoesLatex');
  return {
    tipo: 'tikz',
    motor,
    tikz,
    bibliotecas,
    ...(opcoesLatex === undefined ? {} : { opcoesLatex }),
  };
}

/** Prepara dados para gravação da edição geométrica sem modificar a entrada. */
export function prepararEdicaoFiguraModelo<T extends DadosFigura>(
  dados: T,
  figuraModelo: Figura,
): Omit<T, 'edicaoFigura'> & { figuraModelo: Figura } {
  const copia = structuredClone(dados);
  const { edicaoFigura: _edicaoImagem, ...preservados } = copia;
  return { ...preservados, figuraModelo: structuredClone(figuraModelo) };
}

/** Prepara dados para gravação da edição raster sem modificar a entrada. */
export function prepararEdicaoFiguraImagem<T extends DadosFigura>(
  dados: T,
  edicaoFigura: EdicaoRasterFigura,
): Omit<T, 'figuraModelo'> & { edicaoFigura: EdicaoRasterFigura } {
  const copia = structuredClone(dados);
  const { figuraModelo: _modelo, ...preservados } = copia;
  return { ...preservados, edicaoFigura: structuredClone(edicaoFigura) };
}
