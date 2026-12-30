import {
  compositeOver,
  contrastRatio,
  INK_CLARO,
  INK_ESCURO,
  melhorTomContraste,
  palette,
} from '../block-studio/cores';
import { classesDaLista, estiloDaLista } from '../blocos/lista/opcoes';
import { corMediaConhecida, tomDoFundo } from '../deck/tomDaImagem';
import { estiloTitulo, temEdicaoTitulo } from '../blocos/titulo/render';
import { lerCorHarmonica } from '../coresHarmonicas';
import { mesmaArea, type Retangulo } from '../deck/grade';
import { contrasteDoTexto } from '../blocos/dinamico/contraste';
import { completarDadosDinamico, coresVisiveis, type DadosDinamico } from '../blocos/dinamico/modelo';
import { BLOCK_CLASS } from './deckSlideClasses';
import { temComentariosOuAnotacoes } from './deckSlideConsultas';
import { equationFormatting } from '../math/equationFormatting';
import type { Block, BlockId, LayoutKey, Slide } from '../types';

const TIPOS_ALTURA_FIXA = new Set<Block['type']>([
  'figura',
  'dinamico',
  'vazado',
  'video',
  'cena3d',
  'artigo',
  'objeto3d',
  'grafos',
  'formas',
  'dispositivo',
]);

export function resolverCorHarmonicaOuValor(valor?: string): string | undefined {
  if (!valor) return undefined;
  const vinculo = lerCorHarmonica(valor);
  if (vinculo) return palette(vinculo.tipo)[vinculo.indice]?.color ?? valor;
  return valor;
}

export interface FundoSlideResolvido {
  cor?: string;
  imagem?: string;
  dinamico?: DadosDinamico;
  ajuste: NonNullable<NonNullable<Slide['fundo']>['ajuste']>;
  focoX: number;
  focoY: number;
  opacidade: number;
  desfoque: number;
  veuBg?: string;
  tone?: 'dark' | 'light';
  backdrop: string;
}

export function calcularFundoSlide(
  fundo: Slide['fundo'],
  corMediaDoFundo: { src: string; cor: string | null } | null,
): FundoSlideResolvido | null {
  if (!fundo) return null;
  const dinamico =
    fundo.tipo === 'dinamico' ? (completarDadosDinamico({ ...fundo.dinamico }) as unknown as DadosDinamico) : undefined;
  const cor = dinamico
    ? coresVisiveis(dinamico).fundo
    : fundo.tipo === 'cor'
      ? resolverCorHarmonicaOuValor(fundo.cor)
      : undefined;
  const imagem = fundo.tipo === 'imagem' && fundo.imagem?.trim() ? fundo.imagem.trim() : undefined;
  if (!cor && !imagem) return null;

  let tone: 'dark' | 'light' | undefined;
  let medido: { tone: 'dark' | 'light'; backdrop: string } | undefined;
  if (dinamico) {
    // As manchas também passam atrás do texto: vale o pior caso da paleta, como no bloco.
    if (fundo.texto === 'claro') tone = 'dark';
    else if (fundo.texto === 'escuro') tone = 'light';
    else tone = contrasteDoTexto(dinamico).cor === '#ffffff' ? 'dark' : 'light';
  } else if (cor) {
    const efetiva = compositeOver(cor, '#ffffff');
    const autoTone = melhorTomContraste(cor, '#ffffff');
    if (fundo.texto === 'claro' && contrastRatio(INK_CLARO, efetiva) >= 4.5) tone = 'dark';
    else if (fundo.texto === 'escuro' && contrastRatio(INK_ESCURO, efetiva) >= 4.5) tone = 'light';
    else tone = autoTone;
  } else if (imagem) {
    // Sem escolha explícita, o tom vem do que a imagem mostra (opacidade e véu inclusos);
    // enquanto ela não foi medida, vale a regra antiga.
    const media = corMediaDoFundo?.src === imagem ? corMediaDoFundo.cor : corMediaConhecida(imagem);
    if (fundo.texto !== 'claro' && fundo.texto !== 'escuro' && media) {
      medido = tomDoFundo({ media, opacidade: fundo.opacidade, veu: fundo.veu });
    }
    if (fundo.texto === 'claro') tone = 'dark';
    else if (fundo.texto === 'escuro') tone = 'light';
    else if (medido) tone = medido.tone;
    else if (fundo.veu?.cor === 'claro' && fundo.veu.intensidade >= 0.35) tone = 'light';
    else tone = 'dark';
  }

  const backdrop = cor
    ? compositeOver(cor, '#ffffff')
    : (medido?.backdrop ?? (tone === 'light' ? '#ffffff' : '#0a1218'));
  const veuIntensidade = fundo.veu?.intensidade ?? 0;
  const veuBg =
    veuIntensidade > 0
      ? fundo.veu?.cor === 'claro'
        ? `rgba(255, 255, 255, ${veuIntensidade})`
        : `rgba(10, 18, 24, ${veuIntensidade})`
      : undefined;

  return {
    cor,
    imagem,
    dinamico,
    ajuste: fundo.ajuste ?? 'cover',
    focoX: (fundo.foco?.x ?? 0.5) * 100,
    focoY: (fundo.foco?.y ?? 0.5) * 100,
    opacidade: fundo.opacidade ?? 1,
    desfoque: fundo.desfoque ?? 0,
    veuBg,
    tone,
    backdrop,
  };
}

