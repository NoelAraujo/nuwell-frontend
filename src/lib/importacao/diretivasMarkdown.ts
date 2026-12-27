/**
 * Parsers bilíngues (PT-BR e EN-US) das diretivas Markdown ricas do nuwell:
 * - `:::comparacao` / `:::comparison`
 * - `:::dinamico` / `:::dynamic` / `:::fundo-dinamico` / `:::dynamic-bg`
 * - `:::dispositivo` / `:::device`
 * - `:::vazado` / `:::texto-vazado` / `:::cutout` / `:::cutout-text`
 * - `:::objeto3d` / `:::object3d` / `:::3d`
 */
import { criarDadosComparacao, LIMITES_COMPARACAO, type DadosComparacao } from '../blocos/comparacao/modelo.ts';
import {
  coresDaPaleta,
  criarDadosDinamico,
  ESTILOS_DINAMICO,
  LIMITES_DINAMICO,
  type AlinhamentoDinamico,
  type DadosDinamico,
  type EstiloDinamico,
  type PaletaNomeadaDinamico,
  PALETAS_DINAMICO,
  type PaletaDinamico,
} from '../blocos/dinamico/modelo.ts';
import {
  criarDadosDispositivo,
  LIMITES_DISPOSITIVO,
  type AparelhoDispositivo,
  type CorDispositivo,
  type DadosDispositivo,
  type FundoDispositivo,
  type OrientacaoDispositivo,
} from '../blocos/dispositivo/modelo.ts';
import {
  criarDadosVazado,
  LIMITES_VAZADO,
  type AlinhamentoVazado,
  type DadosVazado,
  type TipoFundoVazado,
} from '../blocos/vazado/modelo.ts';
import { criarDadosObjeto3d, type DadosObjeto3d } from '../blocos/objeto3d/modelo.ts';

export const DIRETIVA_COMPARACAO = /^:::\s*(comparacao|compara[cç][aã]o|comparison|compare)\s*$/i;
export const DIRETIVA_DINAMICO =
  /^:::\s*(dinamico|din[aâ]mico|fundo-dinamico|dynamic|dynamic-bg|dynamic-background)\s*$/i;
export const DIRETIVA_DISPOSITIVO = /^:::\s*(dispositivo|device|mockup)\s*$/i;
export const DIRETIVA_VAZADO = /^:::\s*(vazado|texto-vazado|cutout|cutout-text)\s*$/i;
export const DIRETIVA_OBJETO3D = /^:::\s*(objeto3d|objeto-3d|object3d|object-3d|3d)\s*$/i;

const HEX_COR = /^#[0-9a-fA-F]{6}$/;

function normalizarChave(chave: string): string {
  return chave
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[_\s]+/g, '-');
}

