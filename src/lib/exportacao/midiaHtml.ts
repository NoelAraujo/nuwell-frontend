import { Zip, ZipPassThrough } from 'fflate';
import { disciplinasDe, type DadosCena3d } from '../blocos/cena3d/modelo';
import type { IdDisciplina } from '../cenas3d/tipos';
import { abrirAssetObjeto3d } from '../blocos/objeto3d/arquivos';
import { enderecoVideo, lerVideoDoNavegador } from '../blocos/video/arquivos';
import { urlDaImagem } from '../deck/projetos';
import type { Slide } from '../types';
import { carregarLeiturasTikz } from '../blocos/cena3d/carga';
import { arquivosDeImagem } from '../blocos/cena3d/imagens';
import { montarBlocoCena3d } from './cena3dHtml';
import { escaparHtml } from './gerarHtmlApresentacao';

const TAMANHO_PARTE = 3 * 1024 * 1024;

interface ArquivoMidia {
  id: string;
  caminho: string;
  blob: Blob;
  externoAoHtml: boolean;
}

async function buscar(url: string): Promise<Blob> {
  const resposta = await fetch(url);
  if (!resposta.ok) throw new Error(String(resposta.status));
  return resposta.blob();
}

function midiaIndisponivel(nome: string): Error {
  return new Error(document.documentElement.lang === 'pt-BR'
    ? `Não foi possível incluir “${nome}” no HTML offline.`
    : `Could not include “${nome}” in the offline HTML.`);
}

function base64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(String(leitor.result).split(',', 2)[1]!);
    leitor.onerror = () => reject(leitor.error);
    leitor.readAsDataURL(blob);
  });
}

/** Imagem estática para quem abre sem WebGL: a etapa já desenhada na preparação ou o pôster da cena pronta. */
async function posterDaCena(dados: DadosCena3d, secao: HTMLElement, projeto: string): Promise<string | undefined> {
  const { cena, montagem } = dados;
  const desenhada = secao.querySelector<HTMLImageElement>('.cena3d img[src^="data:image/"]')?.src;
  if (desenhada) return desenhada;
  if (montagem) {
    // O componente pode ainda não ter montado na captura fora de tela. O pôster
    // do catálogo não representa uma montagem modificada pelo usuário.
    const { obterInstantaneo } = await import('../blocos/cena3d/instantaneo');
    const altura = secao.clientWidth && secao.clientHeight ? secao.clientHeight / secao.clientWidth : 9 / 16;
    try {
      return await obterInstantaneo(dados, dados.etapa, { largura: 1600, altura, cartao: 0 }, projeto);
    } catch {
      // A cena interativa continua disponível quando o navegador não oferece WebGL.
      return undefined;
    }
  }
  try {
    const poster = await buscar(`${import.meta.env.BASE_URL}cenas3d/${cena}.webp`);
    return poster.type.startsWith('image/') ? `data:${poster.type};base64,${await base64(poster)}` : undefined;
  } catch {
    return undefined;
  }
}

/** Imagens de `imagens/` que as camadas da cena usam, como data URL. Uma que falte fica de fora: a camada usa a cor. */
async function imagensDaCena(dados: DadosCena3d, projeto: string): Promise<[string, string][]> {
  const lidas = await Promise.all(
    arquivosDeImagem(dados.montagem).map(async (arquivo): Promise<[string, string] | null> => {
      try {
        const blob = await buscar(urlDaImagem(projeto, arquivo));
        return blob.type.startsWith('image/') ? [arquivo, `data:${blob.type};base64,${await base64(blob)}`] : null;
      } catch {
        return null;
      }
    }),
  );
  return lidas.filter((par) => par !== null);
}

export class MidiaHtml {
  #arquivos = new Map<string, ArquivoMidia>();
  #disciplinas3d = new Set<IdDisciplina>();

