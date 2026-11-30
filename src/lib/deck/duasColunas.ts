import { maskMathText } from '../math/mathText.ts';
import { ordemDeLeitura, validarGrade, type Grade } from './grade.ts';
import type { Block, BlockId, Slide } from '../types';

export type ResultadoDuasColunas =
  { ok: true; slide: Slide; reason: string; blocoDividido?: string } | { ok: false; reason: string };

interface Fronteira {
  inicio: number;
  fim: number;
}

/**
 * Planeja uma composição em duas colunas sem alterar o slide original.
 * Um único texto pode ser cortado entre parágrafos; duas seções compatíveis
 * permanecem inteiras e lado a lado. Fórmulas delimitadas são mascaradas antes
 * de procurar fronteiras, para não cortar dentro de matemática multilinha.
 */
export function planejarDuasColunas(slide: Slide): ResultadoDuasColunas {
  try {
    if (!slideValido(slide)) return { ok: false, reason: 'Os dados do slide estão incompletos ou inválidos.' };
    const ordem = ordemDeLeitura(slide.grid);
    if (ordem.length !== slide.blocks.length || slide.blocks.some((block) => !ordem.includes(block.id))) {
      return {
        ok: false,
        reason: 'Todos os blocos precisam estar visíveis na grade; revise blocos ocultos manualmente.',
      };
    }

    const titulos = slide.blocks.filter(
      (block): block is Extract<Block, { type: 'titulo' }> => block.type === 'titulo',
    );
    if (titulos.length > 1)
      return { ok: false, reason: 'Há mais de um título; a composição em duas colunas exige no máximo um.' };
    const titulo = titulos[0];
    const corpos = ordem.filter((id) => id !== titulo?.id).map((id) => slide.blocks.find((block) => block.id === id)!);
    if (titulo && ordem[0] !== titulo.id) {
      return {
        ok: false,
        reason: 'O título não é o primeiro bloco na ordem de leitura; revise a composição manualmente.',
      };
    }

    if (corpos.length === 1 && corpos[0]!.type === 'texto') {
      return dividirTexto(slide, titulo, corpos[0]);
    }
    if (
      corpos.length === 2 &&
      corpos.some((block) => block.type === 'texto') &&
      corpos.every((block) => block.type === 'texto' || block.type === 'equacao')
    ) {
      const resultado = copiar(slide);
      resultado.layout = 'columns';
      resultado.grid = criarGrade(ordem, titulo?.id);
      if (validarGrade(resultado.grid).length)
        return { ok: false, reason: 'Não foi possível criar uma grade válida para as duas colunas.' };
      return {
        ok: true,
        slide: resultado,
        reason: 'Duas seções relacionadas permanecem inteiras em colunas paralelas.',
      };
    }

    return {
      ok: false,
      reason:
        'A divisão automática exige um texto com parágrafos ou dois blocos compatíveis (texto com equação ou outro texto).',
    };
  } catch {
    return { ok: false, reason: 'Não foi possível analisar o conteúdo com segurança; revise a divisão manualmente.' };
  }
}

