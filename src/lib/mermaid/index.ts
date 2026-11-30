export { ErroMermaid, detalheDoErro, erroDeRenderizacao, type CodigoErroMermaid } from './erro.ts';
export { hashFonte, chaveCacheMermaid } from './hash.ts';
export { CacheMermaid } from './cache.ts';
export { sanitizarSvg, CONFIG_DOMPURIFY } from './sanitizar.ts';
export { temaAtual, variaveisTema, fonteMermaid, type TemaMermaid } from './tema.ts';
export {
  criarRenderizadorMermaid,
  renderizarMermaid,
  limparCacheMermaid,
  tamanhoCacheMermaid,
  comTempoLimite,
  ehAbortMermaid,
  type MermaidApi,
  type OpcoesRenderizacaoMermaid,
  type OpcoesRenderizadorMermaid,
  type RenderizadorMermaid,
  type ResultadoRenderizacaoMermaid,
} from './renderizador.ts';
