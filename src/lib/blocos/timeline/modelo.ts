import { arquivoValido, nomeValido } from '../../deck/projetos.ts';

/** Dados persistentes. Seleção atual, medidas e etapa de apresentação ficam fora do deck. */
export interface EventoTimeline {
  quando: string;
  titulo: string;
  texto?: string;
  imagem?: string;
  alt?: string;
  /** Número finito na mesma unidade dos demais eventos; substitui o ano derivado de quando. */
  valor?: number;
}

export type EstiloTimeline = 'classico' | 'cartao' | 'trilho' | 'capsula';

export interface DadosTimeline {
  eventos: EventoTimeline[];
  /** Identificador comum dos trechos quando o usuário reparte a linha. */
  linha?: string;
  visaoLinha?: 'trechos' | 'inteira';
  transicao?: 'deslizar' | 'corte';
  orientacao?: 'horizontal' | 'vertical';
  escala?: 'uniforme' | 'proporcional';
  detalhe?: boolean;
  marcador?: 'circulo' | 'losango';
  estilo?: EstiloTimeline;
  cor?: string;
  /** Índice inteiro, a partir de zero. Com lista vazia, somente zero é válido. */
  destaque?: number;
  revelacao?: 'foco' | 'um-a-um';
}

export const PADROES_TIMELINE = {
  orientacao: 'horizontal',
  escala: 'uniforme',
  detalhe: true,
  marcador: 'circulo',
  estilo: 'classico',
  cor: 'var(--deck-ink)',
  destaque: 0,
  revelacao: 'foco',
} as const;
/** Limites em pontos de código Unicode; a quantidade de eventos não tem teto. */
export const LIMITES_TIMELINE = { quando: 200, titulo: 500, texto: 4000, alt: 500 } as const;
export const PADRAO_LINHA_TIMELINE = '^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}(?![\\s\\S])';
export const PADRAO_COR_TIMELINE =
  '^(?:#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?|var\\(--deck-ink\\)|var\\(--harmonia-(?:text|background|annotation|wheel)-[0-3]\\))(?![\\s\\S])';

/** Conteúdo de exemplo é exclusivo da criação; abrir um bloco vazio não inventa eventos. */
export function criarDadosTimeline(idioma: 'pt-BR' | 'en-US' = 'pt-BR'): DadosTimeline {
  return {
    ...PADROES_TIMELINE,
    eventos:
      idioma === 'en-US'
        ? [
            { quando: '1957', titulo: 'First satellite', texto: 'Sputnik 1 enters Earth orbit.' },
            { quando: '1961', titulo: 'First human in space', texto: 'Yuri Gagarin completes one orbit around Earth.' },
            { quando: '1969', titulo: 'Moon landing', texto: 'Apollo 11 lands on the Moon.' },
          ]
        : [
            { quando: '1957', titulo: 'Primeiro satélite', texto: 'O Sputnik 1 entra em órbita da Terra.' },
            {
              quando: '1961',
              titulo: 'Primeiro humano no espaço',
              texto: 'Yuri Gagarin completa uma órbita ao redor da Terra.',
            },
            { quando: '1969', titulo: 'Pouso na Lua', texto: 'A Apollo 11 pousa na Lua.' },
          ],
  };
}

const objeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const campos = ['eventos', 'linha', 'visaoLinha', 'transicao', ...Object.keys(PADROES_TIMELINE)];
/** Só ausências são completadas; valores inválidos permanecem para a validação. */
export function completarDadosTimeline(dados: Record<string, unknown>): Record<string, unknown> {
  const resultado: Record<string, unknown> = { eventos: [], ...PADROES_TIMELINE };
  for (const [chave, valor] of Object.entries(dados)) if (valor !== undefined) resultado[chave] = valor;
  return resultado;
}

export function tirarPadroesTimeline(dados: Record<string, unknown>): Record<string, unknown> {
  const resultado = { ...dados };
  if (resultado.visaoLinha === 'trechos') delete resultado.visaoLinha;
  if (resultado.transicao === 'deslizar') delete resultado.transicao;
  for (const [chave, padrao] of Object.entries(PADROES_TIMELINE))
    if (resultado[chave] === padrao) delete resultado[chave];
  if (Array.isArray(resultado.eventos)) {
    if (!resultado.eventos.length) delete resultado.eventos;
    else
      resultado.eventos = resultado.eventos.map((evento) => {
        if (!objeto(evento)) return evento;
        const copia = { ...evento };
        if (copia.texto === '') delete copia.texto;
        if (copia.imagem === '') delete copia.imagem;
        if (copia.alt === '') delete copia.alt;
        return copia;
      });
  }
  return resultado;
}

