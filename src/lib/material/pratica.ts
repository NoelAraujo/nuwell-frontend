import type { ComentarioMaterial } from '../types';

/** Exercícios e gabaritos têm edição própria e não entram na prosa livre. */
export function notaDePratica(nota: ComentarioMaterial) {
  return nota.cat === 'exercicio' || nota.cat === 'solucao';
}

export type Questao = { enunciado: ComentarioMaterial; resposta?: ComentarioMaterial };

/** O harness intercala enunciado e solução. O editor antigo também salvava duas listas em sequência. */
export function organizarPratica(notas: readonly ComentarioMaterial[]) {
  const questoes: Questao[] = [];
  const avulsas: ComentarioMaterial[] = [];
  const grupos = new Map<string, ComentarioMaterial[]>();
  for (const nota of notas.filter(notaDePratica)) {
    const chave = nota.blockId ?? '';
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave)!.push(nota);
  }
  const pares = new Map<string, ComentarioMaterial>();
  for (const grupo of grupos.values()) {
    const metade = grupo.length / 2;
    const listas = Number.isInteger(metade) && grupo.every((n, i) => n.cat === (i < metade ? 'exercicio' : 'solucao'));
    for (const [i, nota] of grupo.entries()) {
      if (nota.cat !== 'solucao') continue;
      const anterior = grupo[listas ? i - metade : i - 1];
      if (anterior?.cat === 'exercicio') pares.set(anterior.id, nota);
      else avulsas.push(nota);
    }
  }
  for (const enunciado of notas) {
    if (enunciado.cat === 'exercicio') questoes.push({ enunciado, resposta: pares.get(enunciado.id) });
  }
  return { questoes, avulsas };
}

/** Mantém as respostas sem vínculo antes das questões para não atribuí-las a uma questão por engano. */
export function reunirPratica(
  notas: readonly ComentarioMaterial[],
  questoes: Questao[],
  avulsas: ComentarioMaterial[],
) {
  const ordenadas = [...avulsas, ...questoes.flatMap((q) => (q.resposta ? [q.enunciado, q.resposta] : [q.enunciado]))];
  let i = 0;
  const saida: ComentarioMaterial[] = [];
  for (const nota of notas) {
    if (!notaDePratica(nota)) saida.push(nota);
    else if (i < ordenadas.length) saida.push(ordenadas[i++]!);
  }
  return saida.concat(ordenadas.slice(i));
}
