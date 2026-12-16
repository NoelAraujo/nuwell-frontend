import { etapasEquacao } from '../../block-studio/equacao/etapas.ts';
import type { BlockId, Slide } from '../../types.ts';
import { normalizarPalavraLexical, pesoLexicalPalavra } from './lexicoFrequencia.ts';
import type { SugestaoEntropia } from './modelo.ts';
import type { ResultadoOratoriaDesign } from './oratoria.ts';
import { calcularLixTexto, limparFormatacaoInline } from './texto.ts';

// Sinais editoriais independentes da quantidade total de bits do slide.
export function diagnosticarSlide(
  slide: Slide,
  orat: ResultadoOratoriaDesign,
  larguras: ReadonlyMap<BlockId, number>,
  escala: number,
  anteriores: ReadonlyMap<string, number> | undefined,
  en: boolean,
): SugestaoEntropia[] {
  const dicas: SugestaoEntropia[] = [];
  // O alerta lexical é para uma frase isolada, sem outros blocos de apoio.
  const textoIsolado = slide.blocks.filter((b) => b.type !== 'titulo').length === 1;
  if (orat.tituloVago)
    dicas.push({
      codigo: 'explicitar-conclusao',
      titulo: en ? 'State the takeaway in the title' : 'Explicitar a conclusão no título',
      descricao: en
        ? 'Say what the evidence shows or ask the question it answers.'
        : 'Escreva o que os dados mostram ou a pergunta que eles respondem.',
      blocoAlvo: slide.blocks.find((b) => b.type === 'titulo')?.id,
    });
  if (orat.redundanciaExata)
    dicas.push({
      codigo: 'complementar-legenda',
      titulo: en ? 'Make the caption useful' : 'Complementar a legenda',
      descricao: en
        ? 'The caption repeats the title. Point to the detail the audience should notice.'
        : 'A legenda repete o título. Indique qual detalhe o público deve observar.',
    });
  if (orat.alertasCompetindo)
    dicas.push({
      codigo: 'priorizar-alerta',
      titulo: en ? 'Choose one main warning' : 'Escolher um alerta principal',
      descricao: en
        ? 'Keep the most important warning highlighted and use plain text for the others.'
        : 'Mantenha o destaque no aviso mais importante e use texto comum nos demais.',
    });
  if (orat.itemLongo !== undefined)
    dicas.push({
      codigo: 'resumir-texto',
      titulo: en ? 'Shorten the list item' : 'Resumir o item da lista',
      descricao: en
        ? 'Keep the main idea or split the paragraph into short steps.'
        : 'Mantenha a ideia principal ou separe o parágrafo em passos curtos.',
      blocoAlvo: orat.itemLongo,
    });
  const indicadores = slide.blocks.filter((b) => b.type === 'indicador').length;
  if (!slide.autoFragment && indicadores > 6)
    dicas.push({
      codigo: 'ativar-fragmentacao',
      titulo: en ? 'Reveal metrics in stages' : 'Revelar indicadores por etapas',
      descricao: en
        ? `All ${indicadores} metrics appear together. Show them one at a time or group related values.`
        : `Os ${indicadores} indicadores aparecem juntos. Revele um por vez ou agrupe valores relacionados.`,
    });
  for (const b of slide.blocks) {
    if (b.type === 'equacao' && !b.data.legenda?.trim()) {
      const etapas = etapasEquacao(b.data.latex ?? '', b.data.linhasVisiveis ?? Infinity);
      if (etapas.linhasVisiveis >= 5)
        dicas.push({
          codigo: 'quebrar-derivacao',
          titulo: en ? 'Explain the derivation in steps' : 'Explicar a derivação em etapas',
          descricao: en
            ? 'Reveal one line at a time or add a caption explaining the key step.'
            : 'Revele uma linha por vez ou acrescente uma legenda explicando a passagem principal.',
          blocoAlvo: b.id,
        });
    }
    if (b.type === 'lista' && (b.data.itens?.length ?? 0) >= 3 && escala < 1 && (larguras.get(b.id) ?? 1) < 0.25)
      dicas.push({
        codigo: 'reequilibrar-grade',
        titulo: en ? 'Widen the list column' : 'Ampliar a coluna da lista',
        descricao: en
          ? 'The list occupies less than a quarter of the width at reduced scale. Widen the column or restore the text size.'
          : 'A lista ocupa menos de um quarto da largura com escala reduzida. Amplie a coluna ou restaure o tamanho do texto.',
        blocoAlvo: b.id,
      });
    if (textoIsolado && b.type === 'texto' && b.data.texto) {
      const texto = limparFormatacaoInline(b.data.texto.replace(/\$[^$]+\$/g, ' '));
      const palavras = texto.match(/\p{L}+/gu) ?? [];
      // LIX alto sozinho também ocorre em frases familiares. Exigir vários termos distintos sem contexto anterior.
      if (palavras.length < 12 || palavras.length > 45 || calcularLixTexto(texto) <= 60) continue;
      const novos = new Set(
        palavras.map(normalizarPalavraLexical).filter((t) => pesoLexicalPalavra(t) >= 1.55 && !anteriores?.has(t)),
      );
      if (novos.size >= 6)
        dicas.push({
          codigo: 'explicar-termos',
          titulo: en ? 'Introduce unfamiliar terms' : 'Explicar os termos novos',
          descricao: en
            ? 'Several long terms appear together. Define the key concept or give an example before continuing.'
            : 'Vários termos longos aparecem juntos. Defina o conceito principal ou dê um exemplo antes de avançar.',
          blocoAlvo: b.id,
        });
    }
  }
  return dicas;
}
