/** Redução entre uma tentativa e a seguinte na descida do fator. */
const PASSO_ENCAIXE = 0.93;
/** O fator não desce abaixo disto na descida em passos (o conteúdo some antes). */
const FATOR_MINIMO_DA_DESCIDA = 0.02;
/** Piso do refinamento, usado quando nem o último passo da descida coube. */
const FATOR_MINIMO = 0.001;
const ITERACOES_DO_REFINAMENTO = 7;

/**
 * Maior fator (0–`teto`) em que o conteúdo cabe. `cabe` aplica o fator e diz se coube.
 *
 * "Cabe" NÃO é monotônico no fator: texto quebrado em coluna estreita pode caber a 0,75 e não a 0,6 (outra quebra de
 * linha). A bisecção pura caía em mínimos locais diferentes a cada escala e o tamanho efetivo pulava (42 → 67 → 77 px)
 * enquanto o slider arrastava. Aqui se desce em passos fixos até o primeiro fator que cabe e só então se refina entre ele e o
 * passo anterior: o resultado é o maior fator viável, estável.
 *
 * Com `teto` abaixo de 1 o próprio teto é tentado primeiro. O chamador reaplica o fator devolvido.
 */
export function buscarMaiorFator(cabe: (fator: number) => boolean, teto: number): number {
  if (teto < 1 && cabe(teto)) return teto;

  let acima = teto,
    abaixo = FATOR_MINIMO;
  for (let fator = teto * PASSO_ENCAIXE; fator > FATOR_MINIMO_DA_DESCIDA; fator *= PASSO_ENCAIXE) {
    if (cabe(fator)) {
      abaixo = fator;
      break;
    }
    acima = fator;
  }
  for (let i = 0; i < ITERACOES_DO_REFINAMENTO; i++) {
    const meio = (abaixo + acima) / 2;
    if (cabe(meio)) abaixo = meio;
    else acima = meio;
  }
  return abaixo;
}
