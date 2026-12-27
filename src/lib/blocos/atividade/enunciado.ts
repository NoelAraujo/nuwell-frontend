import type { Block, Slide } from '../../types.ts';
import { equationLatex } from '../../math/equationLatex.ts';
import { parseRichText, type RichTextPart } from '../../math/mathText.ts';
import type { StartInteractiveActivityRequest } from '../../backend/liveActivity.ts';
import { idDaAlternativa } from './formatacao.ts';
import { LIMITES_ATIVIDADE, type DadosAtividade } from './modelo.ts';
import {
  LIMITE_HTML_SEQUENCIA,
  SEPARADOR_SEQUENCIA,
  htmlDoMapa,
  mapaDoGrafo,
} from './sequenciaGrafo.ts';
import { completarDadosGrafos } from '../grafos/modelo.ts';
import { lerPreferenciasAtividade } from '../../state/preferenciasAtividade.ts';

export { idDaAlternativa };

/** Tetos do contrato (`questionHtml` 50 000, `promptHtml` 100 000): quiz/votação × resposta aberta. */
export const LIMITE_HTML = { escolha: 50_000, aberta: 100_000 } as const;

export type BlocoAtividade = Extract<Block, { type: 'atividade' }>;

export interface EnunciadoSerializado {
  /** Texto puro (`question`/`prompt`): a pergunta, ou o texto dos blocos de apoio quando ela está vazia. Fórmulas ficam em `$…$`. */
  texto: string;
  /** HTML do enunciado completo: blocos referenciados, na ordem, e a pergunta. Fórmulas viram `<span data-latex>`. */
  html: string;
  /** Avisos para o professor (ex.: uma figura não coube e seguiu só com a legenda). */
  avisos: string[];
}

/**
 * Gancho de ambiente: devolve uma URL `data:` para a mídia de um bloco `figura`, ou `null` se não houver/não couber.
 * `orcamento` é o máximo de caracteres que a URL pode ter: quem captura é quem sabe reduzir a imagem até caber.
 */
export type CapturarMidia = (bloco: Extract<Block, { type: 'figura' }>, orcamento: number) => Promise<string | null>;

export interface OpcoesEnunciado {
  slide: Slide;
  bloco: BlocoAtividade;
  capturarMidia?: CapturarMidia;
  /** Teto do HTML. O texto tem prioridade: as figuras dividem o que sobrar; sem lugar, viram só legenda. */
  limiteHtml?: number;
}

/** Folga para o que o HTML ganha ao embutir cada imagem (`<img src alt>`) e para o arredondamento. */
const SOBRA_POR_IMAGEM = 120;
/** Abaixo disto a figura não vale a pena: a imagem ficaria ilegível. */
const ORCAMENTO_MINIMO_IMAGEM = 1500;

const escapar = (valor: string) =>
  valor.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const marcadorDeFormula = (latex: string, display: boolean, texto: string) =>
  `<span class="atv-math" data-display="${display ? '1' : '0'}" data-latex="${escapar(latex)}">${escapar(texto)}</span>`;

function partesParaHtml(partes: readonly RichTextPart[]): string {
  return partes
    .map((parte) => {
      if ('formato' in parte) {
        const tag = parte.formato === 'negrito' ? 'strong' : parte.formato === 'italico' ? 'em' : 'u';
        return `<${tag}>${partesParaHtml(parte.partes)}</${tag}>`;
      }
      return parte.latex === undefined
        ? escapar(parte.text).replace(/\n/g, '<br>')
        : marcadorDeFormula(parte.latex, Boolean(parte.display), parte.text);
    })
    .join('');
}

/** Texto com `$…$` e `\textbf`/`\emph`/`\underline`: o texto é escapado e cada fórmula vira um marcador que a tela do aluno desenha. */
export function textoComFormulasHtml(texto: string): string {
  return partesParaHtml(parseRichText(texto));
}

