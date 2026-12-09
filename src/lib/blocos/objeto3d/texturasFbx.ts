// Transforma as imagens enviadas junto do FBX em texturas do material padrão (three/DOM).
import * as THREE from 'three';
import { TGALoader } from 'three/addons/loaders/TGALoader.js';
import { nomeBase, type ArquivoSelecionado, type TexturaClassificada } from './arquivosFbx.ts';

/** Lado máximo gravado no GLB: texturas 4K de jogo pesam dezenas de MB num slide. */
export const LADO_MAXIMO = 2048;

interface Pixels {
  largura: number;
  altura: number;
  dados: Uint8Array;
}

const reducao = (largura: number, altura: number) => Math.min(1, LADO_MAXIMO / Math.max(largura, altura));

/**
 * Lê RGBA sem pré-multiplicar pelo alfa. Um canvas 2D não serve: o MetallicSmoothness da Unity
 * guarda a suavidade no alfa, e o canvas alteraria o metal (R) onde ela é baixa.
 */
async function lerPixels(arquivo: ArquivoSelecionado): Promise<Pixels> {
  if (/\.tga$/i.test(arquivo.nome)) {
    const tga = new TGALoader().parse(arquivo.bytes.slice().buffer) as unknown as {
      width: number;
      height: number;
      data: Uint8Array;
      flipY?: boolean;
    };
    return { largura: tga.width, altura: tga.height, dados: tga.data };
  }
  const bitmap = await createImageBitmap(new Blob([arquivo.bytes.slice()]), {
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
  });
  const f = reducao(bitmap.width, bitmap.height);
  const largura = Math.max(1, Math.round(bitmap.width * f));
  const altura = Math.max(1, Math.round(bitmap.height * f));
  const gl = new OffscreenCanvas(1, 1).getContext('webgl2');
  if (!gl) throw new Error('WebGL necessário para ler as texturas.');
  const textura = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, textura);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
  gl.generateMipmap(gl.TEXTURE_2D);
  const origem = gl.createFramebuffer();
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, origem);
  gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, textura, 0);
  const destino = gl.createFramebuffer();
  const saida = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, saida);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, largura, altura);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, destino);
  gl.framebufferRenderbuffer(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, saida);
  gl.blitFramebuffer(0, 0, bitmap.width, bitmap.height, 0, 0, largura, altura, gl.COLOR_BUFFER_BIT, gl.LINEAR);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, destino);
  const dados = new Uint8Array(largura * altura * 4);
  gl.readPixels(0, 0, largura, altura, gl.RGBA, gl.UNSIGNED_BYTE, dados);
  bitmap.close();
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return { largura, altura, dados };
}

function paraTextura({ largura, altura, dados }: Pixels, opaca: boolean): THREE.CanvasTexture {
  const origem = new OffscreenCanvas(largura, altura);
  const copia = new Uint8ClampedArray(dados);
  if (opaca) for (let i = 3; i < copia.length; i += 4) copia[i] = 255;
  origem.getContext('2d')!.putImageData(new ImageData(copia, largura, altura), 0, 0);
  const f = reducao(largura, altura);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(largura * f));
  canvas.height = Math.max(1, Math.round(altura * f));
  canvas.getContext('2d')!.drawImage(origem, 0, 0, canvas.width, canvas.height);
  const textura = new THREE.CanvasTexture(canvas);
  textura.wrapS = textura.wrapT = THREE.RepeatWrapping;
  return textura;
}

/** Junta metal (canal B) e rugosidade (canal G), que é como o glTF os guarda. */
async function empacotarMetalRugosidade(texturas: readonly TexturaClassificada[]): Promise<THREE.Texture | null> {
  const ler = async (papel: TexturaClassificada['papel']) => {
    const achada = texturas.find((t) => t.papel === papel);
    return achada ? lerPixels(achada.arquivo) : null;
  };
  const juntos = await ler('metalSuavidade');
  const metal = juntos ?? (await ler('metal'));
  const rugosidade = juntos ? null : await ler('rugosidade');
  const suavidade = juntos || rugosidade ? null : await ler('suavidade');
  const base = metal ?? rugosidade ?? suavidade;
  if (!base) return null;
  const { largura, altura } = base;
  // Mapas de tamanhos diferentes são amostrados pela posição relativa.
  const em = (p: Pixels, x: number, y: number, canal: number) =>
    p.dados[(Math.floor((y * p.altura) / altura) * p.largura + Math.floor((x * p.largura) / largura)) * 4 + canal]!;
  const dados = new Uint8Array(largura * altura * 4);
  for (let y = 0; y < altura; y += 1) {
    for (let x = 0; x < largura; x += 1) {
      const i = (y * largura + x) * 4;
      dados[i] = 255;
      dados[i + 1] = juntos
        ? 255 - em(juntos, x, y, 3)
        : rugosidade
          ? em(rugosidade, x, y, 0)
          : suavidade
            ? 255 - em(suavidade, x, y, 0)
            : 204;
      dados[i + 2] = metal ? em(metal, x, y, 0) : 0;
      dados[i + 3] = 255;
    }
  }
  return paraTextura({ largura, altura, dados }, true);
}

/** Aplica no material as texturas que ele ainda não tem. */
export async function aplicarConjunto(
  material: THREE.MeshStandardMaterial,
  texturas: readonly TexturaClassificada[],
  cache: Map<string, Promise<THREE.Texture | null>>,
): Promise<void> {
  const obter = (chave: string, criar: () => Promise<THREE.Texture | null>) => {
    let pronta = cache.get(chave);
    if (!pronta) cache.set(chave, (pronta = criar()));
    return pronta;
  };
  const simples = async (papel: TexturaClassificada['papel'], cor: boolean) => {
    const achada = texturas.find((t) => t.papel === papel);
    if (!achada) return null;
    return obter(`${papel}:${achada.arquivo.nome}`, async () => {
      const textura = paraTextura(await lerPixels(achada.arquivo), !(cor && material.transparent));
      if (cor) textura.colorSpace = THREE.SRGBColorSpace;
      // JPEG para a cor opaca: o mesmo mapa em PNG pesa várias vezes mais.
      if (cor && !material.transparent) textura.userData.mimeType = 'image/jpeg';
      return textura;
    });
  };

  if (!material.map) {
    material.map = await simples('base', true);
    // A cor do material multiplica o mapa; branco mostra a textura como ela é.
    if (material.map) material.color.setRGB(1, 1, 1);
  }
  material.normalMap ??= await simples('normal', false);
  material.aoMap ??= await simples('oclusao', false);
  if (!material.emissiveMap) {
    material.emissiveMap = await simples('emissao', true);
    if (material.emissiveMap) material.emissive.setRGB(1, 1, 1);
  }
  const nomes = texturas
    .filter((t) => ['metalSuavidade', 'metal', 'rugosidade', 'suavidade'].includes(t.papel))
    .map((t) => nomeBase(t.arquivo.nome));
  if (!nomes.length) return;
  const empacotada = await obter(`orm:${nomes.join('|')}`, () => empacotarMetalRugosidade(texturas));
  if (!empacotada) return;
  material.metalnessMap = material.roughnessMap = empacotada;
  material.metalness = material.roughness = 1;
}
