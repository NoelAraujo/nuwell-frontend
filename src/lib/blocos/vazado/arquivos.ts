import { arquivoValido, nomeValido, urlDaImagem } from '../../deck/projetos.ts';
import { salvarImagemProjeto } from '../../projetos/api.ts';
import { assetVazadoPreparado, type AssetVazadoPreparado } from './assets.ts';
import { validarDadosVazado, type DadosVazado } from './modelo.ts';

/** Inclui referência guardada ao mudar imagem para cor: ela continua disponível ao voltar. */
export function imagensDoVazado(dados: Pick<DadosVazado, 'fundo'>): string[] {
  return dados.fundo.imagem ? [dados.fundo.imagem] : [];
}
export function reescreverReferenciasVazado(dados: DadosVazado, referencias: ReadonlyMap<string, string>): DadosVazado {
  // Dados podem vir de proxies Svelte; structuredClone não aceita proxies.
  const novo = JSON.parse(JSON.stringify(dados)) as DadosVazado;
  novo.fundo.imagem = referencias.get(novo.fundo.imagem) ?? novo.fundo.imagem;
  const erro = validarDadosVazado(novo);
  if (erro) throw new Error(`Referência reescrita inválida: ${erro}`);
  return novo;
}
export function urlImagemVazado(referencia: string, projeto: string): string {
  if (!referencia) return '';
  if (referencia.startsWith('/api/projetos/')) {
    const rota = /^\/api\/projetos\/([^/]+)\/imagens\/([^/]+)$/.exec(referencia);
    if (rota && nomeValido(rota[1]!) && arquivoValido(rota[2]!)) return referencia;
  } else if (nomeValido(projeto) && referencia.startsWith('imagens/') && arquivoValido(referencia.slice(8))) {
    return urlDaImagem(projeto, referencia.slice(8));
  }
  throw new Error('Referência de imagem inválida.');
}
export interface OpcoesArquivosVazado {
  signal?: AbortSignal;
  espelhar?: (projeto: string, arquivo: string, blob: Blob) => Promise<void>;
}
export async function espelharImagemVazado(
  projeto: string,
  arquivo: string,
  blob: Blob,
  opcoes: OpcoesArquivosVazado,
): Promise<void> {
  if (opcoes.espelhar) await opcoes.espelhar(projeto, arquivo, blob);
  else {
    const { pastaLocal } = await import('../../projetos/pastaLocal.svelte.ts');
    await pastaLocal.espelharImagem(projeto, arquivo, blob);
  }
}
/** Não altera a entrada nem apaga o asset anterior. O estúdio só adota o resultado
 * na sessão que iniciou o upload. Cancelar pode deixar órfão; remoção exige análise
 * global de referências, nunca DELETE durante Cancelar ou substituição. */
export async function persistirImagemVazado(
  projeto: string,
  dados: DadosVazado,
  asset: AssetVazadoPreparado,
  opcoes: OpcoesArquivosVazado = {},
): Promise<{ dados: DadosVazado; arquivo: string }> {
  if (!nomeValido(projeto)) throw new Error('Projeto inválido.');
  const erro = validarDadosVazado(dados);
  if (erro) throw new Error(erro);
  if (!assetVazadoPreparado(asset)) throw new Error('Prepare e valide a imagem antes de salvar.');
  const snapshot = JSON.parse(JSON.stringify(dados)) as DadosVazado;
  const signal = opcoes.signal
    ? AbortSignal.any([opcoes.signal, AbortSignal.timeout(15000)])
    : AbortSignal.timeout(15000);
  signal.throwIfAborted();
  const arquivo = `vazado-${crypto.randomUUID()}.${asset.extensao}`;
  await salvarImagemProjeto(projeto, arquivo, asset.blob, signal);
  signal.throwIfAborted();
  await espelharImagemVazado(projeto, arquivo, asset.blob, opcoes);
  signal.throwIfAborted();
  const novo = reescreverReferenciasVazado(snapshot, new Map([[snapshot.fundo.imagem, `imagens/${arquivo}`]]));
  novo.fundo.tipo = 'imagem';
  return { dados: novo, arquivo };
}
