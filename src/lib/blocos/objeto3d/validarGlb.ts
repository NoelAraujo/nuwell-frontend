/** Inspeção sem rede; lê apenas JSON/cabeçalhos, nunca copia o BIN inteiro. */
export const EXTENSOES_GLB = [
  'KHR_draco_mesh_compression',
  'EXT_meshopt_compression',
  'KHR_texture_basisu',
  'KHR_materials_unlit',
  'KHR_materials_clearcoat',
  'KHR_materials_transmission',
  'KHR_materials_volume',
  'KHR_materials_ior',
  'KHR_materials_specular',
  'KHR_materials_sheen',
  'KHR_materials_iridescence',
  'KHR_materials_anisotropy',
  'KHR_materials_emissive_strength',
  'KHR_materials_dispersion',
  'KHR_texture_transform',
  'KHR_mesh_quantization',
  'KHR_lights_punctual',
  'EXT_mesh_gpu_instancing',
] as const;
export interface EstatisticasGlb {
  bytes: number;
  triangulos: number;
  texturas: number;
  extensoes: string[];
  clipes: string[];
  texturaMaior?: number;
}

// glTF vem de JSON externo sem esquema tipado; `any` aqui é deliberado (unknown exigiria narrowing em todo o validador).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

/** Container glTF binário: cabeçalho de 12 bytes e, depois, chunks com cabeçalho de 8 bytes. */
const ASSINATURA_GLTF = 0x46546c67;
const VERSAO_DO_CONTAINER = 2;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;
const BYTES_DO_CABECALHO = 12;
const BYTES_DO_CABECALHO_DE_CHUNK = 8;
const BYTES_MINIMOS = 20;
/** O BIN é alinhado a 4 bytes: o buffer declarado pode ser até 3 bytes menor que o chunk. */
const FOLGA_DE_ALINHAMENTO_DO_BIN = 3;
/** Cabeçalho KTX2: largura e altura da textura nos bytes 20 e 24. */
const BYTES_DO_CABECALHO_KTX2 = 28;
const POSICAO_LARGURA_KTX2 = 20;
const POSICAO_ALTURA_KTX2 = 24;
/** Modos de primitiva (glTF): triângulos, tira e leque. */
const MODO_TRIANGULOS = 4;
const MODO_TIRA_DE_TRIANGULOS = 5;
const MODO_LEQUE_DE_TRIANGULOS = 6;
/** Só recursos embutidos no GLB; qualquer endereço externo é recusado. */
const URI_EMBUTIDA =
  /^data:(?:application\/octet-stream|application\/gltf-buffer|image\/(?:png|jpeg|webp|ktx2));base64,[A-Za-z0-9+/=\s]*$/;
const COLECOES_EM_LISTA = [
  'buffers',
  'bufferViews',
  'accessors',
  'meshes',
  'textures',
  'images',
  'nodes',
  'animations',
] as const;

function falhar(mensagem: string): never {
  throw new Error(`GLB inválido: ${mensagem}`);
}
const inteiro = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const ehObjeto = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);

async function lerTrecho(arquivo: Blob, inicio: number, tamanho: number): Promise<DataView> {
  return new DataView(await arquivo.slice(inicio, inicio + tamanho).arrayBuffer());
}

interface ContainerGlb {
  doc: Json;
  inicioDoBin: number;
  tamanhoDoBin: number;
}

