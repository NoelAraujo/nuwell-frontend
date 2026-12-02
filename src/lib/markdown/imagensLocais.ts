// Imagens locais viram `data:` dentro do deck (ficam no navegador). No painel Markdown isso era
// um texto de dezenas de MB: a textarea, o destaque de sintaxe e a reconciliação travavam a aba
// (30 fotos = 31 MB; 3 teclas levavam 7 s). Aqui o texto mostrado troca cada `data:` longo por
// uma referência curta `nuwell-local:<id>`; antes de reconciliar, a referência volta a ser o
// `data:` original. O deck nunca guarda a referência: ela só existe no texto do painel.

/** `data:` base64 longo o bastante para valer abreviar (miniaturas pequenas ficam inteiras). */
const DATA_URL_LONGA = /data:[a-z0-9.+-]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]{400,}/gi;
const REFERENCIA = /nuwell-local:[0-9a-f]{8}-[0-9a-z]+(?:-\d+)?/g;

/** Hash FNV-1a de 32 bits: barato em strings de MB e suficiente com o tamanho junto. */
function hash(texto: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i += 1) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export type TabelaImagensLocais = Map<string, string>;

/** Troca cada `data:` longo por `nuwell-local:<id>`, guardando o original na tabela. */
export function abreviarImagensLocais(texto: string, tabela: TabelaImagensLocais): string {
  return texto.replace(DATA_URL_LONGA, (dataUrl) => {
    const base = `nuwell-local:${hash(dataUrl)}-${dataUrl.length.toString(36)}`;
    let id = base;
    // Colisão (mesmo hash e tamanho, conteúdo diferente): sufixo numérico.
    for (let n = 1; tabela.has(id) && tabela.get(id) !== dataUrl; n += 1) id = `${base}-${n}`;
    tabela.set(id, dataUrl);
    return id;
  });
}

/** Devolve o `data:` original a cada referência conhecida; as desconhecidas ficam como estão. */
export function restaurarImagensLocais(texto: string, tabela: TabelaImagensLocais): string {
  if (!tabela.size || !texto.includes('nuwell-local:')) return texto;
  return texto.replace(REFERENCIA, (id) => tabela.get(id) ?? id);
}
