import * as THREE from 'three';
import { DIMENSOES_CELULAR, DIMENSOES_TABLET, rotacaoTampa, medidasSombra, FOLGA_SOMBRA } from '../geometria.ts';
import type { CaixaAparelho } from '../geometria.ts';
import type { DadosDispositivo } from '../modelo.ts';
import { construirLaje } from './celular-tablet.ts';
import { construirConjunto } from './conjunto.ts';
import { pousar } from './formas.ts';
import { criarMateriais } from './materiais.ts';
import { construirNotebook } from './notebook.ts';
import { Recursos } from './recursos.ts';
import { criarSombra } from './sombra.ts';
import type { ContextoAparelho, LadoTela, TelaAparelho } from './tipos.ts';

export { aplicarTextura } from './tela.ts';
export type { LadoTela, TelaAparelho } from './tipos.ts';

export interface AparelhosConstruidos {
  /** Grupo CENTRADO na origem. A pose (rotação/inclinação) é aplicada pelo motor neste grupo;
   * a sombra é filha dele e gira junto. `userData.caixa` traz a caixa do aparelho (sem sombra). */
  grupo: THREE.Group;
  telas: TelaAparelho[];
  atualizarAbertura(abertura: number): void;
  /** Libera geometrias, materiais, teclado e sombra. NÃO descarta as texturas recebidas. */
  descartar(): void;
}

/**
 * Monta o(s) aparelho(s) de `dados`. Usa `aparelho`, `orientacao`, `cor`, `reflexo`,
 * `sombra` e `pose.abertura` (a tampa é geometria). Rotação/inclinação, tamanho e
 * deslocamento NÃO são aplicados aqui: pertencem ao motor. Mudou o aparelho, a cor,
 * a orientação => reconstruir; abertura => atualizarAbertura; mudou só a imagem => `aplicarTextura`.
 */
export function construirAparelhos(
  dados: DadosDispositivo,
  texturas: Partial<Record<LadoTela, THREE.Texture>> = {},
): AparelhosConstruidos {
  const recursos = new Recursos();
  try {
    const ctx: ContextoAparelho = {
      mats: criarMateriais(dados.cor, dados.reflexo, recursos),
      recursos,
      cor: dados.cor,
      reflexo: dados.reflexo,
      texturas,
    };
    const grupo = new THREE.Group();
    grupo.name = 'dispositivo';
    grupo.rotation.order = 'YXZ'; // giro em torno do eixo vertical, depois inclinação
    const raiz = new THREE.Group();
    grupo.add(raiz);
    let telas: TelaAparelho[];

    if (dados.aparelho === 'celular' || dados.aparelho === 'tablet') {
      const laje = construirLaje(
        dados.aparelho === 'celular' ? DIMENSOES_CELULAR : DIMENSOES_TABLET,
        'principal',
        ctx,
        dados.orientacao === 'paisagem',
      );
      if (dados.orientacao === 'paisagem') laje.grupo.rotation.z = Math.PI / 2;
      raiz.add(pousar(laje.grupo));
      telas = [laje.tela];
    } else if (dados.aparelho === 'notebook') {
      const nb = construirNotebook(ctx, dados.pose.abertura);
      raiz.add(pousar(nb.grupo));
      telas = [nb.tela];
    } else {
      const conj = construirConjunto(ctx, dados.pose.abertura);
      raiz.add(conj.grupo);
      telas = conj.telas;
    }

    function centralizar() {
      const rotacao = grupo.rotation.clone(),
        posicao = grupo.position.clone();
      grupo.rotation.set(0, 0, 0);
      grupo.position.set(0, 0, 0);
      raiz.position.set(0, 0, 0);
      grupo.updateMatrixWorld(true);
      const caixa3 = new THREE.Box3().setFromObject(raiz);
      const centro = caixa3.getCenter(new THREE.Vector3()),
        tamanho = caixa3.getSize(new THREE.Vector3());
      raiz.position.sub(centro);
      const caixa: CaixaAparelho = { largura: tamanho.x, altura: tamanho.y, profundidade: tamanho.z };
      grupo.userData.caixa = caixa;
      const sombra = grupo.getObjectByName('sombra');
      if (sombra) {
        const medidas = medidasSombra(caixa);
        sombra.scale.set(medidas.largura, medidas.profundidade, 1);
        sombra.position.y = -caixa.altura / 2 - FOLGA_SOMBRA;
      }
      grupo.rotation.copy(rotacao);
      grupo.position.copy(posicao);
      grupo.updateMatrixWorld(true);
      return caixa;
    }
    grupo.add(criarSombra(centralizar(), dados.sombra, recursos));
    grupo.updateMatrixWorld(true);

    let descartado = false;
    return {
      grupo,
      telas,
      atualizarAbertura(abertura) {
        const tampa = raiz.getObjectByName('tampa');
        if (!tampa) return;
        tampa.rotation.x = rotacaoTampa(abertura);
        centralizar();
      },
      descartar() {
        if (descartado) return;
        descartado = true;
        grupo.clear();
        recursos.descartar();
      },
    };
  } catch (erro) {
    recursos.descartar();
    throw erro;
  }
}
