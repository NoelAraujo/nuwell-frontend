// Módulos ES do 3D dentro do HTML exportado. Cada arquivo vem em <script type="text/plain" data-nw-esm="arquivo.js"> e
// só vira módulo (blob:) quando o primeiro bloco 3D aparece. O carregador é um só por página: Objeto 3D e Cena 3D
// abrem a mesma cópia do Three.js.

type Importar = <T>(arquivo: string) => Promise<T>;

function criarImportador(): Importar {
  const modulos = new Map<string, Promise<unknown>>();
  const enderecos = new Map<string, Promise<string>>();

  const fonteDe = (arquivo: string) =>
    document.querySelector(`script[data-nw-esm="${arquivo}"]`)?.textContent ?? undefined;

  /** Endereço blob: do arquivo, já com os `./outro.js` trocados pelos endereços dos arquivos de que ele depende. */
  function enderecoDe(arquivo: string): Promise<string> {
    let pedido = enderecos.get(arquivo);
    if (!pedido) {
      pedido = (async () => {
        const fonte = fonteDe(arquivo);
        if (fonte === undefined) throw new Error(`Arquivo ausente no HTML: ${arquivo}`);
        const dependencias = [...new Set([...fonte.matchAll(/["']\.\/([\w.-]+\.js)["']/g)].map((m) => m[1]!))];
        const urls = new Map(await Promise.all(dependencias.map(async (d) => [d, await enderecoDe(d)] as const)));
        const codigo = fonte.replace(/(["'])\.\/([\w.-]+\.js)\1/g, (todo, aspas: string, nome: string) =>
          urls.has(nome) ? `${aspas}${urls.get(nome)}${aspas}` : todo,
        );
        return URL.createObjectURL(new Blob([codigo], { type: 'text/javascript' }));
      })();
      enderecos.set(arquivo, pedido);
    }
    return pedido;
  }

  return <T>(arquivo: string) => {
    let pedido = modulos.get(arquivo);
    if (!pedido) {
      pedido = enderecoDe(arquivo).then((url) => import(/* @vite-ignore */ url));
      modulos.set(arquivo, pedido);
    }
    return pedido as Promise<T>;
  };
}

const pagina = window as unknown as { __NUWELL_ESM__?: Importar };
export const importar: Importar = (pagina.__NUWELL_ESM__ ??= criarImportador());
