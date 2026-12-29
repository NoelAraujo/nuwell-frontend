import { palette } from '../../block-studio/cores.ts';
import type { Papel } from './modelo.ts';

/** Papéis que a identidade colore. `tinta` é a cor-base e fica fora do mapa. */
type PapelColorido = Exclude<Papel, 'tinta'>;

/** Aparência efetiva de figura: os valores vêm do deck/container, não de uma paleta local. */
export type ContextoIdentidadeFigura = {
  tinta: string;
  texto: string;
  secundaria: string;
  acento: string;
  familiaTexto: string;
  tamanhoTextoPx: number;
  pesoTexto?: string;
  coresPorPapel?: Partial<Record<PapelColorido, string>>;
};

export type IdentidadeFigura = {
  tinta: string;
  texto: string;
  secundaria: string;
  acento: string;
  familiaTexto: string;
  tamanhoTextoPx: number;
  pesoTexto: string;
  pesosTraco: readonly [number, number, number, number];
  tamanhosPonto: readonly [number, number, number, number];
  coresPorPapel: Readonly<Record<PapelColorido, string>>;
};

const naoVazio = (valor: string | undefined, fallback: string) => valor?.trim() || fallback;

/** Mapeia papeis do modelo para tokens recebidos do contexto visual ativo. */
export function resolverIdentidadeFigura(contexto: ContextoIdentidadeFigura): IdentidadeFigura {
  const acento = naoVazio(contexto.acento, contexto.tinta);
  const variacoes = palette('annotation', acento);
  // Azul, verde, vermelho e roxo precisam se distinguir: são os quatro tons da roda, na ordem de `destaque1` a `destaque4`.
  const roda = palette('wheel', acento);
  const escala =
    (Number.isFinite(contexto.tamanhoTextoPx) && contexto.tamanhoTextoPx > 0 ? contexto.tamanhoTextoPx : 16) / 16;
  const derivadas = {
    cinza: naoVazio(contexto.coresPorPapel?.cinza, contexto.secundaria),
    vermelho: naoVazio(contexto.coresPorPapel?.vermelho, roda[2]?.color ?? acento),
    laranja: naoVazio(contexto.coresPorPapel?.laranja, variacoes[1]?.color ?? acento),
    amarelo: naoVazio(contexto.coresPorPapel?.amarelo, variacoes[2]?.color ?? acento),
    verde: naoVazio(contexto.coresPorPapel?.verde, roda[1]?.color ?? acento),
    ciano: naoVazio(contexto.coresPorPapel?.ciano, variacoes[1]?.color ?? acento),
    azul: naoVazio(contexto.coresPorPapel?.azul, roda[0]?.color ?? acento),
    roxo: naoVazio(contexto.coresPorPapel?.roxo, roda[3]?.color ?? acento),
    rosa: naoVazio(contexto.coresPorPapel?.rosa, variacoes[1]?.color ?? acento),
  };
  return {
    tinta: naoVazio(contexto.tinta, '#243c30'),
    texto: naoVazio(contexto.texto, contexto.tinta),
    secundaria: naoVazio(contexto.secundaria, contexto.texto),
    acento,
    familiaTexto: naoVazio(contexto.familiaTexto, 'sans-serif'),
    tamanhoTextoPx: escala * 16,
    pesoTexto: naoVazio(contexto.pesoTexto, '400'),
    pesosTraco: [1, 1.35, 1.8, 2.5].map((valor) => valor * escala) as [number, number, number, number],
    tamanhosPonto: [2.2, 3, 4, 5.2].map((valor) => valor * escala) as [number, number, number, number],
    coresPorPapel: derivadas,
  };
}

/** Adapta estilos computados de um elemento do slide, sem consultar defaults globais. */
export function identidadeFiguraDoContainer(
  container: Element,
  obterEstilo: (elemento: Element) => CSSStyleDeclaration = getComputedStyle,
): IdentidadeFigura {
  const estilo = obterEstilo(container);
  const token = (nome: string) => estilo.getPropertyValue(nome).trim();
  const tamanho = Number.parseFloat(estilo.fontSize);
  return resolverIdentidadeFigura({
    tinta: token('--deck-ink') || estilo.color,
    texto: token('--deck-text') || estilo.color,
    secundaria: token('--deck-muted') || estilo.color,
    acento: token('--accent') || token('--deck-ink') || estilo.color,
    coresPorPapel: {
      cinza: token('--deck-muted'),
      vermelho: token('--figure-red'),
      laranja: token('--figure-orange'),
      amarelo: token('--figure-yellow'),
      verde: token('--figure-green'),
      ciano: token('--figure-cyan'),
      azul: token('--figure-blue'),
      roxo: token('--figure-purple'),
      rosa: token('--figure-pink'),
    },
    familiaTexto: estilo.fontFamily,
    tamanhoTextoPx: tamanho,
    pesoTexto: estilo.fontWeight,
  });
}

/** Cor explícita do elemento sempre prevalece sobre o papel semântico. */
export function corDoPapelFigura(papel: Papel, identidade: IdentidadeFigura, override?: string | null): string {
  if (override?.trim()) return override.trim();
  switch (papel) {
    case 'cinza':
      return identidade.coresPorPapel.cinza;
    case 'vermelho':
    case 'laranja':
    case 'amarelo':
    case 'verde':
    case 'ciano':
    case 'azul':
    case 'roxo':
    case 'rosa':
      return identidade.coresPorPapel[papel];
    case 'tinta':
    default:
      return identidade.tinta;
  }
}
