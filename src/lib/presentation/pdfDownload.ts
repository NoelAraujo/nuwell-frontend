/** Empacota o mesmo documento de impressão com os recursos disponíveis no editor. */
async function documentoPdf(raiz: HTMLElement, pagina: string): Promise<string> {
  const recursos = new Map<string, Promise<string>>();
  function embutir(valor: string, base: string): Promise<string> {
    if (!valor || valor.startsWith('#') || valor.startsWith('data:')) return Promise.resolve(valor);
    const url = new URL(valor, base);
    const fragmento = url.hash;
    url.hash = '';
    const endereco = url.href;
    if (!recursos.has(endereco)) {
      recursos.set(
        endereco,
        (async () => {
          try {
            const resposta = await fetch(endereco, { signal: AbortSignal.timeout(15_000) });
            if (!resposta.ok) return '';
            const blob = await resposta.blob();
            return await new Promise<string>((resolve, reject) => {
              const leitor = new FileReader();
              leitor.onload = () => resolve(String(leitor.result));
              leitor.onerror = () => reject(leitor.error);
              leitor.readAsDataURL(blob);
            });
          } catch {
            return '';
          }
        })(),
      );
    }
    return recursos.get(endereco)!.then((data) => (data ? data + fragmento : ''));
  }

  async function estilos(css: string, base: string): Promise<string> {
    const ocorrencias = [...css.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi)];
    const valores = await Promise.all(ocorrencias.map((match) => embutir(match[1] ?? match[2] ?? match[3], base)));
    let indice = 0;
    return css.replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi, () => `url("${valores[indice++]}")`);
  }

  async function folha(sheet: CSSStyleSheet): Promise<string> {
    if (sheet.disabled) return '';
    let regras: CSSRule[];
    try {
      regras = Array.from(sheet.cssRules);
    } catch {
      throw new Error('Não foi possível ler uma folha de estilo da apresentação.');
    }
    const css = (
      await Promise.all(
        regras.map((regra) =>
          regra instanceof CSSImportRule && regra.styleSheet
            ? folha(regra.styleSheet)
            : estilos(regra.cssText, sheet.href ?? document.baseURI),
        ),
      )
    ).join('\n');
    return sheet.media.mediaText ? `@media ${sheet.media.mediaText} { ${css} }` : css;
  }

  const copia = raiz.cloneNode(true) as HTMLElement;
  const imagens = Array.from(raiz.querySelectorAll('img'));
  const tarefas = Array.from(copia.querySelectorAll('img')).map(async (img, indice) => {
    img.removeAttribute('srcset');
    img.removeAttribute('loading');
    img.src = await embutir(imagens[indice].currentSrc || img.getAttribute('src') || '', document.baseURI);
  });
  copia.querySelectorAll('picture source').forEach((source) => source.remove());
  const referencias = Array.from(copia.querySelectorAll('image, use, video'));
  const css = await Promise.all(Array.from(document.styleSheets, folha));
  await Promise.all([
    ...tarefas,
    ...referencias.map(async (elemento) => {
      for (const atributo of ['href', 'xlink:href', 'poster']) {
        const valor = elemento.getAttribute(atributo);
        if (valor) elemento.setAttribute(atributo, await embutir(valor, document.baseURI));
      }
    }),
    ...Array.from(copia.querySelectorAll('[style*="url("]')).map(async (elemento) => {
      elemento.setAttribute('style', await estilos(elemento.getAttribute('style') ?? '', document.baseURI));
    }),
  ]);

  const destino = document.implementation.createHTMLDocument(document.title);
  for (const [original, novo] of [
    [document.documentElement, destino.documentElement],
    [document.body, destino.body],
  ]) {
    for (const atributo of original.attributes) novo.setAttribute(atributo.name, atributo.value);
  }
  destino.body.append(copia);
  const style = destino.createElement('style');
  style.textContent = [...css, pagina].join('\n').replace(/<\/style/gi, '<\\/style');
  destino.head.append(style);
  return '<!doctype html>' + destino.documentElement.outerHTML;
}

export async function baixarPdf(raiz: HTMLElement, pagina: string, titulo: string): Promise<void> {
  const html = await documentoPdf(raiz, pagina);
  const resposta = await fetch('/api/pdf', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ html }),
  });
  if (!resposta.ok || resposta.headers.get('content-type') !== 'application/pdf') throw new Error('PDF indisponível');
  const url = URL.createObjectURL(await resposta.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = `${titulo.trim().replace(/[\\/:*?"<>|]/g, '_') || 'Apresentação'}.pdf`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
