/*
 * Constantes de ajuste do editor de título: receitas de espaçamento,
 * palavras ignoradas na busca e duração da animação dos grupos do painel.
 */

export const SPACING_RECIPES = {
  Compacto: { padding: 16, gap: 0.6, lineHeight: 1.02, subtitleLineHeight: 1.3 },
  Padrão: { padding: 32, gap: 1.2, lineHeight: 1.08, subtitleLineHeight: 1.5 },
  Arejado: { padding: 48, gap: 1.6, lineHeight: 1.2, subtitleLineHeight: 1.7 },
};

export const SEARCH_STOPWORDS = ['de', 'do', 'da', 'dos', 'das', 'o', 'a', 'para', 'um', 'uma'];
export const GROUP_ANIMATION_MS = 360;
