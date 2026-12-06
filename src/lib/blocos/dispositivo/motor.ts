/** Carregado somente por import() quando há uma cena visível. O único WebGL é o do TikZ. */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  obterRenderizadorTikz,
  reiniciarRenderizadorTikz,
  estadoRenderizadorTikz,
} from '../../tikz/proprio/renderizador';
import { construirAparelhos, aplicarTextura } from './aparelhos';
import { enquadramentoReferencia, janelaViewOffset, zoomDoTamanho } from './geometria';
import { criarTexturaTela } from './textura-tela';
import { urlImagemDispositivo } from './arquivos';
import { urlImagemLocal } from '../../projetos/imagemLocal';
import { modoArmazenamento } from '../../projetos/modoArmazenamento.svelte';
import type { DadosDispositivo } from './modelo';

let cenasAtivas = 0,
  quadros = 0;
let ultimaCamera = { distancia: 0, zoom: 1, aspecto: 1 };
export function estadoDispositivo() {
  return { cenasAtivas, quadros, ultimaCamera: { ...ultimaCamera } };
}
export function tentarNovamente() {
  if (estadoRenderizadorTikz().perdido) reiniciarRenderizadorTikz();
}
export async function criarMotor(
  canvas: HTMLCanvasElement,
  dados: DadosDispositivo,
  projeto: string,
  signal: AbortSignal,
  oncontextlost?: (erro: Error) => void,
) {
  signal.throwIfAborted();
  const renderer = obterRenderizadorTikz();
  const cena = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.01, 100);
  const aparelho = construirAparelhos(dados);
  cenasAtivas++;
  const pivot = aparelho.grupo;
  cena.add(pivot, new THREE.AmbientLight(0xffffff, 1.5));
  const luz = new THREE.DirectionalLight(0xffffff, 3);
  luz.position.set(-3, 4, 5);
  cena.add(luz);
  const ambiente = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  let ambienteMapa: THREE.WebGLRenderTarget;
  try {
    ambienteMapa = pmrem.fromScene(ambiente, 0.04);
  } catch (e) {
    aparelho.descartar();
    cenasAtivas--;
    throw e;
  } finally {
    ambiente.dispose();
    pmrem.dispose();
  }
  cena.environment = ambienteMapa.texture;
  const texturas = new Map<string, THREE.Texture>();
  let morto = false,
    sequencia = 0;
  let abortarTelas: AbortController | null = null;
  const aoPerder = () => oncontextlost?.(new Error('O contexto gráfico foi perdido. Tente novamente.'));
  renderer.domElement.addEventListener('webglcontextlost', aoPerder);
  const avisos: string[] = [];
  const dimensoes = new THREE.Vector3();
  let poseMedida = '',
    aberturaAtual = dados.pose.abertura;
  function medirPose(atual: DadosDispositivo) {
    const chave = `${atual.pose.rotacao}:${atual.pose.inclinacao}`;
    if (poseMedida === chave) return;
    poseMedida = chave;
    pivot.rotation.set(
      THREE.MathUtils.degToRad(atual.pose.inclinacao),
      THREE.MathUtils.degToRad(atual.pose.rotacao),
      0,
    );
    pivot.position.y = 0;
    pivot.updateMatrixWorld(true);
    const limites = new THREE.Box3();
    pivot.traverse((o) => {
      if (o instanceof THREE.Mesh && !o.userData.sombra) limites.expandByObject(o);
    });
    limites.getSize(dimensoes);
  }
  function descartar() {
    if (morto) return;
    morto = true;
    sequencia++;
    cenasAtivas--;
    abortarTelas?.abort();
    renderer.domElement.removeEventListener('webglcontextlost', aoPerder);
    texturas.forEach((t) => t.dispose());
    texturas.clear();
    aparelho.descartar();
    ambienteMapa.dispose();
    cena.clear();
  }
  signal.addEventListener('abort', descartar, { once: true });
  async function trocarTelas(novos: DadosDispositivo) {
    const token = ++sequencia;
    abortarTelas?.abort();
    abortarTelas = new AbortController();
    const operacao = AbortSignal.any([signal, abortarTelas.signal]);
    const avisosLocais: string[] = [];
    const feitas: THREE.Texture[] = [];
    const urlsLocais: string[] = [];
    try {
      for (const tela of aparelho.telas) {
        const conf = novos.telas[tela.lado]!;
        // Sem servidor de projetos (site publicado) a imagem vem da pasta/banco como `blob:`.
        const local =
          conf.imagem && modoArmazenamento.ehNavegador && conf.imagem.startsWith('imagens/')
            ? await urlImagemLocal(projeto, conf.imagem.slice('imagens/'.length)).catch(() => null)
            : null;
        if (local) urlsLocais.push(local);
        const opcoes = {
          imagem: local ?? (conf.imagem ? urlImagemDispositivo(conf.imagem, projeto) : ''),
          largura: tela.largura,
          altura: tela.altura,
          girar: tela.girar,
          ajuste: conf.ajuste,
          anisotropia: renderer.capabilities.getMaxAnisotropy(),
          signal: operacao,
        };
        try {
          feitas.push(await criarTexturaTela(opcoes));
        } catch {
          operacao.throwIfAborted();
          avisosLocais.push(`Imagem da tela ${tela.lado} indisponível. Escolha outra imagem ou tente novamente.`);
          feitas.push(await criarTexturaTela({ ...opcoes, imagem: '' }));
        }
      }
      if (morto || token !== sequencia) {
        feitas.forEach((t) => t.dispose());
        return;
      }
      avisos.splice(0, avisos.length, ...avisosLocais);
      aparelho.telas.forEach((tela, i) => {
        texturas.get(tela.lado)?.dispose();
        texturas.set(tela.lado, feitas[i]!);
        aplicarTextura(tela, feitas[i]!);
      });
    } catch (erro) {
      feitas.forEach((t) => t.dispose());
      throw erro;
    } finally {
      urlsLocais.forEach((url) => URL.revokeObjectURL(url));
    }
  }
  function desenhar(
    atual: DadosDispositivo,
    largura: number,
    altura: number,
    rotacao = atual.pose.rotacao,
    inclinacao = atual.pose.inclinacao,
    flutuacao = 0,
  ) {
    if (morto || !largura || !altura) return;
    obterRenderizadorTikz(); // Detecta contexto perdido antes de copiar um quadro vazio.
    const w = Math.max(1, Math.round(largura)),
      h = Math.max(1, Math.round(altura));
    if (aberturaAtual !== atual.pose.abertura) {
      aparelho.atualizarAbertura(atual.pose.abertura);
      aberturaAtual = atual.pose.abertura;
      poseMedida = '';
    }
    medirPose(atual);
    pivot.rotation.set(THREE.MathUtils.degToRad(inclinacao), THREE.MathUtils.degToRad(rotacao), 0);
    pivot.position.y = flutuacao;
    camera.aspect = w / h;
    const distancia = enquadramentoReferencia(
      { largura: dimensoes.x, altura: dimensoes.y, profundidade: dimensoes.z },
      camera.aspect,
    );
    const zoom = zoomDoTamanho(atual.tamanho);
    ultimaCamera = { distancia, zoom, aspecto: camera.aspect };
    camera.position.set(0, 0, distancia);
    camera.lookAt(0, 0, 0);
    camera.near = distancia / 30;
    camera.far = distancia * 10;
    camera.zoom = zoom;
    const janela = janelaViewOffset(atual.deslocamento, w, h);
    camera.setViewOffset(janela.fullWidth, janela.fullHeight, janela.x, janela.y, janela.width, janela.height);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    pivot.updateMatrixWorld(true);
    pivot.traverse((o) => {
      if (!o.userData.sombra) return;
      // A base projetada decide o corte: nada de um limite arbitrário de zoom.
      const caixa = pivot.userData.caixa as { largura: number; altura: number; profundidade: number };
      const base = [-1, 1].flatMap((x) =>
        [-1, 1].map((z) =>
          new THREE.Vector3((x * caixa.largura) / 2, -caixa.altura / 2, (z * caixa.profundidade) / 2)
            .applyMatrix4(pivot.matrixWorld)
            .project(camera),
        ),
      );
      o.visible = atual.sombra && base.every((p) => p.y >= -1);
    });
    const tamanho = renderer.getSize(new THREE.Vector2()),
      ratio = renderer.getPixelRatio();
    const cor = renderer.getClearColor(new THREE.Color()).clone(),
      alpha = renderer.getClearAlpha();
    const tone = renderer.toneMapping,
      exposure = renderer.toneMappingExposure,
      space = renderer.outputColorSpace;
    try {
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      renderer.setClearColor(0, 0);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.render(cena, camera);
      quadros++;
      if (canvas.width !== renderer.domElement.width || canvas.height !== renderer.domElement.height) {
        canvas.width = renderer.domElement.width;
        canvas.height = renderer.domElement.height;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Não foi possível preparar o poster.');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(renderer.domElement, 0, 0);
    } finally {
      renderer.toneMapping = tone;
      renderer.toneMappingExposure = exposure;
      renderer.outputColorSpace = space;
      renderer.setClearColor(cor, alpha);
      renderer.setPixelRatio(ratio);
      renderer.setSize(tamanho.x, tamanho.y, false);
    }
  }
  try {
    await trocarTelas(dados);
    signal.throwIfAborted();
  } catch (erro) {
    descartar();
    throw erro;
  }
  return { desenhar, trocarTelas, descartar, avisos };
}