/** Confere o cabeçalho e percorre os chunks, devolvendo o JSON e a posição do BIN. */
async function lerContainer(arquivo: Blob): Promise<ContainerGlb> {
  if (arquivo.size < BYTES_MINIMOS) falhar('cabeçalho truncado.');
  const cabecalho = await lerTrecho(arquivo, 0, BYTES_DO_CABECALHO);
  if (cabecalho.getUint32(0, true) !== ASSINATURA_GLTF) falhar('assinatura precisa ser glTF.');
  if (cabecalho.getUint32(4, true) !== VERSAO_DO_CONTAINER) falhar('somente glTF binário versão 2.');
  if (cabecalho.getUint32(8, true) !== arquivo.size) falhar('comprimento declarado difere do arquivo.');

  let json: Json | null = null,
    tamanhoDoBin = 0,
    inicioDoBin = 0,
    posicao = BYTES_DO_CABECALHO,
    chunks = 0;
  while (posicao < arquivo.size) {
    if (posicao + BYTES_DO_CABECALHO_DE_CHUNK > arquivo.size) falhar('chunk truncado.');
    const chunk = await lerTrecho(arquivo, posicao, BYTES_DO_CABECALHO_DE_CHUNK);
    const tamanho = chunk.getUint32(0, true),
      tipo = chunk.getUint32(4, true);
    const inicioDoConteudo = posicao + BYTES_DO_CABECALHO_DE_CHUNK;
    if (tamanho % 4 || inicioDoConteudo + tamanho > arquivo.size) falhar('comprimento do chunk inválido.');
    if (chunks === 0 && tipo !== CHUNK_JSON) falhar('primeiro chunk precisa ser JSON.');
    if (tipo === CHUNK_JSON) {
      if (json) falhar('mais de um chunk JSON.');
      json = await lerJson(arquivo, inicioDoConteudo, tamanho);
    } else if (tipo === CHUNK_BIN) {
      if (tamanhoDoBin) falhar('mais de um chunk BIN.');
      tamanhoDoBin = tamanho;
      inicioDoBin = inicioDoConteudo;
    }
    posicao = inicioDoConteudo + tamanho;
    chunks++;
  }
  if (!ehObjeto(json) || json.asset?.version !== '2.0') falhar('asset.version precisa ser 2.0.');
  return { doc: json, inicioDoBin, tamanhoDoBin };
}

async function lerJson(arquivo: Blob, inicio: number, tamanho: number): Promise<Json> {
  try {
    return JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(await arquivo.slice(inicio, inicio + tamanho).arrayBuffer()),
    );
  } catch {
    return falhar('JSON truncado ou malformado.');
  }
}

function exigirExtensoesSuportadas(doc: Json): void {
  for (const campo of ['extensionsUsed', 'extensionsRequired']) {
    const lista = doc[campo];
    if (lista !== undefined && (!Array.isArray(lista) || !lista.every((s: unknown) => typeof s === 'string')))
      falhar(`${campo} inválido.`);
  }
  for (const extensao of doc.extensionsRequired ?? []) {
    if (!(EXTENSOES_GLB as readonly string[]).includes(extensao))
      falhar(`extensão obrigatória não suportada: ${extensao}.`);
  }
}

/** Percorre o documento inteiro: só `data:` de tipos conhecidos é aceito em `uri`. */
function recusarUrisExternas(doc: Json): void {
  const pilha: unknown[] = [doc];
  while (pilha.length) {
    const atual = pilha.pop();
    if (!atual || typeof atual !== 'object') continue;
    for (const [chave, valor] of Object.entries(atual)) {
      if (chave === 'uri' && (typeof valor !== 'string' || !URI_EMBUTIDA.test(valor)))
        falhar('uri externa não é permitida; incorpore os recursos no GLB.');
      if (valor && typeof valor === 'object') pilha.push(valor);
    }
  }
}

function exigirColecoesEmLista(doc: Json): void {
  for (const campo of COLECOES_EM_LISTA)
    if (doc[campo] !== undefined && !Array.isArray(doc[campo])) falhar(`${campo} precisa ser lista.`);
}

function validarBuffers(doc: Json, tamanhoDoBin: number): void {
  for (const [indice, buffer] of (doc.buffers ?? []).entries()) {
    if (!buffer || !inteiro(buffer.byteLength)) falhar('buffer inválido.');
    const embutido = !!buffer.uri || !!buffer.extensions?.EXT_meshopt_compression?.fallback;
    const cabeNoBin =
      indice === 0 &&
      buffer.byteLength <= tamanhoDoBin &&
      tamanhoDoBin - buffer.byteLength <= FOLGA_DE_ALINHAMENTO_DO_BIN;
    if (!embutido && !cabeNoBin) falhar('buffer fora do BIN.');
  }
}

function validarBufferViews(doc: Json): void {
  for (const view of doc.bufferViews ?? []) {
    const inicio = view?.byteOffset ?? 0;
    const buffer = inteiro(view?.buffer) ? doc.buffers?.[view.buffer] : undefined;
    if (!buffer || !inteiro(view.byteLength) || !inteiro(inicio) || inicio + view.byteLength > buffer.byteLength)
      falhar('bufferView fora dos limites.');
  }
}

