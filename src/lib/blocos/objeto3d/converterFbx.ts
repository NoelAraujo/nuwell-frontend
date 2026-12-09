// FBX entra no projeto como GLB: converte no navegador, na hora do envio, e dali em diante
// validação, carregamento, pacote e servidor seguem conhecendo um formato só.
// Importado sob demanda: o leitor de FBX não pesa para quem não envia um.
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import {
  classificarTextura,
  conjuntoDoMaterial,
  nomeBase,
  type ArquivoSelecionado,
  type TexturaClassificada,
} from './arquivosFbx.ts';
import { aplicarConjunto, LADO_MAXIMO } from './texturasFbx.ts';

export interface ResultadoFbx {
  glb: Blob;
  /** Texturas que o FBX cita e não vieram nem nele nem junto dele. */
  texturasAusentes: number;
  /** Imagens enviadas que não foram usadas por nenhum material. */
  imagensSemUso: string[];
}

type MaterialAntigo = THREE.Material & Partial<THREE.MeshPhongMaterial>;

const MAPAS = ['map', 'normalMap', 'emissiveMap', 'aoMap'] as const;

/** FBX usa Phong/Lambert; o glTF só descreve fielmente o material padrão (PBR). */
function paraMaterialPadrao(antigo: MaterialAntigo): THREE.MeshStandardMaterial {
  const novo = new THREE.MeshStandardMaterial({
    name: antigo.name,
    roughness: 0.8,
    metalness: 0,
    transparent: antigo.transparent,
    opacity: antigo.opacity,
    side: antigo.side,
    vertexColors: antigo.vertexColors,
  });
  if (antigo.color) novo.color.copy(antigo.color);
  // A cor emissiva só vale com a intensidade junto: o Blender grava branco com intensidade zero.
  if (antigo.emissive) novo.emissive.copy(antigo.emissive).multiplyScalar(antigo.emissiveIntensity ?? 1);
  // Textura que não carregou é descartada: o exportador falharia ao gravá-la.
  for (const mapa of MAPAS) {
    const textura = antigo[mapa];
    if ((textura?.image as { width?: number } | undefined)?.width) novo[mapa] = textura!;
  }
  return novo;
}

export async function converterFbxParaGlb(
  arquivo: Blob,
  imagens: readonly ArquivoSelecionado[] = [],
): Promise<ResultadoFbx> {
  const ausentes = new Set<string>();
  const gerenciador = new THREE.LoadingManager();
  let carregandoTexturas = false;
  const texturas = new Promise<void>((resolve) => {
    gerenciador.onLoad = resolve;
  });
  gerenciador.onStart = () => {
    carregandoTexturas = true;
  };
  // Caminho externo (do computador de quem modelou) não é buscado: vale a imagem enviada de
  // mesmo nome.
  const usadas = new Set<string>();
  const urls: string[] = [];
  gerenciador.setURLModifier((url) => {
    if (/^(blob|data):/i.test(url)) return url;
    const enviada = imagens.find((i) => nomeBase(i.nome) === nomeBase(url) && !/\.tga$/i.test(i.nome));
    if (!enviada) {
      ausentes.add(url);
      return 'data:,';
    }
    usadas.add(enviada.nome);
    const local = URL.createObjectURL(new Blob([enviada.bytes.slice()]));
    urls.push(local);
    return local;
  });

  let cena: THREE.Group;
  try {
    cena = new FBXLoader(gerenciador).parse(await arquivo.arrayBuffer(), '');
  } catch (erro) {
    throw new Error(
      `Não foi possível ler o FBX (${erro instanceof Error ? erro.message : 'formato desconhecido'}). Exporte de novo em FBX 7.x binário, ou em GLB.`,
      { cause: erro },
    );
  }
  if (carregandoTexturas) await texturas;

  const descartar: THREE.Object3D[] = [];
  const convertidos = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  const converter = (material: THREE.Material) => {
    let novo = convertidos.get(material);
    if (!novo) convertidos.set(material, (novo = paraMaterialPadrao(material as MaterialAntigo)));
    return novo;
  };
  let temMalha = false;
  cena.traverse((objeto) => {
    // Marcas `is*`, não `instanceof`: em dev o leitor pode vir com outra cópia do three.
    const marcas = objeto as { isLight?: boolean; isCamera?: boolean; isMesh?: boolean };
    if (marcas.isLight || marcas.isCamera) descartar.push(objeto);
    if (!marcas.isMesh) return;
    temMalha = true;
    const malha = objeto as THREE.Mesh;
    malha.material = Array.isArray(malha.material) ? malha.material.map(converter) : converter(malha.material);
  });
  for (const objeto of descartar) objeto.removeFromParent();
  if (!temMalha) throw new Error('O FBX não contém nenhuma malha 3D.');

  // Pacotes de jogo (Unity, Unreal) não citam textura no FBX: o material a liga pelo nome.
  const classificadas = imagens.map(classificarTextura).filter((t): t is TexturaClassificada => t !== null);
  const cache = new Map<string, Promise<THREE.Texture | null>>();
  for (const material of convertidos.values()) {
    const conjunto = conjuntoDoMaterial(classificadas, material.name);
    for (const textura of conjunto) usadas.add(textura.arquivo.nome);
    await aplicarConjunto(material, conjunto, cache);
  }

  const glb = (await new GLTFExporter().parseAsync(cena, {
    binary: true,
    animations: cena.animations,
    maxTextureSize: LADO_MAXIMO,
  })) as ArrayBuffer;
  for (const url of urls) URL.revokeObjectURL(url);
  return {
    glb: new Blob([glb], { type: 'model/gltf-binary' }),
    // Se as texturas vieram pelo nome, o caminho antigo citado no FBX deixou de fazer falta.
    texturasAusentes: classificadas.length ? 0 : ausentes.size,
    imagensSemUso: imagens.filter((i) => !usadas.has(i.nome)).map((i) => nomeBase(i.nome)),
  };
}
