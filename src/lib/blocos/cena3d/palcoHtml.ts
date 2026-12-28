/** O mockup inteiro em um só HTML, para o arquivo exportado abrir o palco sem servidor. */
export async function montarPalcoHtml(): Promise<string> {
  const base = `${import.meta.env.BASE_URL}formas3d/`;
  const ler = async (nome: string) => {
    const resposta = await fetch(base + nome);
    if (!resposta.ok) throw new Error(`Não foi possível embutir o palco 3D (${nome}).`);
    return resposta.text();
  };
  let html = await ler('index.html');
  for (const [marca, arquivo] of [...html.matchAll(/<link rel="stylesheet" href="([^"]+)"\s*\/?>/g)]) {
    const estilo = await ler(arquivo!);
    html = html.replace(marca, () => `<style>${estilo}</style>`);
  }
  for (const [marca, arquivo] of [...html.matchAll(/<script src="([^"]+)"><\/script>/g)]) {
    const codigo = (await ler(arquivo!)).replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
    html = html.replace(marca, () => `<script>${codigo}</script>`);
  }
  return html.replace('<head>', '<head><script>window.formas3dPalco=true</script>');
}