function dividirTexto(
  slide: Slide,
  titulo: Extract<Block, { type: 'titulo' }> | undefined,
  bloco: Extract<Block, { type: 'texto' }>,
): ResultadoDuasColunas {
  const texto = bloco.data.texto;
  if (typeof texto !== 'string' || !texto.trim())
    return { ok: false, reason: 'O bloco de texto está vazio ou incompleto.' };
  const mascarado = maskMathText(texto);
  const normalizado = mascarado.replace(/\r\n/g, '\n');
  if (/\n{3,}|\n[ \t]+\n/.test(normalizado)) {
    return { ok: false, reason: 'Há linhas vazias ambíguas; ajuste os parágrafos antes de distribuir em colunas.' };
  }
  const fronteiras: Fronteira[] = [];
  const regex = /\r\n\r\n|\n\n/g;
  for (const match of mascarado.matchAll(regex)) {
    const inicio = match.index!;
    fronteiras.push({ inicio, fim: inicio + match[0].length });
  }
  if (!fronteiras.length)
    return { ok: false, reason: 'O texto não tem uma fronteira explícita entre parágrafos fora de matemática.' };

  const fronteira = fronteiras
    .filter((item) => texto.slice(0, item.inicio).trim() && texto.slice(item.fim).trim())
    .sort((a, b) => Math.abs(a.inicio - (texto.length - a.fim)) - Math.abs(b.inicio - (texto.length - b.fim)))[0];
  if (!fronteira) return { ok: false, reason: 'A fronteira entre parágrafos deixaria uma coluna vazia.' };

  const esquerda = texto.slice(0, fronteira.inicio);
  const delimitador = texto.slice(fronteira.inicio, fronteira.fim);
  const direita = texto.slice(fronteira.fim);
  if (esquerda + delimitador + direita !== texto)
    return { ok: false, reason: 'Não foi possível preservar exatamente o texto original.' };

  const ids = new Set(slide.blocks.map((block) => block.id));
  const novoId = idLivre(`${bloco.id}-coluna-2`, ids);
  const esquerdaBlock = copiar(bloco);
  esquerdaBlock.data = { ...esquerdaBlock.data, texto: esquerda };
  const direitaBlock = copiar(bloco);
  direitaBlock.id = novoId;
  direitaBlock.data = { ...direitaBlock.data, texto: direita };

  const blocks: Block[] = [];
  for (const item of slide.blocks) {
    blocks.push(item.id === bloco.id ? esquerdaBlock : copiar(item));
    if (item.id === bloco.id) blocks.push(direitaBlock);
  }
  const ordem = ordemDeLeitura(slide.grid).flatMap((id) => (id === bloco.id ? [bloco.id, novoId] : [id]));
  const resultado = copiar(slide);
  resultado.layout = 'columns';
  resultado.blocks = blocks;
  resultado.grid = criarGrade(ordem, titulo?.id);
  if (validarGrade(resultado.grid).length)
    return { ok: false, reason: 'Não foi possível criar uma grade válida para as duas colunas.' };
  return {
    ok: true,
    slide: resultado,
    reason:
      'O texto foi separado entre parágrafos completos; o título ocupa a faixa superior e cada coluna mantém a sequência original.',
    blocoDividido: bloco.id,
  };
}

function criarGrade(ordem: readonly BlockId[], tituloId?: BlockId): Grade {
  const corpos = ordem.filter((id) => id !== tituloId);
  if (tituloId) {
    return {
      colunas: [1, 1],
      linhas: [0.22, 0.78],
      areas: [
        [tituloId, tituloId],
        [corpos[0]!, corpos[1]!],
      ],
    };
  }
  return { colunas: [1, 1], linhas: [1], areas: [[corpos[0]!, corpos[1]!]] };
}

function slideValido(slide: Slide): boolean {
  return Boolean(
    slide &&
    typeof slide === 'object' &&
    Number.isSafeInteger(slide.id) &&
    slide.id > 0 &&
    typeof slide.layout === 'string' &&
    Array.isArray(slide.blocks) &&
    slide.blocks.length >= 1 &&
    slide.grid &&
    Array.isArray(slide.grid.colunas) &&
    Array.isArray(slide.grid.linhas) &&
    Array.isArray(slide.grid.areas) &&
    validarGrade(slide.grid).length === 0 &&
    slide.blocks.every(
      (block) =>
        block && typeof block.id === 'string' && block.id.length > 0 && block.data && typeof block.data === 'object',
    ) &&
    new Set(slide.blocks.map((block) => block.id)).size === slide.blocks.length,
  );
}

function idLivre(base: string, existentes: ReadonlySet<string>): string {
  if (!existentes.has(base)) return base;
  let sufixo = 3;
  while (existentes.has(`${base}-${sufixo}`)) sufixo++;
  return `${base}-${sufixo}`;
}

function copiar<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