function referenciaImagemValida(valor: unknown): boolean {
  if (typeof valor !== 'string') return false;
  if (!valor) return true;
  if (valor.startsWith('imagens/')) return arquivoValido(valor.slice('imagens/'.length));
  const rota = valor.match(/^\/api\/projetos\/([^/]+)\/imagens\/([^/]+)$/);
  return Boolean(rota && nomeValido(decodeURIComponent(rota[1]!)) && arquivoValido(decodeURIComponent(rota[2]!)));
}

/** Valida dados esparsos do arquivo e dados internos, sem truncar conteúdo. */
export function validarDadosTimeline(valor: unknown): string | null {
  if (!objeto(valor)) return 'timeline precisa ser objeto.';
  const extra = Object.keys(valor).find((chave) => !campos.includes(chave));
  if (extra) return `timeline: campo desconhecido "${extra}" (estado temporário não é persistente).`;
  if (
    valor.linha !== undefined &&
    (typeof valor.linha !== 'string' || !new RegExp(PADRAO_LINHA_TIMELINE).test(valor.linha))
  ) {
    return 'timeline.linha precisa ser um identificador de 1 a 64 caracteres.';
  }
  for (const [chave, aceitos] of Object.entries({
    visaoLinha: ['trechos', 'inteira'],
    transicao: ['deslizar', 'corte'],
    orientacao: ['horizontal', 'vertical'],
    escala: ['uniforme', 'proporcional'],
    marcador: ['circulo', 'losango'],
    estilo: ['classico', 'cartao', 'trilho', 'capsula'],
    revelacao: ['foco', 'um-a-um'],
  })) {
    if (valor[chave] !== undefined && !aceitos.includes(valor[chave] as string)) return `timeline.${chave} inválido.`;
  }
  if (valor.detalhe !== undefined && typeof valor.detalhe !== 'boolean')
    return 'timeline.detalhe precisa ser booleano.';
  if (valor.cor !== undefined && (typeof valor.cor !== 'string' || !new RegExp(PADRAO_COR_TIMELINE).test(valor.cor)))
    return 'timeline.cor precisa ser hexadecimal ou token de destaque do tema/harmonia.';
  const eventos = valor.eventos === undefined ? [] : valor.eventos;
  if (!Array.isArray(eventos)) return 'timeline.eventos precisa ser lista (use [] para estado vazio).';
  for (const [indice, evento] of eventos.entries()) {
    const caminho = `timeline.eventos[${indice}]`;
    if (!objeto(evento)) return `${caminho} precisa ser objeto.`;
    const extra = Object.keys(evento).find(
      (chave) => !['quando', 'titulo', 'texto', 'imagem', 'alt', 'valor'].includes(chave),
    );
    if (extra) return `${caminho}: campo desconhecido "${extra}".`;
    for (const chave of ['quando', 'titulo', 'texto', 'alt'] as const) {
      const texto = evento[chave];
      const opcional = chave === 'texto' || chave === 'alt';
      if (opcional && texto === undefined) continue;
      if (
        typeof texto !== 'string' ||
        Array.from(texto).length > LIMITES_TIMELINE[chave] ||
        (!opcional && !texto.trim())
      )
        return `${caminho}.${chave} precisa ser texto${opcional ? '' : ' não vazio'}, com no máximo ${LIMITES_TIMELINE[chave]} caracteres.`;
    }
    if (evento.imagem !== undefined && !referenciaImagemValida(evento.imagem))
      return `${caminho}.imagem precisa apontar para uma imagem válida do projeto.`;
    if (evento.valor !== undefined && (typeof evento.valor !== 'number' || !Number.isFinite(evento.valor)))
      return `${caminho}.valor precisa ser número finito, na mesma unidade dos demais eventos.`;
  }
  if (
    valor.destaque !== undefined &&
    (typeof valor.destaque !== 'number' ||
      !Number.isInteger(valor.destaque) ||
      valor.destaque < 0 ||
      valor.destaque > Math.max(0, eventos.length - 1))
  )
    return `timeline.destaque precisa ser índice inteiro entre 0 e ${Math.max(0, eventos.length - 1)}.`;
  return null;
}
