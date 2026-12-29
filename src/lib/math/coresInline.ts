import { lerCorHarmonica } from '../coresHarmonicas.ts';
import {
  accent,
  compositeOver,
  contrastRatio,
  INK_CLARO,
  INK_ESCURO,
  melhorTomContraste,
  palette,
  parseColor,
  toHex,
} from '../block-studio/cores.ts';

export interface SwatchCorInline {
  id: string;
  valor: string;
  preview: string;
  rotuloPt: string;
  rotuloEn: string;
}

/** Paleta rápida para cor da letra em trechos inline (`\textcolor{...}{...}`). */
export const CORES_TEXTO_INLINE: readonly SwatchCorInline[] = [
  {
    id: 'acento',
    valor: 'accent',
    preview: 'var(--accent, #256779)',
    rotuloPt: 'Acento do tema',
    rotuloEn: 'Theme accent',
  },
  { id: 'vermelho', valor: '#dc2626', preview: '#dc2626', rotuloPt: 'Vermelho', rotuloEn: 'Red' },
  { id: 'laranja', valor: '#ea580c', preview: '#ea580c', rotuloPt: 'Laranja', rotuloEn: 'Orange' },
  { id: 'ambar', valor: '#d97706', preview: '#d97706', rotuloPt: 'Âmbar', rotuloEn: 'Amber' },
  { id: 'verde', valor: '#16a34a', preview: '#16a34a', rotuloPt: 'Verde', rotuloEn: 'Green' },
  { id: 'azul', valor: '#2563eb', preview: '#2563eb', rotuloPt: 'Azul', rotuloEn: 'Blue' },
  { id: 'roxo', valor: '#7c3aed', preview: '#7c3aed', rotuloPt: 'Roxo', rotuloEn: 'Purple' },
  { id: 'rosa', valor: '#db2777', preview: '#db2777', rotuloPt: 'Rosa', rotuloEn: 'Pink' },
  { id: 'cinza', valor: '#64748b', preview: '#64748b', rotuloPt: 'Cinza', rotuloEn: 'Gray' },
];

/** Paleta rápida para marca-texto / fundo da palavra (`\colorbox{...}{...}`). */
export const CORES_MARCADOR_INLINE: readonly SwatchCorInline[] = [
  { id: 'amarelo', valor: '#fde04788', preview: '#fde047', rotuloPt: 'Amarelo', rotuloEn: 'Yellow' },
  { id: 'verde', valor: '#86efac80', preview: '#86efac', rotuloPt: 'Verde', rotuloEn: 'Green' },
  { id: 'azul', valor: '#93c5fd80', preview: '#93c5fd', rotuloPt: 'Azul', rotuloEn: 'Blue' },
  { id: 'rosa', valor: '#f9a8d480', preview: '#f9a8d4', rotuloPt: 'Rosa', rotuloEn: 'Pink' },
  { id: 'laranja', valor: '#fdba7480', preview: '#fdba74', rotuloPt: 'Laranja', rotuloEn: 'Orange' },
  { id: 'roxo', valor: '#d8b4fe80', preview: '#d8b4fe', rotuloPt: 'Roxo', rotuloEn: 'Purple' },
];

const NOMES_DO_DESTAQUE = new Set(['accent', 'acento', 'primary']);

