import { arquivoValido, nomeValido, urlDaImagem } from '../../deck/projetos.ts';
import { salvarImagemProjeto } from '../../projetos/api.ts';
import { validarDadosDispositivo, type DadosDispositivo } from './modelo.ts';
import { assetDispositivoPreparado, type AssetDispositivoPreparado } from './assets.ts';

export type AlvoAssetDispositivo = 'telas.principal' | 'telas.secundaria' | 'poster';

/** Lista referências de arquivo do projeto presentes nas duas telas e no poster. */
export function imagensDoDispositivo(dados: Pick<DadosDispositivo, 'telas' | 'poster'>): string[] {
  return [
    ...new Set(
      [dados.telas.principal.imagem, dados.telas.secundaria?.imagem ?? '', dados.poster?.imagem ?? ''].filter(Boolean),
    ),
  ];
}

/** Reescreve referências por mapa sem alterar o modelo original. Mapeamentos não informados ficam intactos. */
export function reescreverReferenciasDispositivo(
  dados: DadosDispositivo,
  referencias: ReadonlyMap<string, string>,
): DadosDispositivo {
  const novo = JSON.parse(JSON.stringify(dados)) as DadosDispositivo;
  const trocar = (referencia: string) => referencias.get(referencia) ?? referencia;
  if (novo.telas.principal.imagem) novo.telas.principal.imagem = trocar(novo.telas.principal.imagem);
  if (novo.telas.secundaria?.imagem) novo.telas.secundaria.imagem = trocar(novo.telas.secundaria.imagem);
  if (novo.poster?.imagem) novo.poster.imagem = trocar(novo.poster.imagem);
  const erro = validarDadosDispositivo(novo);
  if (erro) throw new Error(`Referência reescrita inválida: ${erro}`);
  return novo;
}

/** Resolve somente referências válidas do projeto. Rotas antigas mantêm o projeto de origem da URL. */
export function urlImagemDispositivo(referencia: string, projeto: string): string {
  if (!referencia) return '';
  if (referencia.startsWith('/api/projetos/')) {
    const rota = /^\/api\/projetos\/([^/]+)\/imagens\/([^/]+)$/.exec(referencia);
    if (!rota || !nomeValido(rota[1]!) || !arquivoValido(rota[2]!)) throw new Error('Referência de imagem inválida.');
    return referencia;
  }
  if (
    !nomeValido(projeto) ||
    !referencia.startsWith('imagens/') ||
    !arquivoValido(referencia.slice('imagens/'.length))
  ) {
    throw new Error('Referência de imagem inválida.');
  }
  return urlDaImagem(projeto, referencia.slice('imagens/'.length));
}

export interface OpcoesPersistenciaDispositivo {
  signal?: AbortSignal;
  espelhar?: (projeto: string, arquivo: string, blob: Blob) => Promise<void>;
}

/** Upload atômico no modelo: só devolve referência nova depois que API e espelho concluírem. */
export async function persistirAssetDispositivo(
  projeto: string,
  dados: DadosDispositivo,
  alvo: AlvoAssetDispositivo,
  asset: AssetDispositivoPreparado,
  opcoes: OpcoesPersistenciaDispositivo = {},
  proporcaoPoster?: number,
): Promise<{ dados: DadosDispositivo; arquivo: string }> {
  if (!nomeValido(projeto)) throw new Error('Projeto inválido.');
  if (!assetDispositivoPreparado(asset)) throw new Error('Prepare e valide a imagem antes de salvar.');
  if (!['telas.principal', 'telas.secundaria', 'poster'].includes(alvo)) throw new Error('Destino de imagem inválido.');
  if (alvo === 'telas.secundaria' && dados.aparelho !== 'conjunto')
    throw new Error('A tela secundária só existe no conjunto notebook + celular.');
  if (
    alvo === 'poster' &&
    (typeof proporcaoPoster !== 'number' || !Number.isFinite(proporcaoPoster) || proporcaoPoster <= 0)
  ) {
    throw new Error('Informe a proporção original do poster.');
  }
  const erro = validarDadosDispositivo(dados);
  if (erro) throw new Error(erro);

  const id =
    crypto.randomUUID?.() ??
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
  const arquivo = `dispositivo-${alvo === 'poster' ? 'poster' : 'tela'}-${id}.${asset.extensao}`;
  if (!arquivoValido(arquivo)) throw new Error('Não foi possível criar o nome do arquivo de imagem.');
  opcoes.signal?.throwIfAborted();
  const timeout = AbortSignal.timeout(15000);
  const signal = opcoes.signal ? AbortSignal.any([opcoes.signal, timeout]) : timeout;
  await salvarImagemProjeto(projeto, arquivo, asset.blob, signal);
  signal.throwIfAborted();
  const espelhar =
    opcoes.espelhar ??
    (async (nome: string, nomeArquivo: string, blob: Blob) => {
      const { pastaLocal } = await import('../../projetos/pastaLocal.svelte.ts');
      await pastaLocal.espelharImagem(nome, nomeArquivo, blob);
    });
  await espelhar(projeto, arquivo, asset.blob);
  signal.throwIfAborted();

  const novo = JSON.parse(JSON.stringify(dados)) as DadosDispositivo;
  const referencia = `imagens/${arquivo}`;
  if (alvo === 'poster') novo.poster = { imagem: referencia, proporcao: proporcaoPoster! };
  else {
    const lado = alvo === 'telas.principal' ? 'principal' : 'secundaria';
    const tela = novo.telas[lado];
    if (!tela) throw new Error('A tela secundária não existe neste aparelho.');
    tela.imagem = referencia;
  }
  const erroFinal = validarDadosDispositivo(novo);
  if (erroFinal) throw new Error(erroFinal);
  return { dados: novo, arquivo };
}
