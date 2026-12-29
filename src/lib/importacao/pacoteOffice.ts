import { unzipSync } from 'fflate';
import type { Slide } from '../types.ts';
import type { DiagnosticoImportacao } from './pacote.ts';
import { extensaoDoCaminho, extrairPrimeiroTitulo, montarResultadoImportacao, tituloDoArquivo } from './comum.ts';
import { imagemOffice } from './previaOffice.ts';

type Arquivos = Record<string, Uint8Array>;
interface ContextoOffice {
  filename: string;
  contadorImagens: number;
  assetsExtraidos: Arquivos;
  diagnosticos: DiagnosticoImportacao[];
}

export function abrirPacoteOffice(bytes: Uint8Array, arquivos?: Arquivos) {
  // O navegador já aplicou o limite do zipSeguro. Só o serviço local descompacta aqui.
  if (arquivos) return arquivos;
  try {
    return unzipSync(bytes);
  } catch {
    return null;
  }
}

export function registrarImagemOffice(
  ctx: ContextoOffice,
  formato: 'odp' | 'pptx',
  caminho: string,
  indiceSlide: number,
  arquivos: Arquivos,
) {
  const bytes = arquivos[caminho];
  if (!bytes?.byteLength) return null;
  const imagem = imagemOffice(caminho, bytes);
  if (!imagem) {
    const ext = extensaoDoCaminho(caminho);
    ctx.diagnosticos.push({
      nivel: 'aviso',
      mensagem: `Imagem em formato "${ext || 'desconhecido'}" ignorada no slide ${indiceSlide}.`,
      arquivo: ctx.filename,
    });
    return null;
  }

  ctx.contadorImagens += 1;
  const nomeAsset = `${formato}-img-${ctx.contadorImagens}.${imagem.ext}`;
  ctx.assetsExtraidos[nomeAsset] = imagem.bytes;
  return nomeAsset;
}

export function concluirOffice(ctx: ContextoOffice, slides: Slide[]) {
  const titulo = extrairPrimeiroTitulo(slides) || tituloDoArquivo(ctx.filename);
  return montarResultadoImportacao({ titulo, slides, diagnosticos: ctx.diagnosticos, assetsExtraidos: ctx.assetsExtraidos });
}
