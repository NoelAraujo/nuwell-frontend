import { tirarPadroesArtigo } from '../../blocos/artigo/modelo.ts';
import { tirarPadroesCena3d } from '../../blocos/cena3d/modelo.ts';
import { tirarPadroesFormas } from '../../blocos/formas/modelo.ts';
import { tirarPadroesMovimento } from '../../blocos/movimento/modelo.ts';
import { criarDadosObjeto3d } from '../../blocos/objeto3d/modelo.ts';
import { tirarPadroes } from '../../deck/ndjson.ts';
import {
  blocoJsonExtras,
  CAMPOS_JSON_DINAMICO,
  converterInlineDeckParaMarkdown,
  finalizarDiretiva,
  igualJson,
  temQuebra,
  type ContextoSerializacaoBloco,
  type SerializadorBloco,
} from './comuns.ts';

function serializarBlocoJson(
  tag: string,
  blocoId: string,
  chave: 'cena' | 'dados',
  carga: unknown,
  { completo, anexarCabecalhoComum }: ContextoSerializacaoBloco,
): string[] {
  const linhas = [completo ? `:::${tag} #${blocoId}` : `:::${tag}`];
  const extras: Record<string, unknown> = { [chave]: carga };
  if (completo) anexarCabecalhoComum(linhas, extras);
  return [...linhas, '', ...blocoJsonExtras(extras), ':::'];
}

export const serializarCena3d: SerializadorBloco<'cena3d'> = (bloco, ctx) =>
  serializarBlocoJson('cena3d', bloco.id, 'cena', tirarPadroesCena3d({ ...bloco.data }), ctx);

export const serializarGrafos: SerializadorBloco<'grafos'> = (bloco, ctx) =>
  serializarBlocoJson('grafos', bloco.id, 'cena', bloco.data, ctx);

export const serializarArtigo: SerializadorBloco<'artigo'> = (bloco, ctx) =>
  serializarBlocoJson('artigo', bloco.id, 'dados', tirarPadroesArtigo({ ...bloco.data }), ctx);

export const serializarFormas: SerializadorBloco<'formas'> = (bloco, ctx) =>
  serializarBlocoJson('formas', bloco.id, 'cena', tirarPadroesFormas({ ...bloco.data }), ctx);

export const serializarMovimento: SerializadorBloco<'movimento'> = (bloco, ctx) =>
  serializarBlocoJson('movimento', bloco.id, 'cena', tirarPadroesMovimento({ ...bloco.data }), ctx);

export const serializarDinamico: SerializadorBloco<'dinamico'> = (bloco, { modo, completo, anexarCabecalhoComum }) => {
  const d = bloco.data;
  const enxuto = tirarPadroes('dinamico', { ...d });
  const linhas = [completo ? `:::dinamico #${bloco.id}` : ':::dinamico'];
  const extras: Record<string, unknown> = {};
  if (completo) anexarCabecalhoComum(linhas, extras);
  if (d.titulo) linhas.push(`titulo: ${converterInlineDeckParaMarkdown(d.titulo, modo)}`);
  if (d.subtitulo) linhas.push(`subtitulo: ${converterInlineDeckParaMarkdown(d.subtitulo, modo)}`);
  if (enxuto.estilo) linhas.push(`estilo: ${String(enxuto.estilo)}`);
  if (enxuto.paleta) linhas.push(`paleta: ${String(enxuto.paleta)}`);
  if (enxuto.alinhamento) linhas.push(`alinhamento: ${String(enxuto.alinhamento)}`);
  if (completo) {
    if (enxuto.velocidade !== undefined) linhas.push(`velocidade: ${String(enxuto.velocidade)}`);
    if (enxuto.animacao !== undefined) linhas.push(`animacao: ${String(enxuto.animacao)}`);
    if (enxuto.suavidade !== undefined) linhas.push(`suavidade: ${String(enxuto.suavidade)}`);
    if (enxuto.grao !== undefined) linhas.push(`grao: ${String(enxuto.grao)}`);
    if (enxuto.corTexto) linhas.push(`corTexto: ${String(enxuto.corTexto)}`);
    for (const k of CAMPOS_JSON_DINAMICO) if (enxuto[k] !== undefined) extras[k] = enxuto[k];
  }
  return finalizarDiretiva(linhas, extras, completo);
};

export const serializarDispositivo: SerializadorBloco<'dispositivo'> = (bloco, { completo, anexarCabecalhoComum }) => {
  const d = bloco.data;
  const enxuto = tirarPadroes('dispositivo', { ...d });
  const linhas = [completo ? `:::dispositivo #${bloco.id}` : ':::dispositivo'];
  const extras: Record<string, unknown> = {};
  if (completo) anexarCabecalhoComum(linhas, extras);
  if (enxuto.aparelho) linhas.push(`aparelho: ${String(enxuto.aparelho)}`);
  if (enxuto.orientacao) linhas.push(`orientacao: ${String(enxuto.orientacao)}`);
  if (enxuto.cor) linhas.push(`cor: ${String(enxuto.cor)}`);
  if (enxuto.fundo) linhas.push(`fundo: ${String(enxuto.fundo)}`);
  if (d.telas.principal.imagem) linhas.push(`imagem: ${d.telas.principal.imagem}`);
  if (d.telas.principal.alt) linhas.push(`alt: ${d.telas.principal.alt}`);
  if (d.telas.secundaria?.imagem) linhas.push(`imagem-secundaria: ${d.telas.secundaria.imagem}`);
  if (completo) {
    if (enxuto.tamanho !== undefined) linhas.push(`tamanho: ${String(enxuto.tamanho)}`);
    if (enxuto.reflexo !== undefined) linhas.push(`reflexo: ${String(enxuto.reflexo)}`);
    if (enxuto.sombra !== undefined) linhas.push(`sombra: ${String(enxuto.sombra)}`);
    if (enxuto.sangria !== undefined) linhas.push(`sangria: ${String(enxuto.sangria)}`);
    if (enxuto.rotulosSangria !== undefined) linhas.push(`rotulosSangria: ${String(enxuto.rotulosSangria)}`);
    const pose = enxuto.pose as Record<string, unknown> | undefined;
    if (pose?.rotacao !== undefined) linhas.push(`rotacao: ${String(pose.rotacao)}`);
    if (pose?.inclinacao !== undefined) linhas.push(`inclinacao: ${String(pose.inclinacao)}`);
    if (pose?.abertura !== undefined) linhas.push(`abertura: ${String(pose.abertura)}`);
    if (enxuto.deslocamento) extras.deslocamento = enxuto.deslocamento;
    if (enxuto.comportamento) extras.comportamento = enxuto.comportamento;
    if (enxuto.poster) extras.poster = enxuto.poster;
    if (
      d.telas.principal.ajuste !== 'preencher' ||
      (d.telas.secundaria && (d.telas.secundaria.alt || d.telas.secundaria.ajuste !== 'preencher'))
    ) {
      extras.telas = d.telas;
    }
  }
  return finalizarDiretiva(linhas, extras, completo);
};

