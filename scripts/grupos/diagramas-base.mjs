/**
 * Apoio dos grupos de diagramas e apresentação, por cima de grupo.mjs.
 *
 * Os testes originais contam slides ("2 / 3"), dependem do tamanho do slide, de imagens no projeto e de
 * preferências gravadas. Por isso `montar` usa o mesmo Chrome, a mesma página e o mesmo servidor do
 * grupo, mas grava no projeto do caso só os slides do cenário, limpa o localStorage e recarrega.
 */
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { criarGrupo } from './grupo.mjs';

export function criarGrupoIsolado(nome, cenarios) {
  const grupo = criarGrupo(nome, {
    ancora: { blocos: [{ i: 'ancora', T: 'texto', d: { texto: 'âncora' } }] },
    ...cenarios,
  });
  let cdp;

  /**
   * @param {string[]} chaves cenários que formam o deck deste caso, na ordem.
   * Devolve { page, projeto, pasta, arquivo, texto, url }.
   */
  grupo.montar = async (
    chaves,
    {
      titulo = nome,
      cabecalho = {},
      imagens = {},
      armazenamento = {},
      viewport = { width: 1440, height: 960 },
      tela,
      movimento = 'no-preference',
      toque = false,
      tempo = 10_000,
      antesDeAbrir,
    } = {},
  ) => {
    const page = await grupo.abrir('ancora');
    // Nome curto, como o dos testes originais: o nome do projeto aparece no cabeçalho e, numa janela
    // estreita, um nome comprido cobre os botões. No servidor compartilhado o nome precisa ser único.
    const projeto = process.env.NUWELL_TEST_SERVIDOR ? basename(dirname(grupo.arquivo)) : 'demo';
    const pasta = join(dirname(dirname(grupo.arquivo)), projeto);
    const arquivo = join(pasta, 'deck.ndjson');
    const origem = new URL(page.url()).origin;
    const url = `${origem}/?projeto=${projeto}`;

    await page.evaluate((itens) => {
      localStorage.clear();
      sessionStorage.clear();
      for (const [chave, valor] of Object.entries(itens)) localStorage.setItem(chave, valor);
    }, armazenamento);
    await page.goto('about:blank');

    let n = 0;
    const registros = [{ f: 'nuwell/deck/1', v: 3, t: titulo, ...cabecalho }];
    for (const chave of chaves) {
      const { blocos, d = {}, g } = cenarios[chave];
      registros.push(
        {
          i: `s${String(++n).padStart(7, '0')}`,
          T: 'slide',
          d,
          g: g ?? { base: 'coluna', colunas: [1], linhas: blocos.map(() => 1), areas: blocos.map((b) => [b.i]) },
        },
        ...blocos,
      );
    }
    const texto = registros.map((r) => JSON.stringify(r)).join('\n') + '\n';
    await rm(pasta, { recursive: true, force: true });
    await mkdir(join(pasta, 'imagens'), { recursive: true });
    await writeFile(arquivo, texto);
    for (const [arquivo, conteudo] of Object.entries(imagens))
      await writeFile(join(pasta, 'imagens', arquivo), conteudo);

    page.setDefaultTimeout(tempo);
    await page.emulateMedia({ media: null, reducedMotion: movimento });
    cdp ??= await page.context().newCDPSession(page);
    // A tela emulada por CDP num caso anterior prevaleceria sobre o tamanho pedido agora.
    await cdp.send('Emulation.clearDeviceMetricsOverride');
    await page.setViewportSize(viewport);
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: toque, maxTouchPoints: 1 });
    if (tela)
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        ...viewport,
        deviceScaleFactor: 1,
        mobile: false,
        screenWidth: tela.width,
        screenHeight: tela.height,
      });
    grupo.erros.length = 0;
    await antesDeAbrir?.(page);
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.locator('#main-preview .deck-slide').first().waitFor();
    return { page, projeto, pasta, arquivo, texto, url };
  };

  return grupo;
}

/** Separa os registros de um deck (sem o cabeçalho) em cenários, um por slide, na ordem de `nomes`. */
export function cenariosDe(registros, nomes) {
  const cenarios = {};
  let atual;
  let n = 0;
  for (const registro of registros) {
    if (registro.T === 'slide') atual = cenarios[nomes[n++]] = { blocos: [], d: registro.d, g: registro.g };
    else if (registro.T) atual.blocos.push(registro);
  }
  return cenarios;
}