export function estiloAparenciaBloco(block: Block): string {
  const aparencia = block.aparencia;
  if (!aparencia) return '';
  // O vínculo com o destaque fica como variável: o CSS escolhe o tom pelo fundo do bloco.
  const vinculada = (valor?: string) => (valor && lerCorHarmonica(valor) ? valor : resolverCorHarmonicaOuValor(valor));
  const corTexto = vinculada(aparencia.corTexto);
  const corSecundaria = vinculada(aparencia.corSecundaria);
  const corFundo = resolverCorHarmonicaOuValor(aparencia.corFundo);
  const borda = vinculada(aparencia.borda);
  return [
    corTexto !== undefined && `--blk-cor: ${corTexto}`,
    corSecundaria !== undefined && `--blk-secundaria: ${corSecundaria}`,
    corFundo !== undefined && `--blk-fundo: ${corFundo}`,
    borda !== undefined && `--blk-borda: ${borda}`,
    aparencia.alinhamento !== undefined && `--blk-align: ${aparencia.alinhamento}`,
    aparencia.espaco !== undefined && `--blk-espaco: ${aparencia.espaco}em`,
  ]
    .filter(Boolean)
    .join('; ');
}

export interface ContextoClassesBloco {
  backdrop: string;
  sangria: boolean;
  rolagem: boolean;
  areas: ReadonlyMap<BlockId, Retangulo>;
  preset: ReadonlyMap<BlockId, Retangulo>;
  swap: { source: BlockId | null; target: BlockId | null } | null;
  highlight: BlockId | null;
  selecionadosNoPalco: readonly BlockId[];
  selected: BlockId | null;
  selectable: boolean;
  dragging: BlockId | null;
  flashing: BlockId | null;
}