function normalizarValorEnum(valor: string): string {
  return valor
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function lerNumero(valor: string | undefined, min: number, max: number): number | undefined {
  if (!valor) return undefined;
  const n = Number(valor.replace(',', '.').replace(/%$/, '').trim());
  if (!Number.isFinite(n)) return undefined;
  return Math.max(min, Math.min(max, n));
}

function lerBooleano(valor: string | undefined): boolean | undefined {
  if (!valor) return undefined;
  const v = normalizarValorEnum(valor);
  if (['sim', 'true', 'yes', 'on', '1'].includes(v)) return true;
  if (['nao', 'false', 'no', 'off', '0'].includes(v)) return false;
  return undefined;
}

function extrairKV(linhas: readonly string[]): { kv: Record<string, string>; livres: string[] } {
  const kv: Record<string, string> = {};
  const livres: string[] = [];
  for (const linha of linhas) {
    const t = linha.trim();
    if (!t) continue;
    const m = /^([a-zA-ZÀ-ÿ0-9_-][a-zA-ZÀ-ÿ0-9_\s-]{0,32}):\s*(.*)$/.exec(t);
    if (m) {
      kv[normalizarChave(m[1]!)] = m[2]!.trim();
    } else {
      livres.push(t);
    }
  }
  return { kv, livres };
}

function primeiro(kv: Record<string, string>, ...chaves: string[]): string | undefined {
  for (const c of chaves) {
    const v = kv[c];
    if (v !== undefined && v !== '') return v;
  }
  return undefined;
}

/** `:::comparacao` / `:::comparison` */
export function parsearDiretivaComparacao(linhas: readonly string[]): DadosComparacao {
  const dados = criarDadosComparacao();
  const { kv } = extrairKV(linhas);

  const imgInicial = primeiro(kv, 'inicial', 'antes', 'before', 'initial', 'imagem-inicial', 'before-image');
  const imgRevelada = primeiro(kv, 'revelada', 'depois', 'after', 'revealed', 'imagem-revelada', 'after-image');
  if (imgInicial) dados.inicial.imagem = imgInicial;
  if (imgRevelada) dados.revelada.imagem = imgRevelada;

  const nomeInicial = primeiro(kv, 'nome-inicial', 'rotulo-inicial', 'before-label', 'initial-label', 'label-before');
  const nomeRevelada = primeiro(kv, 'nome-revelada', 'rotulo-revelada', 'after-label', 'revealed-label', 'label-after');
  if (nomeInicial) dados.inicial.nome = nomeInicial.slice(0, LIMITES_COMPARACAO.nome);
  if (nomeRevelada) dados.revelada.nome = nomeRevelada.slice(0, LIMITES_COMPARACAO.nome);

  const descInicial = primeiro(kv, 'descricao-inicial', 'before-description', 'initial-description');
  const descRevelada = primeiro(kv, 'descricao-revelada', 'after-description', 'revealed-description');
  if (descInicial) dados.inicial.descricao = descInicial.slice(0, LIMITES_COMPARACAO.descricao);
  if (descRevelada) dados.revelada.descricao = descRevelada.slice(0, LIMITES_COMPARACAO.descricao);

  const dir = primeiro(kv, 'direcao', 'direction');
  if (dir) {
    const v = normalizarValorEnum(dir);
    if (v === 'horizontal' || v === 'vertical') dados.revelacao.direcao = v;
  }

  const pos = lerNumero(primeiro(kv, 'posicao', 'posicao-inicial', 'position', 'initial-position'), 0, 100);
  if (pos !== undefined) dados.revelacao.posicaoInicial = pos;

  const modo = primeiro(kv, 'modo', 'mode');
  if (modo) {
    const v = normalizarValorEnum(modo);
    if (v === 'automatico' || v === 'auto' || v === 'automatic') dados.revelacao.modo = 'automatico';
    else if (v === 'manual') dados.revelacao.modo = 'manual';
  }

  const dur = lerNumero(
    primeiro(kv, 'duracao', 'duration'),
    LIMITES_COMPARACAO.duracaoMin,
    LIMITES_COMPARACAO.duracaoMax,
  );
  if (dur !== undefined) dados.revelacao.duracao = dur;

  return dados;
}

const MAPA_ESTILO_DINAMICO: Record<string, EstiloDinamico> = {
  malha: 'malha',
  mesh: 'malha',
  aurora: 'aurora',
  conico: 'conico',
  conic: 'conico',
};

const MAPA_PALETA_DINAMICO: Record<string, PaletaNomeadaDinamico> = {
  aurora: 'aurora',
  entardecer: 'entardecer',
  sunset: 'entardecer',
  oceano: 'oceano',
  ocean: 'oceano',
  papel: 'papel',
  paper: 'papel',
  grafite: 'grafite',
  graphite: 'grafite',
};

/** `:::dinamico` / `:::dynamic` */
export function parsearDiretivaDinamico(linhas: readonly string[], idioma: 'pt-BR' | 'en-US' = 'pt-BR'): DadosDinamico {
  const dados = criarDadosDinamico(idioma);
  const { kv, livres } = extrairKV(linhas);

  const titulo = primeiro(kv, 'titulo', 'title') ?? livres[0];
  const subtitulo = primeiro(kv, 'subtitulo', 'subtitle') ?? livres[1];
  if (titulo !== undefined) dados.titulo = titulo.slice(0, LIMITES_DINAMICO.titulo);
  if (subtitulo !== undefined) dados.subtitulo = subtitulo.slice(0, LIMITES_DINAMICO.subtitulo);

  const estiloRaw = primeiro(kv, 'estilo', 'style');
  if (estiloRaw) {
    const v = normalizarValorEnum(estiloRaw);
    if (MAPA_ESTILO_DINAMICO[v]) {
      dados.estilo = MAPA_ESTILO_DINAMICO[v]!;
    } else if ((ESTILOS_DINAMICO as readonly string[]).includes(v)) {
      dados.estilo = v as EstiloDinamico;
    }
  }

  const paletaRaw = primeiro(kv, 'paleta', 'palette', 'tema', 'theme');
  if (paletaRaw) {
    const v = normalizarValorEnum(paletaRaw);
    const paleta =
      MAPA_PALETA_DINAMICO[v] ?? (PALETAS_DINAMICO.includes(v as PaletaDinamico) ? (v as PaletaDinamico) : undefined);
    if (paleta) {
      dados.paleta = paleta;
      if ((paleta as string) !== 'custom') dados.cores = coresDaPaleta(paleta as PaletaNomeadaDinamico);
    }
  }

  const alinhamentoRaw = primeiro(kv, 'alinhamento', 'align', 'alignment');
  if (alinhamentoRaw) {
    const v = normalizarValorEnum(alinhamentoRaw);
    const mapa: Record<string, AlinhamentoDinamico> = {
      esquerda: 'esquerda',
      left: 'esquerda',
      centro: 'centro',
      center: 'centro',
      direita: 'direita',
      right: 'direita',
    };
    if (mapa[v]) dados.alinhamento = mapa[v]!;
  }

  const vel = lerNumero(
    primeiro(kv, 'velocidade', 'speed'),
    LIMITES_DINAMICO.velocidadeMin,
    LIMITES_DINAMICO.velocidadeMax,
  );
  if (vel !== undefined) dados.velocidade = vel;

  const anim = lerBooleano(primeiro(kv, 'animacao', 'animation', 'animate'));
  if (anim !== undefined) dados.animacao = anim;

  const corTexto = primeiro(kv, 'cor-texto', 'text-color', 'cortexto');
  if (corTexto && HEX_COR.test(corTexto)) dados.corTexto = corTexto;

  return dados;
}

const MAPA_APARELHO: Record<string, AparelhoDispositivo> = {
  celular: 'celular',
  phone: 'celular',
  smartphone: 'celular',
  mobile: 'celular',
  tablet: 'tablet',
  notebook: 'notebook',
  laptop: 'notebook',
  conjunto: 'conjunto',
  set: 'conjunto',
  bundle: 'conjunto',
};

const MAPA_ORIENTACAO: Record<string, OrientacaoDispositivo> = {
  retrato: 'retrato',
  portrait: 'retrato',
  paisagem: 'paisagem',
  landscape: 'paisagem',
};

const MAPA_COR_DISPOSITIVO: Record<string, CorDispositivo> = {
  titanio: 'titanio',
  titanium: 'titanio',
  preto: 'preto',
  black: 'preto',
  branco: 'branco',
  white: 'branco',
  azul: 'azul',
  blue: 'azul',
  dourado: 'dourado',
  gold: 'dourado',
};

const MAPA_FUNDO_DISPOSITIVO: Record<string, FundoDispositivo> = {
  claro: 'claro',
  light: 'claro',
  escuro: 'escuro',
  dark: 'escuro',
  degrade: 'degrade',
  gradient: 'degrade',
  transparente: 'transparente',
  transparent: 'transparente',
};

/** `:::dispositivo` / `:::device` */
export function parsearDiretivaDispositivo(linhas: readonly string[]): DadosDispositivo {
  const dados = criarDadosDispositivo();
  const { kv } = extrairKV(linhas);

  const aparelho = primeiro(kv, 'aparelho', 'device', 'tipo', 'type');
  if (aparelho) {
    const v = MAPA_APARELHO[normalizarValorEnum(aparelho)];
    if (v) dados.aparelho = v;
  }

  const orientacao = primeiro(kv, 'orientacao', 'orientation');
  if (orientacao) {
    const v = MAPA_ORIENTACAO[normalizarValorEnum(orientacao)];
    if (v) dados.orientacao = v;
  }

  const cor = primeiro(kv, 'cor', 'color');
  if (cor) {
    const v = MAPA_COR_DISPOSITIVO[normalizarValorEnum(cor)];
    if (v) dados.cor = v;
  }

  const fundo = primeiro(kv, 'fundo', 'background');
  if (fundo) {
    const v = MAPA_FUNDO_DISPOSITIVO[normalizarValorEnum(fundo)];
    if (v) dados.fundo = v;
  }

  const img = primeiro(kv, 'imagem', 'image', 'tela', 'screen');
  if (img) dados.telas.principal.imagem = img;

  const alt = primeiro(kv, 'alt', 'descricao', 'description');
  if (alt) dados.telas.principal.alt = alt;

  const imgSec = primeiro(kv, 'imagem-secundaria', 'secondary-image', 'tela-secundaria', 'secondary-screen');
  if (imgSec) {
    dados.telas.secundaria = { imagem: imgSec, alt: '', ajuste: 'preencher' };
  }

  const tamanho = lerNumero(
    primeiro(kv, 'tamanho', 'size', 'scale', 'escala'),
    LIMITES_DISPOSITIVO.tamanhoMin,
    LIMITES_DISPOSITIVO.tamanhoMax,
  );
  if (tamanho !== undefined) dados.tamanho = tamanho;

  const rotacao = lerNumero(
    primeiro(kv, 'rotacao', 'rotation'),
    LIMITES_DISPOSITIVO.rotacaoMin,
    LIMITES_DISPOSITIVO.rotacaoMax,
  );
  if (rotacao !== undefined) dados.pose.rotacao = rotacao;

  const inclinacao = lerNumero(
    primeiro(kv, 'inclinacao', 'tilt'),
    LIMITES_DISPOSITIVO.inclinacaoMin,
    LIMITES_DISPOSITIVO.inclinacaoMax,
  );
  if (inclinacao !== undefined) dados.pose.inclinacao = inclinacao;

  return dados;
}

/** `:::vazado` / `:::cutout` */
export function parsearDiretivaVazado(linhas: readonly string[], idioma: 'pt-BR' | 'en-US' = 'pt-BR'): DadosVazado {
  const dados = criarDadosVazado(idioma);
  const { kv, livres } = extrairKV(linhas);

  const texto =
    primeiro(kv, 'texto', 'text') ?? (livres.length ? livres.slice(0, LIMITES_VAZADO.linhasMax).join('\n') : undefined);
  if (texto) dados.texto = texto;

  const fundoRaw = primeiro(kv, 'fundo', 'background', 'tipo-fundo', 'background-type');
  if (fundoRaw) {
    const v = normalizarValorEnum(fundoRaw);
    const mapa: Record<string, TipoFundoVazado> = {
      cor: 'cor',
      color: 'cor',
      gradiente: 'gradiente',
      gradient: 'gradiente',
      imagem: 'imagem',
      image: 'imagem',
    };
    if (mapa[v]) dados.fundo.tipo = mapa[v]!;
  }

  const cor = primeiro(kv, 'cor', 'color');
  if (cor && HEX_COR.test(cor)) {
    dados.fundo.cor = cor;
    if (!fundoRaw) dados.fundo.tipo = 'cor';
  }

  const gradIni = primeiro(kv, 'gradiente-inicio', 'gradient-start', 'inicio', 'start');
  const gradFim = primeiro(kv, 'gradiente-fim', 'gradient-end', 'fim', 'end');
  if (gradIni && HEX_COR.test(gradIni)) {
    dados.fundo.gradiente.inicio = gradIni;
    if (!fundoRaw) dados.fundo.tipo = 'gradiente';
  }
  if (gradFim && HEX_COR.test(gradFim)) {
    dados.fundo.gradiente.fim = gradFim;
    if (!fundoRaw) dados.fundo.tipo = 'gradiente';
  }

  const angulo = lerNumero(primeiro(kv, 'angulo', 'angle'), LIMITES_VAZADO.anguloMin, LIMITES_VAZADO.anguloMax);
  if (angulo !== undefined) dados.fundo.gradiente.angulo = angulo;

  const img = primeiro(kv, 'imagem', 'image');
  if (img) {
    dados.fundo.imagem = img;
    if (!fundoRaw) dados.fundo.tipo = 'imagem';
  }

  const alignRaw = primeiro(kv, 'alinhamento', 'align', 'alignment');
  if (alignRaw) {
    const v = normalizarValorEnum(alignRaw);
    const mapa: Record<string, AlinhamentoVazado> = {
      esquerda: 'esquerda',
      left: 'esquerda',
      centro: 'centro',
      center: 'centro',
      direita: 'direita',
      right: 'direita',
    };
    if (mapa[v]) dados.visual.alinhamento = mapa[v]!;
  }

  const tamanho = lerNumero(primeiro(kv, 'tamanho', 'size'), LIMITES_VAZADO.tamanhoMin, LIMITES_VAZADO.tamanhoMax);
  if (tamanho !== undefined) dados.visual.tamanho = tamanho;

  const maiusculas = lerBooleano(primeiro(kv, 'maiusculas', 'uppercase'));
  if (maiusculas !== undefined) dados.visual.maiusculas = maiusculas;

  return dados;
}

/** `:::objeto3d` / `:::object3d` / `:::3d` */
export function parsearDiretivaObjeto3d(linhas: readonly string[]): DadosObjeto3d {
  const dados = criarDadosObjeto3d();
  const { kv } = extrairKV(linhas);

  const arquivo = primeiro(kv, 'arquivo', 'file', 'modelo', 'model', 'src');
  if (arquivo) dados.modelo.arquivo = arquivo;

  const nome = primeiro(kv, 'nome', 'name', 'titulo', 'title');
  if (nome) dados.modelo.nome = nome;

  const escala = lerNumero(primeiro(kv, 'escala', 'scale'), 0.05, 20);
  if (escala !== undefined) dados.modelo.escala = escala;

  const autor = primeiro(kv, 'autor', 'author');
  if (autor) dados.credito.autor = autor;
  const licenca = primeiro(kv, 'licenca', 'license');
  if (licenca) dados.credito.licenca = licenca;
  const fonte = primeiro(kv, 'fonte', 'source');
  if (fonte) dados.credito.fonte = fonte;

  const luz = primeiro(kv, 'luz', 'light', 'lighting');
  if (luz) {
    const v = normalizarValorEnum(luz);
    if (v === 'estudio' || v === 'studio') dados.luz.predefinicao = 'estudio';
    else if (v === 'suave' || v === 'soft') dados.luz.predefinicao = 'suave';
    else if (v === 'contraste' || v === 'contrast') dados.luz.predefinicao = 'contraste';
  }

  const fundo = primeiro(kv, 'fundo', 'background');
  if (fundo) {
    const v = normalizarValorEnum(fundo);
    if (v === 'transparente' || v === 'transparent') dados.fundo.tipo = 'transparente';
    else if (v === 'tema' || v === 'theme') dados.fundo.tipo = 'tema';
  }

  const rotacao = primeiro(kv, 'rotacao', 'rotation');
  if (rotacao) {
    const v = normalizarValorEnum(rotacao);
    if (v === 'automatica' || v === 'auto' || v === 'automatic' || v === 'sim' || v === 'true' || v === 'on') {
      dados.rotacao.modo = 'automatica';
    } else if (v === 'desligada' || v === 'off' || v === 'false' || v === 'nao' || v === 'no') {
      dados.rotacao.modo = 'desligada';
    }
  }

  const eixo = primeiro(kv, 'eixo', 'axis');
  if (eixo) {
    const v = normalizarValorEnum(eixo);
    if (v === 'x' || v === 'y' || v === 'z') dados.rotacao.eixo = v;
  }

  const vel = lerNumero(primeiro(kv, 'velocidade', 'speed'), 1, 180);
  if (vel !== undefined) dados.rotacao.velocidade = vel;

  return dados;
}
