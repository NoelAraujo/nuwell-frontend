import type { Block, BlockType } from '../../types.ts';
import type { ModoMarkdown } from '../tipos.ts';
import { linhasAparencia, type ContextoSerializacaoBloco, type SerializadorBloco } from './comuns.ts';
import {
  serializarAtividade,
  serializarCodigo,
  serializarComparacao,
  serializarEquacao,
  serializarFigura,
  serializarRelogio,
  serializarTabela,
  serializarTimeline,
  serializarVideo,
} from './midiaDados.ts';
import {
  serializarCaixa,
  serializarCitacao,
  serializarFonte,
  serializarIndicador,
  serializarLista,
  serializarTexto,
  serializarTitulo,
} from './textoEstrutura.ts';
import {
  serializarArtigo,
  serializarCena3d,
  serializarDinamico,
  serializarDispositivo,
  serializarFormas,
  serializarGrafos,
  serializarMovimento,
  serializarObjeto3d,
  serializarVazado,
} from './visuais3d.ts';

const SERIALIZADORES_BLOCO: { [K in BlockType]: SerializadorBloco<K> } = {
  titulo: serializarTitulo,
  texto: serializarTexto,
  lista: serializarLista,
  equacao: serializarEquacao,
  codigo: serializarCodigo,
  tabela: serializarTabela,
  citacao: serializarCitacao,
  figura: serializarFigura,
  indicador: serializarIndicador,
  caixa: serializarCaixa,
  cena3d: serializarCena3d,
  grafos: serializarGrafos,
  artigo: serializarArtigo,
  formas: serializarFormas,
  movimento: serializarMovimento,
  relogio: serializarRelogio,
  video: serializarVideo,
  timeline: serializarTimeline,
  comparacao: serializarComparacao,
  dinamico: serializarDinamico,
  dispositivo: serializarDispositivo,
  vazado: serializarVazado,
  objeto3d: serializarObjeto3d,
  atividade: serializarAtividade,
  fonte: serializarFonte,
};

/** Serializa um bloco em linhas Markdown conforme o modo (`limpo` ou `completo`). */
export function serializarBloco(bloco: Block, modo: ModoMarkdown, oculto: boolean): string[] {
  const completo = modo === 'completo';
  const { linhas: apLinhas, tituloEstilo } = completo
    ? linhasAparencia(bloco.aparencia)
    : { linhas: [], tituloEstilo: undefined };
  const ctx: ContextoSerializacaoBloco = {
    modo,
    completo,
    oculto,
    anexarCabecalhoComum(linhas, extras) {
      if (oculto) linhas.push('oculto: true');
      linhas.push(...apLinhas);
      if (tituloEstilo) extras.aparenciaTitulo = tituloEstilo;
    },
  };
  const fn = SERIALIZADORES_BLOCO[bloco.type] as (b: Block, c: ContextoSerializacaoBloco) => string[];
  return fn(bloco, ctx);
}
