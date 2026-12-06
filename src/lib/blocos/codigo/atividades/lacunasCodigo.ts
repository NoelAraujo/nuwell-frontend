export interface IntervaloLacuna {
  start: number;
  end: number;
}

export interface MetadadosLacuna {
  width: number;
  multiline: boolean;
  lines: number;
}

export type NivelDificuldadeLacunas = 'easy' | 'medium' | 'hard';

export interface EsqueletoLacunas {
  segments: string[];
  meta: MetadadosLacuna[];
  skeleton: string;
}

export type ResultadoInsercaoLacuna =
  { ok: true; gaps: IntervaloLacuna[] } | { ok: false; motivo: 'vazio' | 'sobreposto' | 'fora_dos_limites' };

/** Valida que os intervalos são não vazios, ordenados, sem sobreposição e dentro da fonte. */
export function validarIntervalosLacunas(sourceCode: string, gaps: readonly IntervaloLacuna[]): boolean {
  let cursor = 0;
  for (const gap of gaps) {
    if (!Number.isInteger(gap.start) || !Number.isInteger(gap.end)) return false;
    if (gap.start < cursor || gap.end <= gap.start || gap.end > sourceCode.length) return false;
    cursor = gap.end;
  }
  return true;
}

/** Insere uma nova lacuna mantendo ordenação e rejeitando sobreposições ou seleções vazias. */
export function inserirIntervaloLacuna(
  sourceCode: string,
  atuais: readonly IntervaloLacuna[],
  novo: IntervaloLacuna,
): ResultadoInsercaoLacuna {
  const start = Math.min(novo.start, novo.end);
  const end = Math.max(novo.start, novo.end);
  if (start < 0 || end > sourceCode.length) return { ok: false, motivo: 'fora_dos_limites' };
  const trecho = sourceCode.slice(start, end);
  if (!trecho.trim()) return { ok: false, motivo: 'vazio' };

  const sobreposto = atuais.some((item) => start < item.end && end > item.start);
  if (sobreposto) return { ok: false, motivo: 'sobreposto' };

  const gaps = [...atuais, { start, end }].sort((a, b) => a.start - b.start);
  return { ok: true, gaps };
}

/** Remove uma lacuna pelo índice. */
export function removerIntervaloLacuna(atuais: readonly IntervaloLacuna[], indice: number): IntervaloLacuna[] {
  return atuais.filter((_, idx) => idx !== indice);
}

/** Divide a fonte nos trechos fixos (públicos) e metadados das lacunas, sem expor as respostas. */
export function extrairEsqueletoLacunas(sourceCode: string, gaps: readonly IntervaloLacuna[]): EsqueletoLacunas {
  const segments: string[] = [];
  const meta: MetadadosLacuna[] = [];
  let cursor = 0;

  for (const gap of gaps) {
    segments.push(sourceCode.slice(cursor, gap.start));
    const answer = sourceCode.slice(gap.start, gap.end);
    const lines = answer.split('\n');
    const longestLine = Math.max(...lines.map((line) => line.length));
    meta.push({
      width: Math.max(8, Math.min(48, longestLine + 2)),
      multiline: lines.length > 1,
      lines: Math.min(40, lines.length),
    });
    cursor = gap.end;
  }
  segments.push(sourceCode.slice(cursor));

  return {
    segments,
    meta,
    skeleton: segments.join('___'),
  };
}

/** Reconstrói o código completo preservando exatamente os trechos fixos e as respostas preenchidas. */
export function reconstruirCodigoLacunas(segments: readonly string[], respostas: readonly string[]): string {
  if (segments.length === 0) return '';
  let out = segments[0] ?? '';
  for (let i = 1; i < segments.length; i += 1) {
    out += (respostas[i - 1] ?? '') + (segments[i] ?? '');
  }
  return out;
}

interface CandidatoLacuna {
  start: number;
  end: number;
  score: number;
}

function ehLinhaComentario(trimmed: string, language: string): boolean {
  const lang = language.toLowerCase();
  if (lang === 'python' || lang === 'py' || lang === 'julia' || lang === 'jl' || lang === 'bash' || lang === 'sh') {
    return trimmed.startsWith('#');
  }
  return trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*') || trimmed.startsWith('#');
}

function pontuarExpressao(expr: string): number {
  const t = expr.trim();
  if (t.length < 3 || t.length > 64) return 0;
  let score = 1;
  // Expressões com operadores ou chamadas de função são melhores candidatas do que literais simples
  if (/[+\-*/%<>=!]/.test(t)) score += 3;
  if (/\w+\s*\(/.test(t)) score += 3;
  if (/\.\w+/.test(t)) score += 2;
  if (/^\d+(\.\d+)?$/.test(t) || /^['"][^'"]*['"]$/.test(t)) score -= 1;
  return score;
}

/**
 * Sugere automaticamente 1 (fácil), 2 (médio) ou 3 (desafio) lacunas úteis
 * no código-fonte de referência (JS/TS, Python ou outras linguagens).
 */
export function sugerirLacunasPorDificuldade(
  sourceCode: string,
  language = '',
  nivel: NivelDificuldadeLacunas = 'medium',
): IntervaloLacuna[] {
  const alvo = nivel === 'easy' ? 1 : nivel === 'hard' ? 3 : 2;
  const lines = sourceCode.split('\n');
  const candidatos: CandidatoLacuna[] = [];
  let offset = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed && !ehLinhaComentario(trimmed, language)) {
      let matchExpr: string | null = null;
      let matchIndex = -1;

      // 1) Expressão de retorno: `return <expr>`
      const retMatch = /\breturn\s+(.+?);?\s*$/.exec(line);
      if (retMatch && retMatch[1]) {
        matchExpr = retMatch[1].trim();
        matchIndex = line.indexOf(matchExpr, retMatch.index + 'return'.length);
      }

      // 2) Atribuição: `(const|let|var)? nome = <expr>` (ignora `==`, `<=`, `>=`, `!=`, `=>`)
      if (!matchExpr) {
        const assignMatch = /^\s*(?:(?:const|let|var)\s+)?[A-Za-z_]\w*\s*=\s*(?!=)(.+?);?\s*$/.exec(line);
        if (assignMatch && assignMatch[1]) {
          matchExpr = assignMatch[1].trim();
          const eqIdx = line.indexOf('=');
          matchIndex = line.indexOf(matchExpr, eqIdx + 1);
        }
      }

      // 3) Fallback: argumento de print/console.log se não houver atribuição/return
      if (!matchExpr) {
        const callMatch = /(?:print|println|console\.log)\s*\((.+)\)\s*;?\s*$/.exec(line);
        if (callMatch && callMatch[1]) {
          matchExpr = callMatch[1].trim();
          matchIndex = line.indexOf(matchExpr, callMatch.index);
        }
      }

      if (matchExpr && matchIndex >= 0) {
        const score = pontuarExpressao(matchExpr);
        if (score > 0) {
          candidatos.push({
            start: offset + matchIndex,
            end: offset + matchIndex + matchExpr.length,
            score,
          });
        }
      }
    }
    offset += line.length + 1;
  }

  // Ordena por qualidade (score desc) mantendo ordem original em empates, pega os top N e reordena por posição
  const escolhidos = [...candidatos]
    .sort((a, b) => b.score - a.score || a.start - b.start)
    .slice(0, alvo)
    .map(({ start, end }) => ({ start, end }))
    .sort((a, b) => a.start - b.start);

  return escolhidos;
}