/** Classes do bloco: as do layout pronto mais os estados de interação do slide. */
export function calcularClassesBloco(block: Block, visivel: boolean, ctx: ContextoClassesBloco): string[] {
  const id = block.id;
  const classes = [BLOCK_CLASS[block.type]];
  if (temEdicaoTitulo(block)) classes.push('titulo-editado');
  if (block.aparencia?.corTexto !== undefined) classes.push('blk-has-cor');
  if (block.aparencia?.corSecundaria !== undefined) classes.push('blk-has-secundaria');

  let fundoEfetivo = ctx.backdrop;
  if (block.aparencia?.corFundo !== undefined) {
    classes.push('blk-has-fundo');
    const corResolvida = resolverCorHarmonicaOuValor(block.aparencia.corFundo);
    if (corResolvida) {
      fundoEfetivo = compositeOver(corResolvida, ctx.backdrop);
      const tom = melhorTomContraste(corResolvida, ctx.backdrop);
      classes.push(tom === 'dark' ? 'blk-bg-dark' : 'blk-bg-light');
    }
  }
  if (block.aparencia?.borda !== undefined) {
    classes.push('blk-has-borda');
    if (
      block.type === 'caixa' &&
      block.aparencia.corSecundaria === undefined &&
      block.aparencia.corTexto === undefined
    ) {
      const bordaResolvida = resolverCorHarmonicaOuValor(block.aparencia.borda);
      if (bordaResolvida && contrastRatio(compositeOver(bordaResolvida, fundoEfetivo), fundoEfetivo) < 4.5) {
        classes.push('blk-borda-baixo-contraste');
      }
    }
  }
  if (block.aparencia?.alinhamento !== undefined) classes.push('blk-has-align');
  if (block.aparencia?.alinhamento === 'center') classes.push('blk-align-center');
  if (block.aparencia?.alinhamento === 'right') classes.push('blk-align-right');
  if (block.aparencia?.alinhamentoVertical !== undefined) {
    classes.push('blk-has-valign', `blk-valign-${block.aparencia.alinhamentoVertical}`);
  }
  if (block.type === 'lista') classes.push(...classesDaLista(block.data));
  if (block.aparencia?.espaco !== undefined) classes.push('blk-has-espaco');
  if (block.type === 'equacao' && (block.data.grafico?.ativo === true || block.data.heatmap?.ativo === true)) {
    classes.push('has-equation-visualization');
  }
  if (block.type === 'equacao' && block.data.latex !== undefined) classes.push('latex-equation');
  if (block.pos) classes.push('is-free-pos');
  if (block.pinned) classes.push('is-fixado');
  if (visivel && !ctx.sangria && !ctx.rolagem && !block.pos && !mesmaArea(ctx.areas.get(id), ctx.preset.get(id))) {
    classes.push('swapped-position');
  }
  if (ctx.swap?.source === id) classes.push('swap-source');
  if (ctx.swap?.target === id) classes.push('swap-target');
  if (ctx.highlight === id) classes.push('is-highlighted');
  if (ctx.selecionadosNoPalco.includes(id)) classes.push('selecionado-no-palco');
  else if (ctx.selected === id) classes.push('is-selected');
  if (ctx.selectable) classes.push('is-selectable');
  if (ctx.dragging === id) classes.push('is-dragging');
  if (ctx.flashing === id) classes.push('is-flashing');
  return classes;
}

/** Posição inline do bloco: coordenadas absolutas em `%` quando `block.pos` está definido, ou área na grade. */
export function estiloPosicaoBloco(
  block: Block,
  opcoes: { sangria: boolean; conteudoPodePassar: boolean; sempreGrade?: boolean },
): string {
  if (block.pos && !opcoes.sangria) {
    const [x, y, w, h] = block.pos;
    const regraAltura =
      TIPOS_ALTURA_FIXA.has(block.type) || !opcoes.conteudoPodePassar
        ? `height: ${h}%; min-height: 0`
        : `min-height: ${h}%`;
    return `position: absolute; grid-area: auto; left: ${x}%; top: ${y}%; width: ${w}%; ${regraAltura}; z-index: var(--layer-stage-timer)`;
  }
  return !opcoes.sangria || opcoes.sempreGrade ? `grid-area: ${block.id}` : '';
}

/** Estilo inline do bloco: área na grade ou posição livre, aparência, título e formatação da equação. */
export function estiloInlineBloco(
  block: Block,
  ctx: {
    layout: LayoutKey;
    sangria: boolean;
    rolagem: boolean;
    editMode: boolean;
    inlineEditBlock: BlockId | null;
    conteudoPodePassar: boolean;
  },
): string {
  const formatoEquacao = block.type === 'equacao' ? equationFormatting(block.data, block.aparencia) : null;
  // O canvas de anotações também empilha a expressão e a legenda no eixo vertical.
  const equacaoEmColuna =
    ctx.layout === 'coluna' ||
    ctx.rolagem ||
    ctx.editMode ||
    ctx.inlineEditBlock !== null ||
    temComentariosOuAnotacoes(block);
  const equationAlignment =
    formatoEquacao &&
    block.type === 'equacao' &&
    block.data.grafico?.ativo !== true &&
    block.data.heatmap?.ativo !== true
      ? `justify-content:${equacaoEmColuna ? formatoEquacao.posicaoVertical : formatoEquacao.posicao};align-items:${equacaoEmColuna ? 'stretch' : formatoEquacao.posicaoVertical};text-align:${formatoEquacao.alinhamento}`
      : '';
  return [
    estiloPosicaoBloco(block, { sangria: ctx.sangria, conteudoPodePassar: ctx.conteudoPodePassar }),
    estiloAparenciaBloco(block),
    estiloTitulo(block),
    equationAlignment,
    block.type === 'lista' ? estiloDaLista(block.data) : '',
  ]
    .filter(Boolean)
    .join('; ');
}