const NOMES_CORES_TEXTO: Record<string, string> = {
  accent: 'var(--accent, #256779)',
  acento: 'var(--accent, #256779)',
  primary: 'var(--accent, #256779)',
  // Roda das cores a partir do destaque: as mesmas palavras valem nas fórmulas (`coresFormula.ts`).
  destaque1: 'var(--harmonia-wheel-0)',
  destaque2: 'var(--harmonia-wheel-1)',
  destaque3: 'var(--harmonia-wheel-2)',
  destaque4: 'var(--harmonia-wheel-3)',
  red: '#dc2626',
  vermelho: '#dc2626',
  crimson: '#be123c',
  orange: '#ea580c',
  laranja: '#ea580c',
  amber: '#d97706',
  ambar: '#d97706',
  yellow: '#ca8a04',
  amarelo: '#ca8a04',
  green: '#16a34a',
  verde: '#16a34a',
  emerald: '#059669',
  teal: '#0d9488',
  cyan: '#0891b2',
  ciano: '#0891b2',
  blue: '#2563eb',
  azul: '#2563eb',
  indigo: '#4f46e5',
  purple: '#7c3aed',
  violet: '#7c3aed',
  roxo: '#7c3aed',
  magenta: '#c026d3',
  pink: '#db2777',
  rosa: '#db2777',
  brown: '#92400e',
  marrom: '#92400e',
  gray: '#64748b',
  grey: '#64748b',
  cinza: '#64748b',
  black: '#0f172a',
  preto: '#0f172a',
  white: '#ffffff',
  branco: '#ffffff',
};

const NOMES_CORES_MARCADOR: Record<string, string> = {
  accent: 'color-mix(in srgb, var(--accent, #256779) 24%, transparent)',
  acento: 'color-mix(in srgb, var(--accent, #256779) 24%, transparent)',
  yellow: '#fde04788',
  amarelo: '#fde04788',
  green: '#86efac80',
  verde: '#86efac80',
  blue: '#93c5fd80',
  azul: '#93c5fd80',
  pink: '#f9a8d480',
  rosa: '#f9a8d480',
  orange: '#fdba7480',
  laranja: '#fdba7480',
  purple: '#d8b4fe80',
  roxo: '#d8b4fe80',
  red: '#fca5a580',
  vermelho: '#fca5a580',
  gray: '#cbd5e180',
  grey: '#cbd5e180',
  cinza: '#cbd5e180',
};

const HEX_VALIDO = /^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i;

function resolverBase(cor: string, mapaNomes: Record<string, string>, destaque?: string): string | undefined {
  const limpa = cor.trim();
  if (!limpa) return undefined;
  const vinculo = lerCorHarmonica(limpa);
  if (vinculo) return palette(vinculo.tipo, destaque)[vinculo.indice]?.color;
  if (HEX_VALIDO.test(limpa)) return limpa;
  const chave = limpa
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (chave === 'accent' || chave === 'acento' || chave === 'primary') {
    return destaque || mapaNomes[chave];
  }
  return mapaNomes[chave];
}

const SLOTS_MARCADOR = new Set([
  'marcador:destaque',
  'marcador:amarelo',
  'marcador:complementar',
  'marcador:analogo',
  'marcador:contraste',
]);

function lerSlotMarcador(cor: string): string | null {
  const limpa = cor.trim().toLowerCase();
  return SLOTS_MARCADOR.has(limpa) ? limpa : null;
}

/** Resolve o argumento de `\textcolor{cor}{...}` para uma cor CSS segura. */
export function resolverCorInline(cor: string, destaque?: string): string | undefined {
  const resolvida = resolverBase(cor, NOMES_CORES_TEXTO, destaque);
  // O destaque usado como texto é a variante legível no fundo atual, claro ou escuro.
  return NOMES_DO_DESTAQUE.has(cor.trim().toLowerCase()) ? `var(--harmonia-text-0, ${resolvida})` : resolvida;
}

/** Resolve o argumento de `\colorbox{cor}{...}` para uma cor de fundo CSS segura. */
export function resolverCorMarcador(cor: string, destaque?: string): string | undefined {
  const slot = lerSlotMarcador(cor);
  if (slot) {
    return paletaMarcadorInteligente({ destaque }).find((item) => item.value === slot)?.color;
  }
  return resolverBase(cor, NOMES_CORES_MARCADOR, destaque) ?? resolverBase(cor, NOMES_CORES_TEXTO, destaque);
}

