import type { BlockData } from '../types.ts';

const texto = (value: unknown): value is string => typeof value === 'string';

function validarItens(items: unknown, caminho: string, depth = 0): string[] {
  if (!Array.isArray(items)) return [`${caminho} deve ser uma lista de itens.`];
  if (depth > 16) return [`${caminho} excede 16 níveis de aninhamento.`];
  const erros: string[] = [];
  items.forEach((item, index) => {
    const onde = `${caminho}[${index}]`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      erros.push(`${onde} deve ser um objeto.`);
      return;
    }
    const value = item as Record<string, unknown>;
    if (!texto(value.texto)) erros.push(`${onde}.texto deve ser texto.`);
    if (value.rotulo !== undefined && !texto(value.rotulo)) erros.push(`${onde}.rotulo deve ser texto.`);
    if (value.solucao !== undefined && !texto(value.solucao)) erros.push(`${onde}.solucao deve ser texto.`);
    if (value.ordenadaFilhos !== undefined && typeof value.ordenadaFilhos !== 'boolean')
      erros.push(`${onde}.ordenadaFilhos deve ser booleano.`);
    if (value.filhos !== undefined) erros.push(...validarItens(value.filhos, `${onde}.filhos`, depth + 1));
  });
  return erros;
}

function validarPartes(parts: unknown): string[] {
  if (!Array.isArray(parts)) return ['conteudo da caixa deve ser uma lista.'];
  const erros: string[] = [];
  parts.forEach((part, index) => {
    const onde = `conteudo[${index}]`;
    if (!part || typeof part !== 'object' || Array.isArray(part)) {
      erros.push(`${onde} deve ser um objeto.`);
      return;
    }
    const value = part as Record<string, unknown>;
    if (value.tipo === 'texto') {
      if (!texto(value.texto)) erros.push(`${onde}.texto deve ser texto.`);
    } else if (value.tipo === 'equacao') {
      if (!texto(value.latex)) erros.push(`${onde}.latex deve ser texto.`);
    } else if (value.tipo === 'lista') {
      if (typeof value.ordenada !== 'boolean') erros.push(`${onde}.ordenada deve ser booleano.`);
      erros.push(...validarItens(value.estrutura, `${onde}.estrutura`));
    } else erros.push(`${onde}.tipo não é reconhecido.`);
  });
  return erros;
}

function textoDosItens(items: unknown): string[] {
  if (!Array.isArray(items)) return [];
  return items.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const value = item as Record<string, unknown>;
    const itemText =
      `${texto(value.rotulo) && value.rotulo ? `${value.rotulo} ` : ''}${texto(value.texto) ? value.texto : ''}`.trim();
    return [itemText, ...textoDosItens(value.filhos)].filter(Boolean);
  });
}

/** Sincroniza os campos legados usados por blocos/consumidores antigos. */
export function sincronizarDadosEstruturados(type: string, data: Record<string, unknown>): Record<string, unknown> {
  const next = JSON.parse(JSON.stringify(data)) as Record<string, unknown>;
  if (type === 'lista' && Array.isArray(next.estrutura)) {
    next.itens = next.estrutura.map((item) =>
      item && typeof item === 'object' && texto((item as Record<string, unknown>).texto)
        ? (item as Record<string, string>).texto
        : '',
    );
  }
  if (type === 'caixa' && Array.isArray(next.conteudo)) {
    next.texto = (next.conteudo as Record<string, unknown>[])
      .map((part) => {
        if (part.tipo === 'texto') return texto(part.texto) ? part.texto : '';
        if (part.tipo === 'equacao') return texto(part.latex) ? `$$${part.latex}$$` : '';
        return textoDosItens(part.estrutura).join('\n');
      })
      .filter(Boolean)
      .join('\n');
  }
  if (type === 'figura' && texto(next.tikz) && next.tikz.trim()) next.imagem = '';
  return next;
}

/** Valida os campos estruturados que o contrato base do bloco trata como opacos. */
export function validarEstruturaBeamer(type: string, data: Record<string, unknown>): string[] {
  const erros: string[] = [];
  if (type === 'lista' && data.estrutura !== undefined) erros.push(...validarItens(data.estrutura, 'estrutura'));
  if (type === 'caixa' && data.conteudo !== undefined) erros.push(...validarPartes(data.conteudo));
  if (type === 'figura' && data.tikz !== undefined && !texto(data.tikz)) erros.push('tikz deve ser texto.');
  if (
    type === 'figura' &&
    data.tikzBibliotecas !== undefined &&
    (!Array.isArray(data.tikzBibliotecas) || !data.tikzBibliotecas.every(texto))
  )
    erros.push('tikzBibliotecas deve ser uma lista de textos.');
  return erros;
}

export function validarDadosDeBloco(type: keyof BlockData, data: BlockData[keyof BlockData]): string[] {
  return validarEstruturaBeamer(type, data as unknown as Record<string, unknown>);
}