export const serializarVazado: SerializadorBloco<'vazado'> = (bloco, { completo, anexarCabecalhoComum }) => {
  const d = bloco.data;
  const enxuto = tirarPadroes('vazado', { ...d });
  const linhas = [completo ? `:::vazado #${bloco.id}` : ':::vazado'];
  const extras: Record<string, unknown> = {};
  if (completo) anexarCabecalhoComum(linhas, extras);
  if (d.texto) {
    if (temQuebra(d.texto)) extras.texto = d.texto;
    else linhas.push(`texto: ${d.texto}`);
  }
  if (!completo) {
    linhas.push(`fundo: ${d.fundo.tipo}`);
    if (d.fundo.tipo === 'cor') linhas.push(`cor: ${d.fundo.cor}`);
    else if (d.fundo.tipo === 'imagem' && d.fundo.imagem) linhas.push(`imagem: ${d.fundo.imagem}`);
    else if (d.fundo.tipo === 'gradiente') {
      linhas.push(`gradiente-inicio: ${d.fundo.gradiente.inicio}`);
      linhas.push(`gradiente-fim: ${d.fundo.gradiente.fim}`);
    }
    if (d.visual.alinhamento !== 'centro') linhas.push(`alinhamento: ${d.visual.alinhamento}`);
  } else {
    for (const campo of ['fundo', 'visual', 'veu', 'efeitos', 'movimento', 'tela'] as const) {
      if (enxuto[campo] !== undefined) extras[campo] = enxuto[campo];
    }
  }
  return finalizarDiretiva(linhas, extras, completo);
};

export const serializarObjeto3d: SerializadorBloco<'objeto3d'> = (bloco, { completo, anexarCabecalhoComum }) => {
  const d = bloco.data;
  const padrao = criarDadosObjeto3d();
  const linhas = [completo ? `:::objeto3d #${bloco.id}` : ':::objeto3d'];
  const extras: Record<string, unknown> = {};
  if (completo) anexarCabecalhoComum(linhas, extras);
  if (d.modelo.arquivo) linhas.push(`arquivo: ${d.modelo.arquivo}`);
  if (d.modelo.nome) linhas.push(`nome: ${d.modelo.nome}`);
  if (d.modelo.escala !== padrao.modelo.escala) linhas.push(`escala: ${d.modelo.escala}`);
  if (d.credito.autor) linhas.push(`autor: ${d.credito.autor}`);
  if (d.credito.licenca) linhas.push(`licenca: ${d.credito.licenca}`);
  if (d.credito.fonte) linhas.push(`fonte: ${d.credito.fonte}`);
  if (d.luz.predefinicao !== padrao.luz.predefinicao) linhas.push(`luz: ${d.luz.predefinicao}`);
  if (d.fundo.tipo !== padrao.fundo.tipo) linhas.push(`fundo: ${d.fundo.tipo}`);
  if (d.rotacao.modo !== padrao.rotacao.modo) linhas.push(`rotacao: ${d.rotacao.modo}`);
  if (completo) {
    if (!igualJson(d.modelo.orientacao, padrao.modelo.orientacao) || !igualJson(d.modelo.pivo, padrao.modelo.pivo)) {
      extras.modelo = { orientacao: d.modelo.orientacao, pivo: d.modelo.pivo };
    }
    if (d.credito.exigeAtribuicao) extras.exigeAtribuicao = true;
    if (!igualJson(d.camera, padrao.camera)) extras.camera = d.camera;
    if (d.luz.intensidade !== padrao.luz.intensidade || d.luz.sombraContato !== padrao.luz.sombraContato)
      extras.luz = d.luz;
    if (d.fundo.cor !== padrao.fundo.cor) extras.fundo = d.fundo;
    if (!igualJson(d.animacao, padrao.animacao)) extras.animacao = d.animacao;
    if (
      d.rotacao.eixo !== padrao.rotacao.eixo ||
      d.rotacao.velocidade !== padrao.rotacao.velocidade ||
      d.rotacao.pausarAoInteragir !== padrao.rotacao.pausarAoInteragir
    ) {
      extras.rotacao = d.rotacao;
    }
    if (d.rotulos?.length) extras.rotulos = d.rotulos;
    if (d.poster) extras.poster = d.poster;
  }
  return finalizarDiretiva(linhas, extras, completo);
};