const FUNDO_ESCURO_PADRAO = '#171f23';
const TEXTO_CLARO_PADRAO = '#eaf3ee';

/**
 * Retorna um par `{ light, dark }` para o marca-texto: preserva a cor escolhida quando
 * ela já tem contraste WCAG >= 4.5 naquele tema, e adapta automaticamente a luminosidade
 * mantendo o mesmo matiz quando o usuário alterna entre tema claro e tema escuro (ou
 * coloca o texto sobre bloco/slide de tom oposto). Para referências `marcador:*`, recalcula
 * dinamicamente a partir da cor de destaque ativa.
 */
export function resolverParMarcador(cor: string, destaque?: string): { light: string; dark: string } | undefined {
  const slot = lerSlotMarcador(cor);
  if (slot) {
    const light = paletaMarcadorInteligente({ destaque, fundo: '#ffffff', texto: INK_ESCURO }).find(
      (item) => item.value === slot,
    )?.color;
    const dark = paletaMarcadorInteligente({
      destaque,
      fundo: FUNDO_ESCURO_PADRAO,
      texto: TEXTO_CLARO_PADRAO,
    }).find((item) => item.value === slot)?.color;
    if (light && dark) return { light, dark };
  }
  const base = resolverCorMarcador(cor, destaque);
  if (!base) return undefined;
  const parsed = parseColor(base);
  if (!parsed) return { light: base, dark: base };

  const [h, s] = rgbParaHsl(parsed[0], parsed[1], parsed[2]);
  const sCalibrado = Math.max(0.48, Math.min(0.86, s < 0.18 ? 0.55 : s));

  const sobreClaro = compositeOver(base, '#ffffff');
  const light =
    contrastRatio(INK_ESCURO, sobreClaro) >= 4.5 ? base : calibrarCorMarcador(h, sCalibrado, '#ffffff', INK_ESCURO);

  const sobreEscuro = compositeOver(base, FUNDO_ESCURO_PADRAO);
  const dark =
    contrastRatio(TEXTO_CLARO_PADRAO, sobreEscuro) >= 4.5
      ? base
      : calibrarCorMarcador(h, sCalibrado, FUNDO_ESCURO_PADRAO, TEXTO_CLARO_PADRAO);

  return { light, dark };
}

export type AcaoCorInline = { tipo: 'cor'; cor: string } | { tipo: 'marcador'; cor: string } | { tipo: 'limpar' };

export interface ResultadoCorInline {
  texto: string;
  selecaoInicio: number;
  selecaoFim: number;
}

function removerComandosDeCor(trecho: string): string {
  let atual = trecho;
  for (let passo = 0; passo < 6; passo += 1) {
    const proximo = atual.replace(/\\(?:textcolor|colorbox)\s*\{[^{}]*\}\s*\{([^{}]*)\}/g, '$1');
    if (proximo === atual) break;
    atual = proximo;
  }
  return atual;
}

