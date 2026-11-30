/**
 * Diagnóstico de "o editor de figura não abre": cada etapa do caminho
 * (clique no bloco → "Configurar bloco" → estúdio → runtime de
 * `public/figure-studio/`) escreve UMA linha no console, com o prefixo
 * `[figura]`, para o usuário filtrar, copiar e enviar. O runtime em JS puro
 * usa o mesmo formato (`registrar` em `estudioFigura.js`).
 */
export function registrarFigura(etapa: string, dados?: Record<string, unknown>) {
  const hora = new Date().toISOString().slice(11, 23);
  console.info(`[figura] ${hora} ${etapa}${dados ? ` ${JSON.stringify(dados)}` : ''}`);
}