/** Maior lado entre as texturas KTX2 guardadas no BIN; serve para avisar sobre o limite da GPU. */
async function maiorTexturaKtx2(arquivo: Blob, doc: Json, inicioDoBin: number): Promise<number> {
  let maior = 0;
  for (const imagem of doc.images ?? []) {
    if (imagem?.mimeType !== 'image/ktx2' || !inteiro(imagem.bufferView)) continue;
    const view = doc.bufferViews?.[imagem.bufferView];
    if (!view || view.buffer !== 0 || view.byteLength < BYTES_DO_CABECALHO_KTX2) continue;
    const cabecalho = await lerTrecho(arquivo, inicioDoBin + (view.byteOffset ?? 0), BYTES_DO_CABECALHO_KTX2);
    maior = Math.max(
      maior,
      cabecalho.getUint32(POSICAO_LARGURA_KTX2, true),
      cabecalho.getUint32(POSICAO_ALTURA_KTX2, true),
    );
  }
  return maior;
}

function contarTriangulos(doc: Json): number {
  let triangulos = 0;
  for (const malha of doc.meshes ?? []) {
    if (!Array.isArray(malha?.primitives)) falhar('malha sem primitives.');
    for (const primitiva of malha.primitives) {
      const acessor = doc.accessors?.[primitiva.indices ?? primitiva.attributes?.POSITION];
      if (!acessor || !inteiro(acessor.count)) falhar('geometria sem accessor válido.');
      const modo = primitiva.mode ?? MODO_TRIANGULOS;
      if (modo === MODO_TRIANGULOS) triangulos += Math.floor(acessor.count / 3);
      if (modo === MODO_TIRA_DE_TRIANGULOS || modo === MODO_LEQUE_DE_TRIANGULOS)
        triangulos += Math.max(0, acessor.count - 2);
    }
  }
  return triangulos;
}

/** Evita ciclos de nós antes da recursão do carregador. */
function recusarCiclosDeNos(doc: Json): void {
  const concluidos = new Set<number>(),
    emVisita = new Set<number>();
  const visitar = (indice: number): void => {
    if (!inteiro(indice) || !doc.nodes?.[indice]) falhar('nó inexistente.');
    if (emVisita.has(indice)) falhar('ciclo entre nós.');
    if (concluidos.has(indice)) return;
    emVisita.add(indice);
    const filhos = doc.nodes[indice].children ?? [];
    if (!Array.isArray(filhos)) falhar('children inválido.');
    for (const filho of filhos) visitar(filho);
    emVisita.delete(indice);
    concluidos.add(indice);
  };
  for (let indice = 0; indice < (doc.nodes?.length ?? 0); indice++) visitar(indice);
}

export async function validarGlb(arquivo: Blob): Promise<EstatisticasGlb> {
  const { doc, inicioDoBin, tamanhoDoBin } = await lerContainer(arquivo);
  exigirExtensoesSuportadas(doc);
  recusarUrisExternas(doc);
  exigirColecoesEmLista(doc);
  validarBuffers(doc, tamanhoDoBin);
  validarBufferViews(doc);
  const texturaMaior = await maiorTexturaKtx2(arquivo, doc, inicioDoBin);
  const triangulos = contarTriangulos(doc);
  recusarCiclosDeNos(doc);
  return {
    bytes: arquivo.size,
    triangulos,
    texturas: doc.textures?.length ?? 0,
    texturaMaior,
    extensoes: [...new Set<string>([...(doc.extensionsUsed ?? []), ...(doc.extensionsRequired ?? [])])],
    // Clipe sem canal não move nada; o FBX do Unity/Mixamo exporta um "Take 001" vazio.
    // Sai da lista antes de numerar, para o nome do clipe sem nome bater com o do carregador.
    clipes: (doc.animations ?? [])
      .filter((a: Json) => Array.isArray(a?.channels) && a.channels.length > 0)
      .map((a: Json, i: number) => a.name || `Clipe ${i + 1}`),
  };
}
