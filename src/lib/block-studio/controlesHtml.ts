/** Helpers puros que montam o HTML dos controles dos estúdios (delegação via `data-*`). */

export const esc = (value: unknown): string =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

export function pilha(...partes: string[]): string {
  return `<div class="studio-control-stack">${partes.join('')}</div>`;
}

export function acoes(html: string): string {
  return `<div class="studio-control-actions">${html}</div>`;
}

export function nota(texto: string): string {
  return `<p class="studio-control-note">${esc(texto)}</p>`;
}

export function campoTexto(rotulo: string, chave: string, valor: string, extra = ''): string {
  return `<label class="studio-control-field"><span>${esc(rotulo)}</span><input type="text" data-k="${esc(chave)}" value="${esc(valor)}" ${extra}></label>`;
}

export function campoAreaTexto(rotulo: string, chave: string, valor: string, extra = ''): string {
  return `<label class="studio-control-field"><span>${esc(rotulo)}</span><textarea rows="4" data-k="${esc(chave)}" ${extra}>${esc(valor)}</textarea></label>`;
}

export function campoNumero(rotulo: string, chave: string, valor: number, min: number, max: number, step = 1): string {
  return `<label class="studio-control-field"><span>${esc(rotulo)} · ${esc(valor)}</span><input type="range" data-k="${esc(chave)}" value="${esc(valor)}" min="${min}" max="${max}" step="${step}"></label>`;
}

export function campoCheck(rotulo: string, chave: string, marcado: boolean): string {
  return `<label class="studio-control-check studio-control-switch"><span>${esc(rotulo)}</span><input type="checkbox" role="switch" class="studio-switch-input" data-k="${esc(chave)}" ${marcado ? 'checked' : ''}></label>`;
}

export function escolhas(rotulo: string, chave: string, atual: string, opcoes: [string, string][]): string {
  return (
    `<div class="studio-control-field"><span>${esc(rotulo)}</span><div class="studio-control-choice" role="group" aria-label="${esc(rotulo)}">` +
    opcoes
      .map(
        ([valor, texto]) =>
          `<button type="button" data-choice="${esc(chave)}" data-v="${esc(valor)}" aria-pressed="${String(atual === valor)}">${esc(texto)}</button>`,
      )
      .join('') +
    `</div></div>`
  );
}

export function seletor(rotulo: string, chave: string, atual: string, opcoes: readonly [string, string][]): string {
  return (
    `<label class="studio-control-field"><span>${esc(rotulo)}</span><select data-k="${esc(chave)}">` +
    opcoes
      .map(
        ([valor, texto]) =>
          `<option value="${esc(valor)}" ${atual === valor ? 'selected' : ''}>${esc(texto)}</option>`,
      )
      .join('') +
    `</select></label>`
  );
}

export function seletorAgrupado(
  rotulo: string,
  chave: string,
  atual: string,
  grupos: readonly [string, readonly [string, string][]][],
): string {
  return (
    `<label class="studio-control-field"><span>${esc(rotulo)}</span><select data-k="${esc(chave)}">` +
    grupos
      .map(
        ([grupo, opcoes]) =>
          `<optgroup label="${esc(grupo)}">` +
          opcoes
            .map(
              ([valor, texto]) =>
                `<option value="${esc(valor)}" ${atual === valor ? 'selected' : ''}>${esc(texto)}</option>`,
            )
            .join('') +
          `</optgroup>`,
      )
      .join('') +
    `</select></label>`
  );
}
