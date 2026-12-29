import { referenciaCorHarmonica } from '../coresHarmonicas';
import type { BlockAppearance } from '../types';
import { colorLine } from './cores';
import { esc, escolhas, nota } from './controlesHtml';
import { t } from './i18n';

export type DadosFerramenta = Record<string, unknown>;

export interface ContextoFerramenta {
  d: DadosFerramenta;
  ap: BlockAppearance;
}

export type RenderizadorFerramenta = (ctx: ContextoFerramenta) => string;

export interface OpcoesPaletaCampo {
  kind?: 'text' | 'background' | 'annotation';
  /** Onde o valor mora: `aparencia` do bloco ou `data` (ex.: cor do marcador da lista). */
  alvo?: 'dados' | 'aparencia';
  /** Amostras apontam para as cores harmônicas em vez do HEX fixo. */
  harmonica?: boolean;
}

export function paletaCampo(
  rotulo: string,
  chave: string,
  valor: string | undefined,
  { kind = 'text', alvo = 'aparencia', harmonica = false }: OpcoesPaletaCampo = {},
): string {
  const attr = alvo === 'aparencia' ? `data-ak="${esc(chave)}"` : `data-k="${esc(chave)}"`;
  // Sem cor própria o bloco segue o tema: o botão diz isso e permite voltar a ele.
  const tema = valor
    ? `<button type="button" class="quiet studio-color-reset" ${attr} data-color-reset>${esc(t('color.useTheme'))}</button>`
    : `<button type="button" class="quiet studio-color-reset" disabled>${esc(t('color.usingTheme'))}</button>`;
  return (
    `<section class="studio-color-field"><span class="studio-field-label">${esc(rotulo)}</span>` +
    colorLine({
      kind,
      value: valor ?? '',
      label: rotulo,
      inputAttrs: attr,
      swatchAttrs: (_item, i) =>
        `${attr} data-color-index="${i}" data-color-value="${esc(harmonica ? referenciaCorHarmonica(kind, i) : _item.color)}"`,
    }) +
    tema +
    `</section>`
  );
}

export function escolhaConverterPara(atual: unknown, destinos: [string, string][]): string {
  return escolhas(t('field.estilo'), 'converterPara', String(atual ?? ''), destinos) + nota(t('notice.previewOnly'));
}

export function escolhasAlinhamentoHorizontal(
  atual: string,
  incluirJustificado = false,
): string {
  const opcoes: [string, string][] = [
    ['left', t('opt.left')],
    ['center', t('opt.center')],
    ['right', t('opt.right')],
  ];
  if (incluirJustificado) opcoes.push(['justify', t('opt.justify')]);
  return escolhas(t('field.alignment'), 'alinhamento', atual, opcoes);
}

export function escolhasAlinhamentoVertical(atual: string): string {
  return escolhas(t('field.verticalAlignment'), 'alinhamentoVertical', atual, [
    ['top', t('opt.top')],
    ['center', t('opt.center')],
    ['bottom', t('opt.bottom')],
  ]);
}
