/**
 * Copia `raiz` com imagens, fontes e `url()` embutidos como `data:` e junta o CSS da página, para
 * desenhar sem rede. `impressaoComoTela` traz as regras de `@media print` para fora: quem desenha
 * os slides como imagem (sem impressão) precisa do mesmo layout que o papel teria.
 */
export async function empacotarParaPdf(
  raiz: HTMLElement,
  { impressaoComoTela = false } = {},
): Promise<{ css: string[]; copia: HTMLElement }> {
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
      return '';
    }
    const base = sheet.href ?? document.baseURI;
    const regra = (item: CSSRule): Promise<string> => {
      if (item instanceof CSSImportRule && item.styleSheet) return folha(item.styleSheet);
      if (impressaoComoTela && item instanceof CSSMediaRule && soImpressao(item.conditionText)) {
        return Promise.all(Array.from(item.cssRules, regra)).then((partes) => partes.join('\n'));
      }
      return estilos(item.cssText, base);
    };
    const css = (await Promise.all(regras.map(regra))).join('\n');
    if (!sheet.media.mediaText) return css;
    if (impressaoComoTela && soImpressao(sheet.media.mediaText)) return css;
    return `@media ${sheet.media.mediaText} { ${css} }`;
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
  return { css, copia };
}

/** `print` sozinho (ou só com condições de tamanho): `screen`, `not print` e `all` ficam como estão. */
function soImpressao(condicao: string): boolean {
  return /^\s*(?:only\s+)?print\b/i.test(condicao) && !/\b(?:screen|all)\b|\bnot\b/i.test(condicao);
}

/** Empacota o mesmo documento de impressão com os recursos disponíveis no editor. */
async function documentoPdf(raiz: HTMLElement, pagina: string): Promise<string> {
  const { css, copia } = await empacotarParaPdf(raiz);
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

export class PdfServidorIndisponivelError extends Error {
  constructor(message = 'PDF indisponível no servidor') {
    super(message);
    this.name = 'PdfServidorIndisponivelError';
  }
}

export async function baixarPdf(raiz: HTMLElement, pagina: string, titulo: string): Promise<void> {
  const html = await documentoPdf(raiz, pagina);
  let resposta: Response;
  try {
    resposta = await fetch('/api/pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ html }),
    });
  } catch {
    throw new PdfServidorIndisponivelError();
  }
  if (resposta.status === 404 || resposta.status === 405 || resposta.status === 501) {
    throw new PdfServidorIndisponivelError();
  }
  if (!resposta.ok || resposta.headers.get('content-type') !== 'application/pdf') {
    throw new PdfServidorIndisponivelError();
  }
  baixarArquivoPdf(await resposta.blob(), titulo);
}

export function baixarArquivoPdf(pdf: Blob, titulo: string): void {
  const url = URL.createObjectURL(pdf);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${titulo.trim().replace(/[\\/:*?"<>|]/g, '_') || 'Apresentação'}.pdf`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

let servidorPdf: Promise<boolean> | undefined;

/**
 * Há quem gere PDF neste endereço? Pergunta uma vez com um corpo vazio (o servidor local responde
 * 400 por faltar o HTML; o site publicado responde 405) e evita mandar o deck inteiro à toa.
 */
export function servidorPdfDisponivel(): Promise<boolean> {
  servidorPdf ??= fetch('/api/pdf', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    .then((resposta) => resposta.status === 400 || resposta.status === 503)
    .catch(() => false);
  return servidorPdf;
}

/** Fallback nativo: abre o diálogo de impressão do navegador com `@page` exato e nome do arquivo. */
export async function imprimirPdfNativo(pagina: string, titulo: string): Promise<void> {
  const estilo = document.createElement('style');
  estilo.id = 'nuwell-pdf-page-style';
  estilo.textContent = pagina;
  document.head.append(estilo);

  const tituloAnterior = document.title;
  const nomeLimpo = titulo.trim().replace(/[\\/:*?"<>|]/g, '_');
  if (nomeLimpo) document.title = nomeLimpo;

  try {
    await new Promise<void>((resolve) => {
      let concluido = false;
      let limite: ReturnType<typeof setTimeout> | undefined;
      const mq = typeof window.matchMedia === 'function' ? window.matchMedia('print') : null;
      const aoMudarMidia = (evento: MediaQueryListEvent) => {
        if (!evento.matches) finalizar();
      };
      const finalizar = () => {
        if (concluido) return;
        concluido = true;
        window.removeEventListener('afterprint', finalizar);
        mq?.removeEventListener?.('change', aoMudarMidia);
        clearTimeout(limite);
        resolve();
      };
      window.addEventListener('afterprint', finalizar, { once: true });
      mq?.addEventListener?.('change', aoMudarMidia);
      requestAnimationFrame(() => {
        window.print();
        // Em navegadores onde `window.print()` é síncrono, se `afterprint` não disparar,
        // encerra após retornar (desde que o modo `print` não esteja mais ativo).
        limite = setTimeout(() => {
          if (!mq?.matches) finalizar();
        }, 600);
      });
    });
  } finally {
    estilo.remove();
    document.title = tituloAnterior;
  }
}
