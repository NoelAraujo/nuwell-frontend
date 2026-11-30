import type { Block } from '../../types';
import { validarDadosTitulo, validarEstiloTitulo } from './ndjson.ts';
import { defaults, styleKeys, type TitleModel } from './modelo.js';

type TitleBlock = Extract<Block, { type: 'titulo' }>;

function colorToHex(value: string | undefined): string {
  if (!value) return '';
  if (/^#[\da-f]{6}$/i.test(value)) return value.toLowerCase();
  if (/^#[\da-f]{3}$/i.test(value)) {
    return `#${[...value.slice(1)]
      .map((char) => char + char)
      .join('')
      .toLowerCase()}`;
  }
  if (typeof document === 'undefined' || !document.body) return '';

  const probe = document.createElement('span');
  try {
    probe.style.color = value;
    if (!probe.style.color) return '';

    probe.style.display = 'none';
    document.body.append(probe);
    const channels = getComputedStyle(probe).color.match(/[\d.]+/g);
    if (!channels || channels.length < 3) return '';

    const hex = channels.slice(0, 3).map((channel) => {
      const number = Math.max(0, Math.min(255, Math.round(Number(channel))));
      return number.toString(16).padStart(2, '0');
    });
    return `#${hex.join('')}`;
  } catch {
    return '';
  } finally {
    probe.remove();
  }
}

export function modeloDoBloco(block: TitleBlock, slide: string): TitleModel {
  const appearance = block.aparencia ?? {};
  const styled = appearance.titulo ?? {};
  // render.ts: cores rápidas (e alinhamento) vencem enquanto existem. O estúdio abre
  // mostrando o que o slide exibe e, ao aplicar, o bloco guarda só o estilo do estúdio.
  const quick = {
    titleColor: colorToHex(appearance.corTexto),
    subtitleColor: colorToHex(appearance.corSecundaria),
    background: colorToHex(appearance.corFundo),
  };
  const migrated = Object.fromEntries(Object.entries(quick).filter(([, value]) => value));
  const model: TitleModel = {
    ...structuredClone(defaults),
    align: appearance.alinhamento ?? 'left',
    gap: appearance.espaco ?? defaults.gap,
    border: Boolean(appearance.borda),
    accentColor: colorToHex(appearance.borda) || defaults.accentColor,
    ...styled,
    ...migrated,
    // Fundo rápido é opaco no render.
    ...(migrated.background ? { bgAlpha: 100 } : {}),
    ...(appearance.alinhamento ? { align: appearance.alinhamento } : {}),
    id: block.id,
    slide,
    title: block.data.titulo,
    subtitle: block.data.subtitulo,
    showSubtitle: !block.data.semSubtitulo,
    kind: block.data.tipoVisual ?? 'Título',
    description: block.data.descricao ?? '',
    marks: {
      title: structuredClone(block.data.formatacao?.titulo ?? []),
      subtitle: structuredClone(block.data.formatacao?.subtitulo ?? []),
    },
  };
  return model;
}

export function blocoDoModelo(original: TitleBlock, model: TitleModel): TitleBlock {
  const style = Object.fromEntries(styleKeys.map((key) => [key, model[key]]));
  const styleError = validarEstiloTitulo(style);
  if (styleError) throw new Error(styleError);

  const result: TitleBlock = {
    ...original,
    data: {
      ...original.data,
      titulo: model.title,
      subtitulo: model.subtitle,
      semSubtitulo: !model.showSubtitle,
      descricao: model.description,
      tipoVisual: model.kind,
      formatacao: {
        titulo: model.marks.title,
        subtitulo: model.marks.subtitle,
      },
    },
    aparencia: { titulo: style },
  };
  const dataError = validarDadosTitulo(result.data);
  if (dataError) throw new Error(dataError);
  return result;
}

/** Texto do bloco "texto" que nasce ao converter um título: título e subtítulo em parágrafos. */
export function textoDoTituloConvertido(model: Pick<TitleModel, 'title' | 'subtitle'>): string {
  return [model.title, model.subtitle].filter(Boolean).join('\n\n');
}