  get temArquivos() { return this.#arquivos.size > 0; }

  get temModelos() {
    return [...this.#arquivos.values()].some(({ caminho }) => caminho.endsWith('.glb'));
  }

  /** Disciplinas das cenas 3D do deck: só elas entram no HTML. */
  get disciplinasDeCenas() { return [...this.#disciplinas3d]; }
  #palco = false;
  get temPalco() { return this.#palco; }

  async preparar(slide: Slide, clone: HTMLElement, projeto: string, formato: 'html' | 'zip') {
    const blocos = new Map(slide.blocks.map((bloco) => [bloco.id, bloco]));
    for (const secao of clone.querySelectorAll<HTMLElement>('[data-block]')) {
      const bloco = blocos.get(secao.dataset.block ?? '');
      for (const video of secao.querySelectorAll<HTMLVideoElement>('video')) {
        const ref = bloco?.type === 'video' ? bloco.data.url : video.getAttribute('src');
        if (!ref) continue;
        const url = enderecoVideo(ref, projeto);
        let asset = this.#arquivos.get(url);
        if (!asset) {
          try {
            const blob = await lerVideoDoNavegador(url) ?? await buscar(url);
            const tipo = blob.type.startsWith('video/') ? blob.type
              : /\.mp4(?:[?#]|$)/i.test(url) ? 'video/mp4'
              : /\.webm(?:[?#]|$)/i.test(url) ? 'video/webm'
              : /\.og[gv](?:[?#]|$)/i.test(url) ? 'video/ogg'
              : /\.mov(?:[?#]|$)/i.test(url) ? 'video/quicktime'
              : /\.m4v(?:[?#]|$)/i.test(url) ? 'video/mp4' : '';
            if (!blob.size || !tipo || blob.type === 'text/html') throw new Error('Vídeo inválido.');
            const id = `m${this.#arquivos.size + 1}`;
            const ext = tipo.includes('webm') ? 'webm' : tipo.includes('ogg') ? 'ogv' : tipo.includes('quicktime') ? 'mov' : 'mp4';
            asset = { id, caminho: `assets/${id}.${ext}`, blob: blob.slice(0, blob.size, tipo), externoAoHtml: formato === 'zip' };
            this.#arquivos.set(url, asset);
          } catch {
            throw midiaIndisponivel(bloco?.type === 'video' ? bloco.data.legenda || ref : ref);
          }
        }
        video.controls = true;
        video.preload = 'none';
        video.removeAttribute('src');
        if (asset.externoAoHtml) video.src = asset.caminho;
        else video.dataset.nwVideo = asset.id;
        if (video.poster) {
          const poster = await buscar(video.poster).catch(() => null);
          if (poster) video.poster = `data:${poster.type};base64,${await base64(poster)}`;
          else video.removeAttribute('poster');
        }
        if (bloco?.type === 'video') video.toggleAttribute('muted', Boolean(bloco.data.mudo));
        secao.querySelectorAll('.d-video-play-overlay, .d-video-error').forEach((el) => el.remove());
      }
      if (bloco?.type === 'cena3d') {
        const [poster, tikz, imagens] = await Promise.all([
          posterDaCena(bloco.data, secao, projeto),
          carregarLeiturasTikz(bloco.data).catch(() => []),
          imagensDaCena(bloco.data, projeto),
        ]);
        secao.replaceChildren(montarBlocoCena3d(bloco.data, poster, tikz, imagens));
        for (const id of disciplinasDe(bloco.data)) this.#disciplinas3d.add(id);
        this.#palco ||= !!bloco.data.estudio;
        continue;
      }
      if (bloco?.type !== 'objeto3d' || !bloco.data.modelo.arquivo) continue;
      const host = secao.querySelector<HTMLElement>('.objeto3d');
      if (!host) continue;
      const ref = bloco.data.modelo.arquivo;
      let asset = this.#arquivos.get(ref);
      if (!asset) {
        try {
          const aberto = await abrirAssetObjeto3d(ref, projeto);
          let blob: Blob;
          try { blob = await buscar(aberto.url); } finally { aberto.liberar(); }
          const id = `m${this.#arquivos.size + 1}`;
          asset = { id, caminho: `assets/${id}.glb`, blob: blob.slice(0, blob.size, 'model/gltf-binary'), externoAoHtml: false };
          this.#arquivos.set(ref, asset);
        } catch {
          throw midiaIndisponivel(bloco.data.modelo.nome || ref);
        }
      }
      host.dataset.nwModelo = asset.id;
      host.dataset.nwModeloDados = JSON.stringify(bloco.data);
      host.querySelectorAll('.object3d-status, .object3d-acoes, .object3d-rotulo, .object3d-linhas').forEach((el) => el.remove());
    }
  }

  async documento(html: string): Promise<Blob> {
    const fim = html.lastIndexOf('</body>');
    const partes: BlobPart[] = [html.slice(0, fim)];
    for (const { id, blob, externoAoHtml } of this.#arquivos.values()) {
      if (externoAoHtml) continue;
      for (let inicio = 0; inicio < blob.size; inicio += TAMANHO_PARTE) {
        const data = await base64(blob.slice(inicio, inicio + TAMANHO_PARTE));
        partes.push(new Blob([
          `<script type="application/octet-stream" data-nw-midia="${id}" data-nw-tipo="${escaparHtml(blob.type)}">`,
          data, '</script>\n',
        ]));
      }
    }
    partes.push(html.slice(fim));
    return new Blob(partes, { type: 'text/html;charset=utf-8' });
  }

  async pacote(html: string, imagens: Record<string, Uint8Array>): Promise<{ blob: Blob; totalAssets: number }> {
    const saida: Blob[] = [];
    let erro: Error | null = null;
    const zip = new Zip((falha, bytes) => {
      if (falha) erro = falha;
      else saida.push(new Blob([bytes.slice().buffer]));
    });
    for (const [caminho, bytes] of Object.entries(imagens)) {
      const arquivo = new ZipPassThrough(caminho);
      zip.add(arquivo);
      arquivo.push(bytes, true);
    }
    const externos = [...this.#arquivos.values()].filter((asset) => asset.externoAoHtml);
    const documento = await this.documento(html);
    for (const { caminho, blob } of [{ caminho: 'index.html', blob: documento }, ...externos]) {
      const arquivo = new ZipPassThrough(caminho);
      zip.add(arquivo);
      for await (const parte of blob.stream() as ReadableStream<Uint8Array> & AsyncIterable<Uint8Array>) arquivo.push(parte);
      arquivo.push(new Uint8Array(), true);
    }
    zip.end();
    if (erro) throw erro;
    return {
      blob: new Blob(saida, { type: 'application/zip' }),
      totalAssets: Object.keys(imagens).length + this.#arquivos.size,
    };
  }
}