interface ItemDeLista {
  texto: string;
  filhos?: readonly ItemDeLista[];
}

const lista = (itens: readonly ItemDeLista[], ordenada: boolean): string => {
  const marca = ordenada ? 'ol' : 'ul';
  return `<${marca}>${itens.map((item) => `<li>${textoComFormulasHtml(item.texto)}${item.filhos?.length ? lista(item.filhos, false) : ''}</li>`).join('')}</${marca}>`;
};

function blocoParaHtml(bloco: Block, midia: string | null): string {
  switch (bloco.type) {
    case 'titulo':
      return `<h3>${textoComFormulasHtml(bloco.data.titulo)}</h3>${bloco.data.subtitulo && !bloco.data.semSubtitulo ? `<p>${textoComFormulasHtml(bloco.data.subtitulo)}</p>` : ''}`;
    case 'texto':
      return `<p>${textoComFormulasHtml(bloco.data.texto)}</p>`;
    case 'citacao':
      return `<blockquote>${textoComFormulasHtml(bloco.data.texto)}${bloco.data.fonte ? `<cite>${textoComFormulasHtml(bloco.data.fonte)}</cite>` : ''}</blockquote>`;
    case 'indicador':
      return `<p><strong>${escapar(bloco.data.valor + bloco.data.unidade)}</strong> ${textoComFormulasHtml(bloco.data.legenda)}</p>`;
    case 'equacao': {
      const legenda = bloco.data.legenda?.trim();
      const latex = equationLatex(bloco.data);
      return `<div class="atv-eq">${marcadorDeFormula(latex, true, `$$${latex}$$`)}${legenda ? `<p>${textoComFormulasHtml(legenda)}</p>` : ''}</div>`;
    }
    case 'lista':
      return `${bloco.data.titulo ? `<p><strong>${textoComFormulasHtml(bloco.data.titulo)}</strong></p>` : ''}${lista(bloco.data.estrutura ?? bloco.data.itens.map((texto) => ({ texto })), Boolean(bloco.data.ordenada))}`;
    case 'codigo':
      return `<pre><code>${escapar(bloco.data.codigo)}</code></pre>`;
    case 'tabela':
      return `<table>${bloco.data.cabecalhos.length ? `<thead><tr>${bloco.data.cabecalhos.map((c) => `<th>${textoComFormulasHtml(c)}</th>`).join('')}</tr></thead>` : ''}<tbody>${bloco.data.linhas.map((linha) => `<tr>${linha.map((c) => `<td>${textoComFormulasHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    case 'caixa':
      return `<div class="atv-caixa">${bloco.data.titulo ? `<p><strong>${textoComFormulasHtml(bloco.data.titulo)}</strong></p>` : ''}${
        bloco.data.conteudo?.length
          ? bloco.data.conteudo
              .map((parte) =>
                parte.tipo === 'texto'
                  ? `<p>${textoComFormulasHtml(parte.texto)}</p>`
                  : parte.tipo === 'equacao'
                    ? marcadorDeFormula(parte.latex, true, `$$${parte.latex}$$`)
                    : lista(parte.estrutura, parte.ordenada),
              )
              .join('')
          : `<p>${textoComFormulasHtml(bloco.data.texto)}</p>`
      }</div>`;
    case 'figura': {
      const url = midia;
      const legenda = bloco.data.legenda?.trim() || bloco.data.alt?.trim();
      const imagem = url ? `<img src="${escapar(url)}" alt="${escapar(bloco.data.alt ?? '')}">` : '';
      return imagem || legenda
        ? `<figure>${imagem}${legenda ? `<figcaption>${textoComFormulasHtml(legenda)}</figcaption>` : ''}</figure>`
        : '';
    }
    default:
      return '';
  }
}

/** O texto puro de um bloco de apoio, só para o caso de a pergunta estar vazia. */
function textoDoBloco(bloco: Block): string {
  switch (bloco.type) {
    case 'texto':
    case 'citacao':
      return bloco.data.texto;
    case 'titulo':
      return bloco.data.titulo;
    case 'equacao':
      return `$$${equationLatex(bloco.data)}$$`;
    default:
      return '';
  }
}

/** Blocos do slide citados em `referencias`, na ordem declarada; ids que não existem mais são ignorados. */
export function blocosReferenciados(slide: Slide, bloco: BlocoAtividade): Block[] {
  return (bloco.data.referencias ?? []).flatMap(
    (id) => slide.blocks.find((item) => item.id === id && item.id !== bloco.id) ?? [],
  );
}

/**
 * Compõe o enunciado enviado ao aluno: título, blocos de apoio (na ordem de `referencias`) e a pergunta própria.
 * Não muta o deck. Recusa enunciado vazio e HTML acima do teto do contrato.
 */
export async function serializarEnunciadoAtividade({
  slide,
  bloco,
  capturarMidia,
  limiteHtml,
}: OpcoesEnunciado): Promise<EnunciadoSerializado> {
  const dados = bloco.data;
  const sequencia = dados.modalidade === 'sequencia-grafo';
  const teto =
    limiteHtml ??
    (sequencia ? LIMITE_HTML_SEQUENCIA : dados.modalidade === 'resposta-aberta' ? LIMITE_HTML.aberta : LIMITE_HTML.escolha);
  const vinculados = blocosReferenciados(slide, bloco);
  const grafo = sequencia ? vinculados.find((item) => item.type === 'grafos') : undefined;
  if (sequencia && !grafo) throw new Error('Vincule um bloco de grafo ao enunciado desta atividade.');
  const apoio = vinculados.filter((item) => item !== grafo);
  const mapa =
    grafo?.type === 'grafos'
      ? htmlDoMapa(mapaDoGrafo(completarDadosGrafos(grafo.data as unknown as Record<string, unknown>), dados.gabarito))
      : '';
  const pergunta = dados.pergunta.trim();
  const texto = (pergunta || apoio.map(textoDoBloco).filter(Boolean).join('\n\n')).trim();
  if (!texto) throw new Error('Escreva a pergunta ou vincule um bloco de texto ao enunciado.');
  const montar = (midias: ReadonlyMap<string, string | null>) =>
    [
      dados.titulo?.trim() ? `<h2>${textoComFormulasHtml(dados.titulo.trim())}</h2>` : '',
      ...apoio.map((item) => blocoParaHtml(item, midias.get(item.id) ?? null)),
      pergunta ? `<p class="atv-pergunta">${textoComFormulasHtml(pergunta)}</p>` : '',
      mapa,
    ].join('');

  // O texto tem prioridade. As figuras dividem o que sobra do teto, na ordem do enunciado, e o que uma não usa passa para a próxima.
  const semMidia = montar(new Map());
  if (semMidia.length > teto)
    throw new Error(
      `O enunciado ficou grande demais (${semMidia.length} de ${teto} caracteres). Reduza o texto ou os blocos vinculados.`,
    );
  const midias = new Map<string, string | null>();
  const avisos: string[] = [];
  const figuras = apoio.filter(
    (item): item is Extract<Block, { type: 'figura' }> => item.type === 'figura' && temMidia(item),
  );
  let restante = teto - semMidia.length;
  for (const [posicao, figura] of figuras.entries()) {
    const orcamento = Math.floor(restante / (figuras.length - posicao)) - SOBRA_POR_IMAGEM;
    const url = capturarMidia && orcamento >= ORCAMENTO_MINIMO_IMAGEM ? await capturarMidia(figura, orcamento) : null;
    const coube = url !== null && url.length <= orcamento;
    midias.set(figura.id, coube ? url : null);
    if (coube) restante -= url.length + SOBRA_POR_IMAGEM;
    else if (capturarMidia)
      avisos.push(
        `A figura "${figura.data.legenda?.trim() || figura.data.alt?.trim() || figura.id}" não coube no limite do enunciado e seguiu só com a legenda.`,
      );
  }
  return { texto: texto.slice(0, 20_000), html: montar(midias), avisos };
}

/** A figura tem algo para mostrar (imagem, TikZ, Mermaid ou desenho próprio)? Sem isso não há o que capturar nem o que avisar. */
const temMidia = (figura: Extract<Block, { type: 'figura' }>) =>
  Boolean(figura.data.imagem?.trim()) ||
  figura.data.tikz !== undefined ||
  figura.data.mermaid !== undefined ||
  figura.data.figuraModelo !== undefined;

export interface OpcoesPedidoAtividade extends OpcoesEnunciado {
  /** Título do slide, usado como `slideTitle`. */
  tituloDoSlide?: string;
  /** Recebe cada aviso do serializador (ex.: figura que não coube). */
  aoAvisar?: (mensagem: string) => void;
}

/** Monta o pedido de início (sem `sessionId`, que o store preenche) a partir do bloco e do enunciado composto. */
export async function montarPedidoAtividade(opcoes: OpcoesPedidoAtividade): Promise<StartInteractiveActivityRequest> {
  const { slide, bloco } = opcoes;
  const dados: DadosAtividade = bloco.data;
  const enunciado = await serializarEnunciadoAtividade(opcoes);
  for (const aviso of enunciado.avisos) opcoes.aoAvisar?.(aviso);
  // O bloco manda; sem campo no deck, vale a última escolha desta máquina.
  const lembrado = lerPreferenciasAtividade();
  const duracao = dados.durationSeconds ?? lembrado.durationSeconds;
  const maximoDeAlunos = dados.maxStudents ?? lembrado.maxStudents;
  const base = {
    slideId: `${slide.id}:${bloco.id}`,
    slideTitle: (opcoes.tituloDoSlide ?? '').trim() || dados.titulo?.trim() || slide.category?.trim() || 'Atividade',
    activityKey: `${slide.id}:${bloco.id}`,
    ...(duracao !== undefined ? { durationSeconds: duracao } : {}),
    ...(maximoDeAlunos !== undefined ? { maxStudents: maximoDeAlunos } : {}),
  };
  if (dados.modalidade === 'sequencia-grafo') {
    return {
      ...base,
      kind: 'open-response.text',
      prompt: enunciado.texto,
      promptHtml: enunciado.html,
      // Folga para o grafo inteiro: até 64 ids de 64 caracteres e os separadores.
      maxLength: Math.min(LIMITES_ATIVIDADE.maxCaracteres.max, 64 * 64 + 63 * SEPARADOR_SEQUENCIA.length),
      allowImage: false,
      allowText: true,
    };
  }
  if (dados.modalidade === 'resposta-aberta') {
    return {
      ...base,
      kind: 'open-response.text',
      prompt: enunciado.texto,
      promptHtml: enunciado.html,
      maxLength: dados.maxCaracteres ?? LIMITES_ATIVIDADE.maxCaracteres.padrao,
      allowImage: dados.permiteImagem === true,
      allowText: dados.permiteTexto !== false,
    };
  }
  const opcoesEscolha = (dados.opcoes ?? []).map((texto, indice) => ({ id: idDaAlternativa(indice), text: texto }));
  if (dados.modalidade === 'votacao')
    return {
      ...base,
      kind: 'poll.multiple-choice',
      question: enunciado.texto,
      questionHtml: enunciado.html,
      options: opcoesEscolha,
    };
  return {
    ...base,
    kind: 'quiz.multiple-choice',
    question: enunciado.texto,
    questionHtml: enunciado.html,
    options: opcoesEscolha.map((opcao, indice) => ({
      ...opcao,
      ...(indice === dados.indiceCorreto ? { correct: true } : {}),
    })),
    correctIndex: dados.indiceCorreto,
  };
}
