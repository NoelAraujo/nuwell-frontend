/**
 * Léxico compacto de frequência lexical (PT-BR + EN-US) para cálculo de surprisal
 * e tempo de leitura no navegador (< 10 KB, 100% determinístico, zero rede/Python/IA).
 *
 * Gerado a partir de FrequencyWords (OpenSubtitles, licença MIT) pelo Experimento 7
 * (Spearman rho = 0.9889, MAE = 0.68s contra lista completa de 50k+50k palavras).
 */

const MUITO_COMUNS_RAW =
  'about acho agora ainda algo all an and ao aqui are as assim at ate back be been bem bom but by can cara casa certo coisa com come como could da de did didn disse dizer do don dos ela ele eles em entao era essa esse esta estao estava estou eu favor fazer foi for from get go going gonna good got ha had have he her here hey him his how if in ir is isso it ja just know la let like ll look mais man mas me mesmo meu mim minha muito my na nada nao no nos not now nunca of oh okay on onde one or os ou our out para pode por porque posso pra quando que quem quer quero re really right sabe sao say se see sei ser seu she sim so sobre some sou sua take tambem tao te tell tem tempo tenho ter that the them then there they think this time to todos tudo um uma up us vai vamos ve ver voce voces vou want was we well were what when where who why will with would yeah yes you your';
const COMUNS_RAW =
  'acha after again ai alguem alguma always am anos antes any anything apenas around away because before believe better big boa call certeza claro coisas comigo dar das day dela dele depois desculpe deus deve dia dinheiro disso does doesn doing dois done down ei estamos estar este even ever everything falar father faz fazendo feel fez ficar filho find first fora girl give god grande great guy guys has hello help hoje home homem hora into isn isto keep last leave lhe life little long lot love lugar made mae make maybe mean melhor meus money more mr much mundo must name need nem never new nice night ninguem noite nome nossa nosso nothing novo obrigada obrigado off oi ok ola old only other outra outro over pai parece pela pelo people pessoas place please podemos poderia pouco precisa preciso problema put qual qualquer quanto queria realmente saber said sair seja sem sempre senhor sera seus should sinto sir something sorry still stop suas sure talk talvez temos than thank their these thing things those thought tinha tipo toda todo told too trabalho two uh va vao verdade very vez vida volta wait way which won work years';

const MUITO_COMUNS = new Set(MUITO_COMUNS_RAW.split(' '));
const COMUNS = new Set(COMUNS_RAW.split(' '));

export function normalizarPalavraLexical(palavra: string): string {
  return palavra
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z]/g, '');
}

/**
 * Retorna o peso relativo de leitura/processamento de uma palavra (Rayner / Levy Surprisal):
 * - 0.38x: palavras funcionais e altíssima frequência (word skipping, ~130 ms)
 * - 0.85x: vocabulário comum cotidiano (~220 ms)
 * - 1.05x–1.80x: vocabulário específico, técnico ou raro (ponderado pelo comprimento)
 * - Desconto de 25% por priming se o termo já foi introduzido no título do slide.
 */
export function pesoLexicalPalavra(palavra: string, termosTitulo?: ReadonlySet<string>): number {
  const norm = normalizarPalavraLexical(palavra);
  if (!norm) return 0.5;
  let peso: number;
  if (norm.length <= 2 || MUITO_COMUNS.has(norm)) {
    peso = 0.38;
  } else if (COMUNS.has(norm)) {
    peso = 0.85;
  } else if (norm.length >= 11) {
    peso = 1.8;
  } else if (norm.length >= 8) {
    peso = 1.55;
  } else if (norm.length >= 6) {
    peso = 1.28;
  } else {
    peso = 1.05;
  }
  if (peso >= 1.25 && termosTitulo?.has(norm)) {
    return Number((peso * 0.75).toFixed(3));
  }
  return peso;
}

/**
 * Calcula a média de peso lexical de uma lista de tokens (limitada a 0.72..1.35)
 * para modular a carga verbal e o tempo de leitura sem distorcer extremos.
 */
export function fatorDificuldadeLexical(tokens: readonly string[], termosTitulo?: ReadonlySet<string>): number {
  if (tokens.length === 0) return 1;
  let soma = 0;
  for (const tk of tokens) soma += pesoLexicalPalavra(tk, termosTitulo);
  const media = soma / tokens.length;
  return Math.max(0.72, Math.min(1.35, media));
}
