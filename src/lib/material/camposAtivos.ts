/** O que as telas usam de um campo do material, no lugar da API de um textarea. */
export interface ApiCampo {
  readonly valor: string;
  readonly inicio: number;
  readonly fim: number;
  focar(posicao?: number, fim?: number): void;
  limpar(): void;
}
const campos = new WeakMap<Element, ApiCampo>();
export const registrarCampo = (el: Element, api: ApiCampo) => campos.set(el, api);
export const campoDe = (el: Element | null | undefined): ApiCampo | undefined => (el ? campos.get(el) : undefined);