/** Encontra se `[inicio, fim]` está imediatamente dentro do conteúdo de `\textcolor{...}{...}` ou `\colorbox{...}{...}`. */
function detectarEnvoltorioAoRedor(
  texto: string,
  inicio: number,
  fim: number,
  comandos: readonly ('textcolor' | 'colorbox')[],
): {
  inicioTotal: number;
  fimTotal: number;
  comando: 'textcolor' | 'colorbox';
  conteudoInicio: number;
  conteudoFim: number;
} | null {
  const re = new RegExp(`\\\\(${comandos.join('|')})\\s*\\{[^{}]*\\}\\s*\\{`, 'g');
  let melhor: {
    inicioTotal: number;
    fimTotal: number;
    comando: 'textcolor' | 'colorbox';
    conteudoInicio: number;
    conteudoFim: number;
  } | null = null;

  for (const match of texto.matchAll(re)) {
    const inicioTotal = match.index!;
    const conteudoInicio = inicioTotal + match[0].length;
    if (inicioTotal > inicio) break;
    let prof = 0;
    let conteudoFim = -1;
    for (let i = conteudoInicio; i < texto.length; i += 1) {
      if (texto[i] === '\\' && i + 1 < texto.length) {
        i += 1;
        continue;
      }
      if (texto[i] === '{') prof += 1;
      else if (texto[i] === '}') {
        if (prof === 0) {
          conteudoFim = i;
          break;
        }
        prof -= 1;
      }
    }
    if (conteudoFim < 0) continue;
    const fimTotal = conteudoFim + 1;
    const envolveSelecao =
      inicio >= inicioTotal &&
      fim <= fimTotal &&
      (inicio >= conteudoInicio || (inicio === inicioTotal && fim === fimTotal));
    if (envolveSelecao) {
      melhor = {
        inicioTotal,
        fimTotal,
        comando: match[1] as 'textcolor' | 'colorbox',
        conteudoInicio,
        conteudoFim,
      };
    }
  }
  return melhor;
}

/**
 * Aplica, troca ou remove `\textcolor{cor}{...}` / `\colorbox{cor}{...}` no trecho
 * selecionado `[inicio, fim]` de um texto fonte.
 */
export function aplicarCorNoTrecho(
  texto: string,
  inicioBruto: number,
  fimBruto: number,
  acao: AcaoCorInline,
): ResultadoCorInline {
  const inicio = Math.max(0, Math.min(inicioBruto, texto.length));
  const fim = Math.max(inicio, Math.min(fimBruto, texto.length));

  if (acao.tipo === 'limpar') {
    const envoltorio = detectarEnvoltorioAoRedor(texto, inicio, fim, ['textcolor', 'colorbox']);
    if (envoltorio && (inicio === fim || (inicio <= envoltorio.conteudoInicio && fim >= envoltorio.conteudoFim))) {
      const miolo = removerComandosDeCor(texto.slice(envoltorio.conteudoInicio, envoltorio.conteudoFim));
      const novoTexto = `${texto.slice(0, envoltorio.inicioTotal)}${miolo}${texto.slice(envoltorio.fimTotal)}`;
      return {
        texto: novoTexto,
        selecaoInicio: envoltorio.inicioTotal,
        selecaoFim: envoltorio.inicioTotal + miolo.length,
      };
    }
    if (inicio < fim) {
      const limpo = removerComandosDeCor(texto.slice(inicio, fim));
      const novoTexto = `${texto.slice(0, inicio)}${limpo}${texto.slice(fim)}`;
      return { texto: novoTexto, selecaoInicio: inicio, selecaoFim: inicio + limpo.length };
    }
    return { texto, selecaoInicio: inicio, selecaoFim: fim };
  }

  const comando = acao.tipo === 'cor' ? 'textcolor' : 'colorbox';
  const cor = acao.cor.trim();
  const prefixo = `\\${comando}{${cor}}{`;

  // Sem seleção: se o cursor estiver dentro do mesmo comando, troca a cor; senão insere vazio.
  if (inicio === fim) {
    const envoltorio = detectarEnvoltorioAoRedor(texto, inicio, fim, [comando]);
    if (envoltorio) {
      const miolo = texto.slice(envoltorio.conteudoInicio, envoltorio.conteudoFim);
      const novo = `${prefixo}${miolo}}`;
      const novoTexto = `${texto.slice(0, envoltorio.inicioTotal)}${novo}${texto.slice(envoltorio.fimTotal)}`;
      const deslocamento = envoltorio.inicioTotal + prefixo.length + Math.max(0, inicio - envoltorio.conteudoInicio);
      return { texto: novoTexto, selecaoInicio: deslocamento, selecaoFim: deslocamento };
    }
    const novoTexto = `${texto.slice(0, inicio)}${prefixo}}${texto.slice(fim)}`;
    const cursor = inicio + prefixo.length;
    return { texto: novoTexto, selecaoInicio: cursor, selecaoFim: cursor };
  }

  // Com seleção: se a seleção inteira corresponde a um envoltório do mesmo comando, troca só a cor.
  const envoltorio = detectarEnvoltorioAoRedor(texto, inicio, fim, [comando]);
  if (envoltorio && inicio <= envoltorio.conteudoInicio && fim >= envoltorio.conteudoFim) {
    const miolo = texto.slice(envoltorio.conteudoInicio, envoltorio.conteudoFim);
    const novo = `${prefixo}${miolo}}`;
    const novoTexto = `${texto.slice(0, envoltorio.inicioTotal)}${novo}${texto.slice(envoltorio.fimTotal)}`;
    return {
      texto: novoTexto,
      selecaoInicio: envoltorio.inicioTotal + prefixo.length,
      selecaoFim: envoltorio.inicioTotal + prefixo.length + miolo.length,
    };
  }

  // Se a seleção está parcialmente envolvida ou é texto normal, envolve o trecho selecionado.
  const selecionado = texto.slice(inicio, fim);
  const novoTexto = `${texto.slice(0, inicio)}${prefixo}${selecionado}}${texto.slice(fim)}`;
  return {
    texto: novoTexto,
    selecaoInicio: inicio + prefixo.length,
    selecaoFim: inicio + prefixo.length + selecionado.length,
  };
}

function rgbParaHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (d > 0) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
    else if (max === gn) h = ((bn - rn) / d + 2) * 60;
    else h = ((rn - gn) / d + 4) * 60;
  }
  return [h, s, l];
}

function hslParaHex(h: number, s: number, l: number): string {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = Math.max(0, Math.min(1, s));
  const ln = Math.max(0, Math.min(1, l));
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  const canal = (t: number) => {
    const u = ((t % 1) + 1) % 1;
    if (u < 1 / 6) return p + (q - p) * 6 * u;
    if (u < 1 / 2) return q;
    if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6;
    return p;
  };
  return toHex([canal(hn + 1 / 3) * 255, canal(hn) * 255, canal(hn - 1 / 3) * 255]);
}

function distanciaRgb(corA: string, corB: string): number {
  const a = parseColor(corA) ?? [255, 255, 255];
  const b = parseColor(corB) ?? [255, 255, 255];
  // Distância perceptualmente ponderada (redmean)
  const rMean = (a[0] + b[0]) / 2;
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt((2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db);
}

/**
 * Calibra um matiz (0-360) para virar um marca-texto legível e visível:
 * - garante contraste WCAG >= 4.5 entre `corTexto` e o marca-texto;
 * - garante separação visual perceptível em relação a `corFundo`.
 */
function calibrarCorMarcador(h: number, sAlvo: number, corFundo: string, corTexto: string): string {
  const fundoOpaco = compositeOver(corFundo, '#ffffff');
  const textoOpaco = compositeOver(corTexto, fundoOpaco);
  const textoEhClaro = contrastRatio(textoOpaco, '#000000') > contrastRatio(textoOpaco, '#ffffff');

  const lMin = textoEhClaro ? 0.22 : 0.7;
  const lMax = textoEhClaro ? 0.44 : 0.89;
  const lIdeal = textoEhClaro ? 0.32 : 0.81;

  let melhorHex = hslParaHex(h, sAlvo, lIdeal);
  let melhorScore = -Infinity;

  for (let l = lMin; l <= lMax + 1e-6; l += 0.025) {
    for (const s of [sAlvo, Math.min(0.92, sAlvo + 0.12), Math.max(0.42, sAlvo - 0.14)]) {
      const candidata = hslParaHex(h, s, l);
      const contrasteTxt = contrastRatio(textoOpaco, candidata);
      if (contrasteTxt < 4.5) continue;
      const distFundo = distanciaRgb(candidata, fundoOpaco);
      const contrasteFundo = contrastRatio(candidata, fundoOpaco);
      // Penaliza fortemente se ficar parecida demais com o fundo
      const penalidadeFundo = distFundo < 60 ? (60 - distFundo) * 4 : 0;
      const bonusVisibilidade = Math.min(distFundo, 180) * 0.45 + Math.min(contrasteFundo, 2.2) * 18;
      const proximidadeIdeal = 1 - Math.abs(l - lIdeal) * 2.2;
      const score = bonusVisibilidade + proximidadeIdeal * 20 - penalidadeFundo;
      if (score > melhorScore) {
        melhorScore = score;
        melhorHex = candidata;
      }
    }
  }

  // Fallback para casos de corTexto muito baixa em contraste: maximiza contraste com o texto.
  if (melhorScore === -Infinity) {
    let maiorContraste = -1;
    for (let l = 0.16; l <= 0.92; l += 0.04) {
      const candidata = hslParaHex(h, sAlvo, l);
      const c = contrastRatio(textoOpaco, candidata);
      if (c > maiorContraste) {
        maiorContraste = c;
        melhorHex = candidata;
      }
    }
  }

  return melhorHex;
}

/**
 * Gera uma paleta inteligente de marca-texto levando em conta a cor de destaque ativa,
 * a cor real do fundo (slide/bloco) e a cor do texto, garantindo contraste WCAG >= 4.5
 * para o texto e separação visual nítida contra o fundo.
 */
export function paletaMarcadorInteligente(opcoes?: {
  destaque?: string;
  fundo?: string;
  texto?: string;
}): { label: string; color: string; value: string }[] {
  const corDestaque = opcoes?.destaque || accent();
  const corFundo = compositeOver(opcoes?.fundo || '#ffffff', '#ffffff');
  const tomFundo = melhorTomContraste(corFundo, '#ffffff');
  const corTexto = opcoes?.texto ? compositeOver(opcoes.texto, corFundo) : tomFundo === 'dark' ? INK_CLARO : INK_ESCURO;

  const rgbDestaque = parseColor(corDestaque) ?? [37, 103, 121];
  const [hDestaque, sDestaque] = rgbParaHsl(rgbDestaque[0], rgbDestaque[1], rgbDestaque[2]);
  const sBase = Math.max(0.58, Math.min(0.82, sDestaque < 0.25 ? 0.68 : sDestaque));

  const candidatos: Array<{ label: string; value: string; h: number; s: number }> = [
    { label: 'Destaque', value: 'marcador:destaque', h: hDestaque, s: sBase },
    { label: 'Amarelo', value: 'marcador:amarelo', h: 48, s: 0.86 },
    { label: 'Complementar', value: 'marcador:complementar', h: (hDestaque + 165) % 360, s: sBase },
    { label: 'Análogo', value: 'marcador:analogo', h: (hDestaque + 60) % 360, s: sBase },
    { label: 'Contraste', value: 'marcador:contraste', h: (hDestaque + 290) % 360, s: sBase },
  ];

  const resultado: { label: string; color: string; value: string }[] = [];
  for (const item of candidatos) {
    let cor = calibrarCorMarcador(item.h, item.s, corFundo, corTexto);
    // Se ficou muito próxima do fundo ou de um item já escolhido, gira levemente o matiz.
    const muitoProxima = (c: string) =>
      distanciaRgb(c, corFundo) < 52 || resultado.some((r) => distanciaRgb(r.color, c) < 42);
    if (muitoProxima(cor)) {
      for (const delta of [35, -35, 75, -75, 120]) {
        const alternativa = calibrarCorMarcador((item.h + delta + 360) % 360, item.s, corFundo, corTexto);
        if (!muitoProxima(alternativa)) {
          cor = alternativa;
          break;
        }
      }
    }
    resultado.push({ label: item.label, color: cor, value: item.value });
  }

  return resultado;
}
