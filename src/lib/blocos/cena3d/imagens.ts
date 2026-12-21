import { prepararImagem } from '../../cenas3d/imagens.js';
import type { CenaMotor, MontagemCena } from '../../cenas3d/tipos.ts';
import { nomeValido, urlDaImagem } from '../../deck/projetos.ts';

const jaEhEndereco = (imagem: string) => /^(?:data:|blob:|https?:|\/)/i.test(imagem);

/** Arquivos de `imagens/` que as camadas de uma montagem usam, sem repetir. */
export const arquivosDeImagem = (montagem?: MontagemCena): string[] => [
  ...new Set((montagem?.pecas ?? []).flatMap((p) => (p.imagem && !jaEhEndereco(p.imagem) ? [p.imagem] : []))),
];

/**
 * Troca o nome do arquivo de cada camada pelo endereço dele no projeto e o decodifica, porque as peças se constroem
 * sem esperar. Sem nada a preparar devolve null. Arquivo ausente não é erro: a camada fica com a cor de fundo.
 */
export function prepararImagens(cena: CenaMotor, projeto?: string): Promise<void> | null {
  const usadas = cena.objetos.filter((o) => o.imagem);
  if (!usadas.length) return null;
  for (const o of usadas) {
    if (!jaEhEndereco(o.imagem!) && projeto && nomeValido(projeto)) o.imagem = urlDaImagem(projeto, o.imagem!);
  }
  return Promise.all(usadas.map((o) => prepararImagem(o.imagem!))).then(() => undefined);
}
