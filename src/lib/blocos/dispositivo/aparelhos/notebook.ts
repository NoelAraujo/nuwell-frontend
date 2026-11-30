import * as THREE from 'three';
import { CORES_CORPO, DIMENSOES_NOTEBOOK as N, rotacaoTampa } from '../geometria.ts';
import { placa, planoArredondado } from './formas.ts';
import type { Recursos } from './recursos.ts';
import { criarTela } from './tela.ts';
import type { ContextoAparelho, TelaAparelho } from './tipos.ts';

const LARGURA_TECLADO = 2048;
const ALTURA_TECLADO = 1340;

/** Teclado genérico (sem marca) desenhado em canvas; a textura é do builder e é descartada com ele. */
function texturaTeclado(corHex: number, recursos: Recursos): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = LARGURA_TECLADO;
  cv.height = ALTURA_TECLADO;
  const c = cv.getContext('2d');
  if (c) {
    c.fillStyle = `#${corHex.toString(16).padStart(6, '0')}`;
    c.fillRect(0, 0, LARGURA_TECLADO, ALTURA_TECLADO);
    const linhas = [14, 14, 14, 13, 12, 7];
    const x0 = 90;
    const larguraTotal = 1868;
    let y = 110;
    linhas.forEach((n, li) => {
      const altTecla = li === 0 ? 70 : 118;
      const gap = 12;
      const larguraTecla = (larguraTotal - gap * (n - 1)) / n;
      for (let i = 0; i < n; i++) {
        let w = larguraTecla;
        let x = x0 + i * (larguraTecla + gap);
        if (li === 5) {
          // fileira da barra de espaço
          w = i === 3 ? 700 : 128;
          x = x0 + (i < 3 ? i * 140 : 3 * 140 + (i - 3) * 140 + (i > 3 ? 560 : 0));
          if (i > 3) x = 1300 + (i - 4) * 140;
        }
        c.fillStyle = '#16181c';
        c.beginPath();
        c.roundRect(x, y, w, altTecla, 14);
        c.fill();
        c.fillStyle = 'rgba(255,255,255,.08)';
        c.beginPath();
        c.roundRect(x + 4, y + 3, w - 8, 6, 3);
        c.fill();
      }
      y += altTecla + gap;
    });
    c.fillStyle = 'rgba(0,0,0,.18)';
    c.beginPath();
    c.roundRect(704, y + 30, 640, 330, 26);
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,.18)';
    c.lineWidth = 3;
    c.stroke();
  }
  const t = recursos.adotar(new THREE.CanvasTexture(cv));
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16; // o three limita ao máximo da GPU
  return t;
}

/** Notebook com base, teclado, dobradiça e tampa articulada (a tela fica na tampa). */
export function construirNotebook(ctx: ContextoAparelho, abertura: number): { grupo: THREE.Group; tela: TelaAparelho } {
  const { mats, recursos } = ctx;
  const { W, Dp, base: bh, tampaAltura: lidH } = N;
  const malha = (geo: THREE.BufferGeometry, mat: THREE.Material) => new THREE.Mesh(recursos.adotar(geo), mat);
  const g = new THREE.Group();

  const corpo = malha(placa(W, Dp, bh, 0.05, 0.014), mats.corpo);
  corpo.rotation.x = -Math.PI / 2;
  corpo.position.y = bh / 2;
  g.add(corpo);

  const deck = malha(
    new THREE.PlaneGeometry(W - 0.06, Dp - 0.06),
    recursos.adotar(
      new THREE.MeshStandardMaterial({
        map: texturaTeclado(CORES_CORPO[ctx.cor].cor, recursos),
        roughness: 0.45,
        metalness: 0.5,
        envMapIntensity: 0.7,
      }),
    ),
  );
  deck.rotation.x = -Math.PI / 2;
  deck.position.y = bh + 0.0006;
  g.add(deck);

  // A tampa gira em torno da dobradiça, não do centro.
  const tampa = new THREE.Group();
  tampa.name = 'tampa';
  tampa.position.set(0, bh, -Dp / 2 + N.dobradicaRecuo);
  tampa.rotation.x = rotacaoTampa(abertura);
  g.add(tampa);

  const casca = malha(placa(W, lidH, N.tampaEspessura, 0.045, 0.012), mats.corpo);
  casca.position.y = lidH / 2;
  tampa.add(casca);

  const z = N.tampaEspessura / 2;
  const sw = W - 0.13;
  const sh = lidH - 0.14;
  const moldura = malha(planoArredondado(W - 0.04, lidH - 0.04, 0.03), mats.vidro);
  moldura.position.set(0, lidH / 2, z + 0.0008);
  tampa.add(moldura);

  const tela = criarTela('principal', sw, sh, 0.018, z + 0.0016, false, ctx.texturas.principal, recursos);
  tela.malha.position.y = lidH / 2 - 0.005;
  tampa.add(tela.malha);

  const reflexo = malha(planoArredondado(sw, sh, 0.018), mats.reflexo);
  reflexo.position.set(0, lidH / 2 - 0.005, z + 0.0024);
  reflexo.visible = ctx.reflexo > 0;
  tampa.add(reflexo);

  const camera = malha(new THREE.CircleGeometry(0.009, 16), mats.escuro);
  camera.position.set(0, lidH - 0.033, z + 0.0034);
  tampa.add(camera);

  const dobradica = malha(new THREE.CylinderGeometry(0.022, 0.022, W * 0.86, 18), mats.escuro);
  dobradica.rotation.z = Math.PI / 2;
  dobradica.position.set(0, bh + 0.01, -Dp / 2 + 0.03);
  g.add(dobradica);

  return { grupo: g, tela };
}
