/** Imagem já decodificada, ou undefined se ainda não foi preparada (ou se falhou). */
export function imagemPronta(url: string): HTMLImageElement | undefined;
/** Baixa e decodifica. Nunca rejeita: sem a imagem, a camada mostra só a cor de fundo. */
export function prepararImagem(url: string): Promise<void>;
