(() => {
  const scriptUrl = document.currentScript.src;
  const moduleUrl = new URL("./motorImagem.js", scriptUrl).href;
  const backgroundUrl = new URL(
    "./remocao-fundo/editor.js",
    scriptUrl,
  ).href;
  const perspectiveUrl = new URL(
    "./perspectiva/editor.js",
    scriptUrl,
  ).href;
  const annotatorUrl = new URL(
    "./anotacoes/editor.js",
    scriptUrl,
  ).href;
  let backgroundModulePromise,
    backgroundApi,
    backgroundOpening = false,
    perspectiveModulePromise,
    perspectiveApi,
    perspectiveOpening = false,
    annotatorModulePromise,
    annotatorApi,
    annotatorOpening = false;
  const messages = {
    pt: {
      "figure.title": "Editar figura",
      "figure.subtitle":
        "Edite os pixels, preserve o original e exporte o resultado.",
      "figure.close": "Fechar editor",
      "figure.language": "Idioma",
      "figure.search": "Buscar ferramenta…",
      "figure.tools": "Ferramentas da figura",
      "figure.prevSection": "Seção anterior",
      "figure.nextSection": "Próxima seção",
      "figure.mode.quick": "Ajustes rápidos",
      "figure.mode.all": "Todas as opções",
      "figure.quick": "Ajustes frequentes",
      "figure.selected": "Controles de {tool}",
      "figure.group.image": "Imagem",
      "figure.group.detail": "Detalhes",
      "figure.group.access": "Conteúdo",
      "figure.replace": "Substituir imagem",
      "figure.crop": "Recortar",
      "figure.background": "Remover fundo",
      "figure.perspective": "Corrigir perspectiva",
      "figure.loupe": "Lupa",
      "figure.annotate": "Anotações",
      "figure.adjust": "Luz e cor",
      "figure.caption": "Legenda e descrição",
      "figure.align": "Alinhamento",
      "figure.align.help": "Escolha onde a imagem fica em relação ao bloco. O espaço aparece quando a imagem é menor que o bloco.",
      "figure.replace.help":
        "Escolha um arquivo. As edições atuais podem ser recuperadas com Desfazer.",
      "figure.crop.help":
        "Arraste na imagem para marcar a área que será preservada.",
      "figure.background.help":
        "Amostre uma cor ou pinte a área. A transparência faz parte do PNG exportado.",
      "figure.perspective.help":
        "Arraste os quatro cantos da superfície e aplique a correção.",
      "figure.loupe.help":
        "Clique para criar uma lupa. Arraste uma lupa existente para reposicioná-la.",
      "figure.annotate.help":
        "Escolha Desenhar e defina os pontos da anotação com cliques. Use Mover para ajustar.",
      "figure.adjust.help":
        "Os ajustes são combinados com o recorte, as lupas e as anotações.",
      "figure.caption.help":
        "A descrição alternativa é usada por leitores de tela.",
      "figure.loading": "Carregando imagem…",
      "figure.loadError":
        "Não foi possível editar a imagem. Use um arquivo local ou uma imagem que permita acesso aos pixels.",
      "figure.error":
        "Não foi possível aplicar esta operação. A edição anterior foi preservada.",
      "figure.invalidQuad":
        "Os quatro cantos precisam formar uma superfície convexa. Ajuste os pontos.",
      "figure.ready": "Pronto para editar · {width} × {height} px",
      "figure.local":
        "Aplique as alterações para atualizar a figura na apresentação.",
      "figure.undo": "Desfazer",
      "figure.redo": "Refazer",
      "figure.original": "Ver original",
      "figure.edited": "Voltar à edição",
      "figure.restore": "Restaurar original",
      "figure.cancel": "Cancelar",
      "figure.apply": "Aplicar alterações",
      "figure.download": "Baixar PNG",
      "figure.downloaded": "PNG exportado com as edições.",
      "figure.applied": "Figura atualizada na prévia do slide.",
      "figure.restored": "Imagem original restaurada.",
      "figure.changed": "Edição aplicada aos pixels.",
      "figure.zoomOut": "Diminuir zoom",
      "figure.zoomIn": "Aumentar zoom",
      "figure.fit": "Ajustar zoom",
      "figure.viewBlock": "Bloco",
      "figure.viewSlide": "No slide",
      "figure.viewSwitch": "Enquadramento da prévia",
      "figure.dimensions": "{width} × {height} px",
      "figure.choose": "Escolher imagem…",
      "figure.fileHelp":
        "PNG, JPEG, WebP ou AVIF · até 20 MB. A imagem é reduzida a no máximo 1400 px por lado para edição.",
      "figure.fileError":
        "Escolha uma imagem PNG, JPEG, WebP ou AVIF de até 20 MB.",
      "figure.free": "Livre",
      "figure.ratio": "Proporção",
      "figure.applyCrop": "Aplicar recorte",
      "figure.resetSelection": "Selecionar imagem inteira",
      "figure.width": "Largura",
      "figure.height": "Altura",
      "figure.left": "Esquerda",
      "figure.top": "Topo",
      "figure.geometryWarning":
        "Aplicar o recorte ou a perspectiva redefine as anotações e lupas. Desfazer recupera tudo.",
      "figure.applyPerspective": "Aplicar correção",
      "figure.resetCorners": "Redefinir cantos",
      "figure.corner": "Canto {number}",
      "figure.tool": "Ferramenta",
      "figure.chroma": "Cor na imagem inteira",
      "figure.wand": "Região conectada",
      "figure.brush": "Pincel",
      "figure.erase": "Apagar",
      "figure.keep": "Restaurar pixels",
      "figure.tolerance": "Tolerância de cor",
      "figure.brushSize": "Diâmetro do pincel",
      "figure.sampleHelp":
        "Clique na imagem para amostrar a cor e aplicar. A varinha altera somente a região conectada.",
      "figure.brushHelp":
        "Arraste sobre a imagem para apagar ou recuperar os pixels originais.",
      "figure.lastColor": "Última cor amostrada",
      "figure.maskDone":
        "Máscara atualizada. As áreas quadriculadas são transparentes.",
      "figure.annotationType": "Forma",
      "figure.rect": "Retângulo",
      "figure.ellipse": "Elipse",
      "figure.arrow": "Seta",
      "figure.line": "Linha",
      "figure.text": "Texto",
      "figure.color": "Cor",
      "figure.customColor": "Cor personalizada",
      "figure.stroke": "Espessura",
      "figure.fontSize": "Tamanho do texto",
      "figure.note": "Detalhe",
      "figure.noteText": "Texto da anotação",
      "figure.delete": "Excluir seleção",
      "figure.annotation": "Anotação {number}",
      "figure.select": "Selecionar",
      "figure.loupeNumber": "Lupa {number}",
      "figure.magnification": "Ampliação",
      "figure.radius": "Raio",
      "figure.darkness": "Escurecer entorno",
      "figure.noLoupes": "Clique na imagem para adicionar a primeira lupa.",
      "figure.noAnnotations": "Escolha uma forma e desenhe na imagem.",
      "figure.brightness": "Brilho",
      "figure.contrast": "Contraste",
      "figure.saturation": "Saturação",
      "figure.blur": "Desfoque",
      "figure.resetAdjust": "Restaurar ajustes de luz e cor",
      "figure.captionLabel": "Legenda",
      "figure.captionStyle": "Estilo da legenda",
      "figure.captionNone": "Sem legenda",
      "figure.captionOverlay": "Sobre a imagem",
      "figure.captionAcademic": "Acadêmica: Figura N, linha e fonte",
      "figure.captionSimple": "Simples, abaixo da imagem",
      "figure.captionPosition": "Posição da legenda",
      "figure.positionBand": "Faixa inferior",
      "figure.positionLowerLeft": "Canto inferior esquerdo",
      "figure.positionLowerRight": "Canto inferior direito",
      "figure.positionUpperLeft": "Canto superior esquerdo",
      "figure.positionUpperRight": "Canto superior direito",
      "figure.captionBackground": "Fundo da legenda",
      "figure.backgroundDefault": "Padrão atual",
      "figure.backgroundGlass": "Vidro",
      "figure.backgroundSolid": "Sólido",
      "figure.backgroundShadow": "Só sombra",
      "figure.autoContrast": "Ajustar contraste automaticamente",
      "figure.captionVeil": "Véu manual",
      "figure.showFigureLabel": "Mostrar Figura N",
      "figure.contrastUnknown": "Contraste não medido",
      "figure.contrastAA": "AA · {ratio}:1",
      "figure.contrastAAA": "AAA · {ratio}:1",
      "figure.contrastLow": "Abaixo de AA · {ratio}:1",
      "figure.fullscreen": "Ocupar a tela toda",
      "figure.fullscreenHelp": "Disponível quando esta figura raster é o único bloco do slide.",
      "figure.fullscreenDisabled": "A tela cheia exige uma figura raster como único bloco do slide.",
      "figure.showSlideLabels": "Mostrar rótulos do slide",
      "figure.focusPoint": "Ponto de foco da imagem",
      "figure.focusX": "Foco horizontal (%)",
      "figure.focusY": "Foco vertical (%)",
      "figure.imageZoom": "Ampliação da imagem",
      "figure.focusDrag": "Arraste na prévia para ajustar o foco; use os campos numéricos para precisão.",
      "figure.sourceLabel": "Fonte",
      "figure.sourceHelp": "Opcional. Ex.: IBGE, 2024.",
      "figure.altLabel": "Descrição alternativa",
      "figure.altHelp": "Deixe vazio quando a imagem for decorativa.",
      "figure.noResults": "Nenhuma ferramenta encontrada.",
      "figure.compare":
        "Visualizando o original · solte a comparação para editar.",
      "figure.history": "{count} ações para desfazer",
      "figure.sampling": "Processando…",
      "figure.editable": "Pixels e marcações editáveis",
      "figure.canvas": "Área de edição da figura",
      "figure.fitMode": "Enquadramento no slide",
      "figure.cover": "Preencher",
      "figure.contain": "Conter imagem inteira",
      "figure.alignX": "Alinhamento horizontal",
      "figure.alignY": "Alinhamento vertical",
      "figure.alignLeft": "Esquerda",
      "figure.alignCenter": "Centro",
      "figure.alignRight": "Direita",
      "figure.alignTop": "Cima",
      "figure.alignBottom": "Baixo",
    },
    en: {
      "figure.title": "Edit image",
      "figure.subtitle":
        "Edit pixels, preserve the original and export the result.",
      "figure.close": "Close editor",
      "figure.language": "Language",
      "figure.search": "Find a tool…",
      "figure.tools": "Image tools",
      "figure.prevSection": "Previous section",
      "figure.nextSection": "Next section",
      "figure.mode.quick": "Quick settings",
      "figure.mode.all": "All options",
      "figure.quick": "Frequent settings",
      "figure.selected": "{tool} controls",
      "figure.group.image": "Image",
      "figure.group.detail": "Details",
      "figure.group.access": "Content",
      "figure.replace": "Replace image",
      "figure.crop": "Crop",
      "figure.background": "Remove background",
      "figure.perspective": "Correct perspective",
      "figure.loupe": "Magnifier",
      "figure.annotate": "Annotations",
      "figure.adjust": "Light and color",
      "figure.caption": "Caption and description",
      "figure.align": "Alignment",
      "figure.align.help": "Choose where the image sits inside the block. It shows when the image is smaller than the block.",
      "figure.replace.help":
        "Choose a file. Undo can recover your current edits.",
      "figure.crop.help": "Drag on the image to select the area to keep.",
      "figure.background.help":
        "Sample a color or paint an area. Transparency is included in the exported PNG.",
      "figure.perspective.help":
        "Drag the four surface corners and apply the correction.",
      "figure.loupe.help":
        "Click to add a magnifier. Drag an existing magnifier to move it.",
      "figure.annotate.help":
        "Choose Draw and click to set the annotation points. Use Move to adjust it.",
      "figure.adjust.help":
        "Adjustments are combined with cropping, magnifiers and annotations.",
      "figure.caption.help": "Screen readers use the alternative description.",
      "figure.loading": "Loading image…",
      "figure.loadError":
        "Unable to edit this image. Use a local file or an image that allows pixel access.",
      "figure.error":
        "The operation could not be applied. Your previous edit was preserved.",
      "figure.invalidQuad":
        "The four corners must form a convex surface. Adjust the points.",
      "figure.ready": "Ready to edit · {width} × {height} px",
      "figure.local":
        "Apply your changes to update the figure in the presentation.",
      "figure.undo": "Undo",
      "figure.redo": "Redo",
      "figure.original": "View original",
      "figure.edited": "Back to editing",
      "figure.restore": "Restore original",
      "figure.cancel": "Cancel",
      "figure.apply": "Apply changes",
      "figure.download": "Download PNG",
      "figure.downloaded": "PNG exported with your edits.",
      "figure.applied": "Image updated in the slide preview.",
      "figure.restored": "Original image restored.",
      "figure.changed": "Edit applied to the pixels.",
      "figure.zoomOut": "Zoom out",
      "figure.zoomIn": "Zoom in",
      "figure.fit": "Reset zoom",
      "figure.viewBlock": "Block",
      "figure.viewSlide": "On slide",
      "figure.viewSwitch": "Preview framing",
      "figure.dimensions": "{width} × {height} px",
      "figure.choose": "Choose image…",
      "figure.fileHelp":
        "PNG, JPEG, WebP or AVIF · up to 20 MB. Images are reduced to a maximum of 1400 px per side for editing.",
      "figure.fileError": "Choose a PNG, JPEG, WebP or AVIF image up to 20 MB.",
      "figure.free": "Free",
      "figure.ratio": "Aspect ratio",
      "figure.applyCrop": "Apply crop",
      "figure.resetSelection": "Select entire image",
      "figure.width": "Width",
      "figure.height": "Height",
      "figure.left": "Left",
      "figure.top": "Top",
      "figure.geometryWarning":
        "Applying crop or perspective resets annotations and magnifiers. Undo recovers everything.",
      "figure.applyPerspective": "Apply correction",
      "figure.resetCorners": "Reset corners",
      "figure.corner": "Corner {number}",
      "figure.tool": "Tool",
      "figure.chroma": "Color across image",
      "figure.wand": "Connected region",
      "figure.brush": "Brush",
      "figure.erase": "Erase",
      "figure.keep": "Restore pixels",
      "figure.tolerance": "Color tolerance",
      "figure.brushSize": "Brush diameter",
      "figure.sampleHelp":
        "Click the image to sample and apply a color. The wand changes only the connected region.",
      "figure.brushHelp":
        "Drag over the image to erase or recover original pixels.",
      "figure.lastColor": "Last sampled color",
      "figure.maskDone": "Mask updated. Checkerboard areas are transparent.",
      "figure.annotationType": "Shape",
      "figure.rect": "Rectangle",
      "figure.ellipse": "Ellipse",
      "figure.arrow": "Arrow",
      "figure.line": "Line",
      "figure.text": "Text",
      "figure.color": "Color",
      "figure.customColor": "Custom color",
      "figure.stroke": "Stroke width",
      "figure.fontSize": "Text size",
      "figure.note": "Detail",
      "figure.noteText": "Annotation text",
      "figure.delete": "Delete selection",
      "figure.annotation": "Annotation {number}",
      "figure.select": "Select",
      "figure.loupeNumber": "Magnifier {number}",
      "figure.magnification": "Magnification",
      "figure.radius": "Radius",
      "figure.darkness": "Dim surroundings",
      "figure.noLoupes": "Click the image to add your first magnifier.",
      "figure.noAnnotations": "Choose a shape and draw on the image.",
      "figure.brightness": "Brightness",
      "figure.contrast": "Contrast",
      "figure.saturation": "Saturation",
      "figure.blur": "Blur",
      "figure.resetAdjust": "Reset light and color",
      "figure.captionLabel": "Caption",
      "figure.captionStyle": "Caption style",
      "figure.captionNone": "No caption",
      "figure.captionOverlay": "Over the image",
      "figure.captionAcademic": "Academic: Figure N, rule and source",
      "figure.captionSimple": "Simple, below the image",
      "figure.captionPosition": "Caption position",
      "figure.positionBand": "Bottom band",
      "figure.positionLowerLeft": "Bottom left corner",
      "figure.positionLowerRight": "Bottom right corner",
      "figure.positionUpperLeft": "Top left corner",
      "figure.positionUpperRight": "Top right corner",
      "figure.captionBackground": "Caption background",
      "figure.backgroundDefault": "Current default",
      "figure.backgroundGlass": "Glass",
      "figure.backgroundSolid": "Solid",
      "figure.backgroundShadow": "Shadow only",
      "figure.autoContrast": "Adjust contrast automatically",
      "figure.captionVeil": "Manual veil",
      "figure.showFigureLabel": "Show Figure N",
      "figure.contrastUnknown": "Contrast not measured",
      "figure.contrastAA": "AA · {ratio}:1",
      "figure.contrastAAA": "AAA · {ratio}:1",
      "figure.contrastLow": "Below AA · {ratio}:1",
      "figure.fullscreen": "Fill the slide",
      "figure.fullscreenHelp": "Available when this raster image is the slide's only block.",
      "figure.fullscreenDisabled": "Full slide requires a raster image as the slide's only block.",
      "figure.showSlideLabels": "Show slide labels",
      "figure.focusPoint": "Image focal point",
      "figure.focusX": "Horizontal focus (%)",
      "figure.focusY": "Vertical focus (%)",
      "figure.imageZoom": "Image magnification",
      "figure.focusDrag": "Drag on the preview to adjust focus; use the number fields for precision.",
      "figure.sourceLabel": "Source",
      "figure.sourceHelp": "Optional. E.g.: IBGE, 2024.",
      "figure.altLabel": "Alternative description",
      "figure.altHelp": "Leave empty for a decorative image.",
      "figure.noResults": "No tools found.",
      "figure.compare":
        "Viewing the original · return to the edited image to continue.",
      "figure.history": "{count} undo actions",
      "figure.sampling": "Processing…",
      "figure.editable": "Editable pixels and annotations",
      "figure.canvas": "Image editing area",
      "figure.fitMode": "Image fit on slide",
      "figure.cover": "Fill the frame",
      "figure.contain": "Contain entire image",
      "figure.alignX": "Horizontal alignment",
      "figure.alignY": "Vertical alignment",
      "figure.alignLeft": "Left",
      "figure.alignCenter": "Center",
      "figure.alignRight": "Right",
      "figure.alignTop": "Top",
      "figure.alignBottom": "Bottom",
    },
  };
  Object.assign(messages.pt, {
    "figure.background.help":
      "Remova com IA ou refine a máscara por cor, pincel e varinha.",
    "figure.backgroundAI": "Remover com IA",
    "figure.backgroundColor": "Por cor",
    "figure.backgroundMethods": "Método de remoção de fundo",
    "figure.backgroundFull":
      "O editor permite combinar várias cores, ajustar tolerâncias, apagar e restaurar regiões, comparar a máscara e baixar PNG.",
    "figure.backgroundSaved": "{count} cores preservadas para reeditar.",
    "figure.backgroundLoading": "Abrindo editor de remoção de fundo…",
    "figure.perspectiveEditor": "Abrir corretor de perspectiva",
    "figure.curves": "Extrair curvas",
    "figure.curves.help":
      "Converte o gráfico da imagem em curvas interativas (Plotly) com IA.",
    "figure.curvesRun": "Extrair curvas (IA → Plotly)",
    "figure.curvesBusy": "Extraindo curvas…",
    "figure.perspectiveRotate": "Girar 90°",
    "figure.originalStage": "Original",
    "figure.resultStage": "Resultado",
    "figure.perspectiveFull":
      "Arraste os quatro pontos numerados (1–4) na imagem original à esquerda e veja o resultado corrigido ao vivo à direita, ou abra a janela dedicada.",
    "figure.perspectiveLoading": "Abrindo corretor de perspectiva…",
    "figure.annotateEditor": "Abrir editor de anotações",
    "figure.annotateFull":
      "A janela dedicada oferece rótulos com caixa, linha neon, destaque circular, balão tooltip e formas geométricas.",
    "figure.annotateLoading": "Abrindo editor de anotações…",
    "figure.pill": "Caixa de rótulo",
    "figure.glow": "Linha neon",
    "figure.focus": "Destaque circular",
    "figure.tooltip": "Tooltip",
  });
  Object.assign(messages.en, {
    "figure.background.help":
      "Remove with AI or refine the mask by color, brush and wand.",
    "figure.backgroundAI": "Remove with AI",
    "figure.backgroundColor": "By color",
    "figure.backgroundMethods": "Background removal method",
    "figure.backgroundFull":
      "Combine multiple colors, adjust tolerances, erase and restore regions, inspect the mask and download PNG.",
    "figure.backgroundSaved": "{count} colors preserved for re-editing.",
    "figure.backgroundLoading": "Opening the background removal editor…",
    "figure.perspectiveEditor": "Open perspective corrector",
    "figure.curves": "Extract curves",
    "figure.curves.help":
      "Turns the chart in the image into interactive curves (Plotly) with AI.",
    "figure.curvesRun": "Extract curves (AI → Plotly)",
    "figure.curvesBusy": "Extracting curves…",
    "figure.perspectiveRotate": "Rotate 90°",
    "figure.originalStage": "Original",
    "figure.resultStage": "Result",
    "figure.perspectiveFull":
      "Drag the four numbered points (1–4) on the original image on the left and inspect the live corrected result on the right, or open the dedicated window.",
    "figure.perspectiveLoading": "Opening the perspective corrector…",
    "figure.annotateEditor": "Open annotations editor",
    "figure.annotateFull":
      "The dedicated window offers callout boxes, pointer lines, circle highlights, tooltips and geometric shapes.",
    "figure.annotateLoading": "Opening the annotations editor…",
    "figure.pill": "Callout box",
    "figure.glow": "Pointer line",
    "figure.focus": "Circle callout",
    "figure.tooltip": "Tooltip",
  });
  function registerMessages() {
    for (const [locale, entries] of Object.entries(messages))
      window.NuwellI18n?.register(locale, entries);
  }
  registerMessages();
  const t = (key, params = {}) => {
    if (window.NuwellI18n)
      return window.NuwellI18n.t(key, params, messages.pt[key] || key);
    return (messages.pt[key] || key).replace(/\{(\w+)\}/g, (_, name) =>
      String(params[name] ?? ""),
    );
  };
  const esc = (value) =>
    String(value ?? "").replace(
      /[&<>"']/g,
      (char) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[char],
    );
  const accent = () => window.NuwellStudioColors?.accent() || "#256779";
  const tools = [
    ["replace", "image", "M4 4h16v16H4zM12 8v8M8 12h8"],
    ["crop", "image", "M7 3v14h14M3 7h14v14"],
    ["background", "image", "M4 4h16v16H4zM4 16 16 4"],
    ["perspective", "image", "m4 6 15-3 1 17-16-3V6Z"],
    ["loupe", "detail", "M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12ZM15 15l6 6"],
    ["annotate", "detail", "M4 20 20 4M10 4h10v10"],
    ["adjust", "detail", "M4 6h16M4 12h16M4 18h16M8 4v4M16 10v4M10 16v4"],
    ["curves", "detail", "M4 4v16h16M7 15c3-7 5-7 7-3s4 3 6-4"],
    ["align", "image", "M4 3v18M8 8h12M8 16h8"],
    ["caption", "access", "M4 5h16M12 5v15M8 20h8"],
  ];
  // "Extrair curvas" só existe quando o host oferece a extração (figura com imagem).
  const availableTools = () =>
    tools.filter(([key]) => key !== "curves" || typeof hostOptions?.onExtractCurves === "function");
  let curvesState = { busy: false, text: "", error: "" };
  const dialog = document.createElement("dialog");
  dialog.className = "block-studio block-studio--figure";
  document.body.append(dialog);
  // Diagnóstico (mesmo formato de src/lib/block-studio/figura/registro.ts): uma linha
  // "[figura] …" por etapa, para o usuário copiar do console.
  const registrar = (etapa, dados) => {
    const hora = new Date().toISOString().slice(11, 23);
    console.info(`[figura] ${hora} runtime: ${etapa}${dados ? ` ${JSON.stringify(dados)}` : ""}`);
  };
  let fechandoPeloRuntime = false;
  // O evento "close" chega numa tarefa depois de dialog.close(): a marca é consumida aqui.
  dialog.addEventListener("close", () => {
    if (fechandoPeloRuntime) {
      fechandoPeloRuntime = false;
      return;
    }
    registrar("ATENÇÃO: a janela fechou por fora do botão Fechar/Aplicar");
  });
  registrar("script executado");
  const saved = new WeakMap();
  let engine,
    pixels,
    reference,
    originalPixels,
    model,
    contrastResult,
    figure,
    returnFocus,
    outputCanvas;
  let past = [],
    future = [],
    active = "crop";
  let rectangle = { x: 0.08, y: 0.08, w: 0.84, h: 0.84 },
    corners = fullCorners(),
    ratio = 0,
    zoom = 100,
    compare = false;
  let selectedAnnotation = -1,
    selectedPin = -1,
    shape = "arrow",
    color = "var(--harmonia-annotation-0)",
    stroke = 4,
    textSize = 28,
    annotationText = "",
    pinZoom = 2,
    pinRadius = 0.12;
  let gesture = null,
    renderVersion = 0,
    openVersion = 0,
    busy = false,
    query = "",
    inputBefore = null;
  let lastStatus = { key: "figure.loading", params: {} },
    scheduled = false;
  let pickerOpen = false;
  let figureView = "block";
  let figureSlideClone = null;
  let figureSlideBlock = null;
  let hostOptions = null;
  const $ = (selector) => dialog.querySelector(selector);
  const imageFromSource = async (src) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.src = src;
    await image.decode();
    return image;
  };
  const pixelsBlob = (value) =>
    new Promise((resolve, reject) => {
      engine.canvasFromPixels(value).toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("export-failed"));
      }, "image/png");
    });
  const fullModel = () => ({
    brightness: 100,
    contrast: 100,
    saturation: 100,
    blur: 0,
    darkness: 0,
    pins: [],
    annotations: [],
    backgroundChromaEntries: [],
    caption: "",
    captionStyle: "sobreposta",
    source: "",
    alt: "",
    fit: "contain",
    alinhamento: "center",
    alinhamentoVertical: "",
    posicaoLegenda: "faixa",
    fundoLegenda: "padrao",
    contrasteAutomaticoLegenda: true,
    veuLegenda: 0.65,
    rotuloLegenda: false,
    sangria: false,
    rotulosSangria: false,
    focoImagem: { x: 0.5, y: 0.5 },
    ampliacaoImagem: 1,
    placeholder: false,
  });
  function fullCorners() {
    return [
      { x: 0.045, y: 0.045 },
      { x: 0.955, y: 0.045 },
      { x: 0.955, y: 0.955 },
      { x: 0.045, y: 0.955 },
    ];
  }
  function status(key, params = {}) {
    lastStatus = { key, params };
    const el = $(".block-studio-state");
    if (el) el.textContent = t(key, params);
  }
  function snapshot() {
    return {
      pixels: engine.clonePixels(pixels),
      reference: engine.clonePixels(reference),
      model: structuredClone(model),
    };
  }
  function remember(before) {
    past.push(before);
    if (past.length > 8) past.shift();
    future = [];
    syncHistory();
  }
  function restoreSnapshot(value) {
    pixels = engine.clonePixels(value.pixels);
    reference = engine.clonePixels(value.reference);
    model = structuredClone(value.model);
    selectedAnnotation = -1;
    selectedPin = -1;
    rectangle = { x: 0, y: 0, w: 1, h: 1 };
    corners = fullCorners();
  }
  function finishInput() {
    if (inputBefore) {
      remember(inputBefore);
      inputBefore = null;
    }
  }
  function syncHistory() {
    if (!$("[data-figure-undo]")) return;
    $("[data-figure-undo]").disabled = !past.length || busy || compare;
    $("[data-figure-redo]").disabled = !future.length || busy || compare;
    $(".block-studio-history").textContent = t("figure.history", {
      count: past.length,
    });
  }
  async function run(operation, key = "figure.changed") {
    if (busy || compare || !pixels) return;
    finishInput();
    const before = snapshot(),
      version = openVersion,
      isCurrent = () => version === openVersion && dialog.open;
    busy = true;
    status("figure.sampling");
    renderControls();
    try {
      await operation(isCurrent);
      if (isCurrent()) {
        remember(before);
        status(key);
      }
    } catch (error) {
      if (isCurrent()) {
        restoreSnapshot(before);
        if (error.message !== "invalid-quad") console.error(error);
        status(
          error.message === "invalid-quad"
            ? "figure.invalidQuad"
            : "figure.error",
        );
      }
    } finally {
      if (isCurrent()) {
        busy = false;
        renderControls();
        await draw();
        syncHistory();
      }
    }
  }
  function loadBackgroundEditor() {
    if (!backgroundModulePromise) {
      const styles = new Promise((resolve, reject) => {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = new URL("./editor.css", backgroundUrl).href;
        link.onload = resolve;
        link.onerror = () => {
          link.remove();
          reject(new Error("background-styles"));
        };
        document.head.append(link);
      });
      backgroundModulePromise = Promise.all([import(backgroundUrl), styles])
        .then(async ([module]) => {
          backgroundApi = await module.ensureImageBgRemoveRuntime();
          return backgroundApi;
        })
        .catch((error) => {
          backgroundModulePromise = null;
          throw error;
        });
    }
    return backgroundModulePromise;
  }
  async function openBackgroundEditor(
    initialTool = "chroma",
    initialAI = false,
  ) {
    if (!pixels || busy || compare || backgroundOpening) return;
    finishInput();
    const version = openVersion;
    backgroundOpening = true;
    status("figure.backgroundLoading");
    try {
      const target = new Image();
      target.dataset.lang = window.NuwellI18n?.getLocale() || "pt";
      target.src = engine.canvasFromPixels(pixels).toDataURL("image/png");
      const originalSrc = engine
        .canvasFromPixels(reference)
        .toDataURL("image/png");
      const api = await loadBackgroundEditor();
      if (version !== openVersion || !dialog.open) return;
      await api.openTarget(target, {
        originalSrc,
        chromaEntries: structuredClone(model.backgroundChromaEntries || []),
        initialTool,
        initialAI,
        onApply(dataUrl, entries) {
          if (target.src.startsWith("blob:")) URL.revokeObjectURL(target.src);
          if (version !== openVersion || !dialog.open) return;
          void run(async (isCurrent) => {
            const image = new Image();
            image.src = dataUrl;
            await image.decode();
            const next = await engine.rasterize(image);
            if (!isCurrent()) return;
            pixels = next;
            model.backgroundChromaEntries = structuredClone(entries);
          }, "figure.maskDone");
        },
      });
    } catch (error) {
      if (version === openVersion && dialog.open) {
        console.error(error);
        status("figure.error");
      }
    } finally {
      backgroundOpening = false;
    }
  }
  function loadPerspectiveEditor() {
    if (!perspectiveModulePromise) {
      const styles = new Promise((resolve, reject) => {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = new URL("./editor.css", perspectiveUrl).href;
        link.onload = resolve;
        link.onerror = () => {
          link.remove();
          reject(new Error("perspective-styles"));
        };
        document.head.append(link);
      });
      perspectiveModulePromise = Promise.all([import(perspectiveUrl), styles])
        .then(async ([module]) => {
          perspectiveApi = await module.ensureImagePerspectiveRuntime();
          return perspectiveApi;
        })
        .catch((error) => {
          perspectiveModulePromise = null;
          throw error;
        });
    }
    return perspectiveModulePromise;
  }
  async function openPerspectiveEditor() {
    if (!pixels || busy || compare || perspectiveOpening) return;
    finishInput();
    const version = openVersion;
    perspectiveOpening = true;
    status("figure.perspectiveLoading");
    try {
      const target = new Image();
      target.dataset.lang = window.NuwellI18n?.getLocale() || "pt";
      target.src = engine.canvasFromPixels(pixels).toDataURL("image/png");
      const originalSrc = engine
        .canvasFromPixels(reference)
        .toDataURL("image/png");
      const api = await loadPerspectiveEditor();
      if (version !== openVersion || !dialog.open) return;
      await api.openTarget(
        target,
        (dataUrl, _quad, normalizedQuad) => {
          if (version !== openVersion || !dialog.open) return;
          void run(async (isCurrent) => {
            const image = new Image();
            image.src = dataUrl;
            await image.decode();
            const next = await engine.rasterize(image);
            if (!isCurrent()) return;
            pixels = next;
            reference = engine.clonePixels(next);
            model.annotations = [];
            model.pins = [];
            rectangle = { x: 0, y: 0, w: 1, h: 1 };
            corners = Array.isArray(normalizedQuad) && normalizedQuad.length === 4
              ? structuredClone(normalizedQuad)
              : fullCorners();
          }, "figure.changed");
        },
        {
          originalSrc,
          initialQuad: structuredClone(corners),
          onRestore() {
            if (version !== openVersion || !dialog.open) return;
            void run(async () => {
              pixels = engine.clonePixels(originalPixels);
              reference = engine.clonePixels(originalPixels);
              corners = fullCorners();
            }, "figure.restored");
          },
        },
      );
      status("figure.ready", { width: pixels.width, height: pixels.height });
    } catch (error) {
      if (version === openVersion && dialog.open) {
        console.error(error);
        status("figure.error");
      }
    } finally {
      perspectiveOpening = false;
    }
  }
  function loadAnnotatorEditor() {
    if (!annotatorModulePromise) {
      const styles = new Promise((resolve, reject) => {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = new URL("./editor.css", annotatorUrl).href;
        link.onload = resolve;
        link.onerror = () => {
          link.remove();
          reject(new Error("annotator-styles"));
        };
        document.head.append(link);
      });
      annotatorModulePromise = Promise.all([import(annotatorUrl), styles])
        .then(async ([module]) => {
          annotatorApi = await module.ensureImageAnnotatorRuntime();
          return annotatorApi;
        })
        .catch((error) => {
          annotatorModulePromise = null;
          throw error;
        });
    }
    return annotatorModulePromise;
  }
  async function openAnnotatorEditor(initialStyle = shape, initialTool = "select") {
    if (!pixels || busy || compare || annotatorOpening) return;
    finishInput();
    const version = openVersion;
    annotatorOpening = true;
    status("figure.annotateLoading");
    const before = snapshot();
    let changed = false;
    try {
      const baseCanvas = await engine.compose(pixels, {
        ...model,
        annotations: [],
      });
      const target = new Image();
      target.dataset.lang = window.NuwellI18n?.getLocale() || "pt";
      target.src = baseCanvas.toDataURL("image/png");
      const api = await loadAnnotatorEditor();
      if (version !== openVersion || !dialog.open) return;
      await api.openTarget(target, {
        initialStyle: initialStyle || "pill",
        initialTool,
        inlineTarget: $(".block-studio-body"),
        color,
        stroke,
        fontSize: textSize,
        annotations: structuredClone(model.annotations || []),
        onChange(nextAnnotations) {
          if (version !== openVersion || !dialog.open) return;
          if (!changed) { remember(before); changed = true; }
          model.annotations = structuredClone(nextAnnotations);
          selectedAnnotation = model.annotations.length - 1;
        },
        onClose() {
          if (version !== openVersion || !dialog.open) return;
          renderControls();
          scheduleDraw();
        },
        onApply(nextAnnotations) {
          if (version !== openVersion || !dialog.open) return;
          void run(async (isCurrent) => {
            if (!isCurrent()) return;
            model.annotations = structuredClone(nextAnnotations);
            selectedAnnotation = model.annotations.length - 1;
          }, "figure.changed");
        },
      });
      status("figure.ready", { width: pixels.width, height: pixels.height });
    } catch (error) {
      if (version === openVersion && dialog.open) {
        console.error(error);
        status("figure.error");
      }
    } finally {
      annotatorOpening = false;
    }
  }
  const toolKeywords = {
    crop: "recorte recortar cortar enquadrar enquadramento proporcao crop",
    background:
      "fundo remover remover fundo transparente transparencia cor background ia inteligencia artificial pincel varinha brush wand tolerance amostras tolerancia",
    caption:
      "legenda descricao alternativa texto acessibilidade enquadramento ajustar imagem inteira preencher caption tela cheia sangria",
    adjust: "luz cor brilho contraste saturacao desfoque",
    replace: "trocar substituir arquivo imagem",
    perspective: "perspectiva corrigir distorcao cantos",
    loupe: "lupa ampliar amplificacao zoom",
    annotate: "anotacao anotacoes desenhar seta forma texto",
    curves: "curvas grafico plotly extrair dados digitalizar ia",
    align: "alinhamento alinhar posicao esquerda direita centro cima baixo topo base align position",
  };
  const normalizeText = (value) =>
    String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();

  function renderShell() {
    dialog.setAttribute("aria-label", t("figure.title"));
    dialog.innerHTML = `<div class="block-studio-shell"><header class="block-studio-head"><div class="identity"><span class="type-symbol"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4zM7 9h4m-4 3h4m2-3h4m-4 3h4M7 16h10"/></svg></span><div><strong>${t("figure.title")}</strong><small>${t("figure.subtitle")}</small></div></div><button data-figure-compare aria-pressed="${compare}">${t(compare ? "figure.edited" : "figure.original")}</button><button class="block-studio-close" data-figure-close aria-label="${t("figure.close")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></header><div class="block-studio-body"><section class="block-studio-main"><header class="block-studio-figure-toolbar"><div class="view-switch block-studio-view-switch" role="group" data-figure-view-switch aria-label="${t("figure.viewSwitch")}"><button type="button" data-figure-view="block" aria-pressed="true">${t("figure.viewBlock")}</button><button type="button" data-figure-view="slide" aria-pressed="false">${t("figure.viewSlide")}</button></div><div class="block-studio-zoom"><button data-figure-zoom="-10" aria-label="${t("figure.zoomOut")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg></button><button data-figure-fit aria-label="${t("figure.fit")}" title="${t("figure.fit")}"><output>${zoom}%</output></button><button data-figure-zoom="10" aria-label="${t("figure.zoomIn")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M12 5v14"/></svg></button></div></header><div class="block-studio-slide-preview" data-figure-slide hidden></div><div class="block-studio-canvas"><div class="block-studio-stage-source"><header class="block-studio-stage-label"><span>${t("figure.originalStage")}</span><small data-figure-src-info></small></header><div class="block-studio-picture"><canvas class="block-studio-image-canvas" aria-label="${t("figure.canvas")}"></canvas><svg class="block-studio-paint" aria-label="${t("figure.canvas")}"></svg><div class="block-studio-caption-preview" data-figure-caption-preview aria-hidden="true" hidden></div></div></div><div class="block-studio-perspective-arrow" aria-hidden="true"><svg viewBox="0 0 24 24"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg></div><div class="block-studio-perspective-result"><header class="block-studio-stage-label"><span>${t("figure.resultStage")}</span><small data-figure-out-info></small></header><div class="block-studio-perspective-frame"><canvas class="block-studio-perspective-output" aria-label="${t("figure.resultStage")}"></canvas><div class="block-studio-perspective-empty" data-figure-perspective-empty hidden>${t("figure.invalidQuad")}</div></div></div></div><div class="block-studio-figure-meta"><span class="block-studio-dimensions"></span><span class="block-studio-history"></span></div></section><aside class="block-studio-side settings-panel" aria-label="${t("figure.tools")}"><div class="studio-picker" data-figure-picker><div class="studio-picker-bar"><button type="button" class="studio-picker-trigger" data-figure-picker-trigger aria-haspopup="listbox" aria-expanded="${pickerOpen}" aria-controls="figure-studio-picker-popover"><span class="studio-picker-crumb" data-figure-picker-crumb></span><span class="studio-picker-caret" aria-hidden="true">▾</span></button><button type="button" class="studio-picker-step" data-figure-step="-1" aria-label="${t("figure.prevSection")}" title="${t("figure.prevSection")}">‹</button><button type="button" class="studio-picker-step" data-figure-step="1" aria-label="${t("figure.nextSection")}" title="${t("figure.nextSection")}">›</button></div><div id="figure-studio-picker-popover" class="studio-picker-popover" data-figure-picker-popover ${pickerOpen ? "" : "hidden"}><label class="studio-picker-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg><input type="search" class="studio-search" data-figure-search value="${esc(query)}" placeholder="${t("figure.search")}" aria-label="${t("figure.search")}"></label><div class="studio-picker-groups" role="tablist" aria-orientation="vertical" aria-label="${t("figure.tools")}" data-figure-picker-groups></div></div></div><div class="block-studio-panel-content panel-content"><div class="studio-options-detail"><section id="figure-studio-tool-panel" class="tool studio-tool is-expanded" data-tool="${active}" data-active-tool="${active}"><header class="studio-section-heading figure-section-heading"><div class="figure-section-heading-top"><div class="figure-section-heading-copy"><span class="studio-section-eyebrow" data-figure-section-eyebrow></span><h3 data-figure-section-title></h3></div><div class="block-studio-figure-history"><button type="button" data-figure-undo aria-label="${t("figure.undo")}" title="${t("figure.undo")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4 3 9l5 5M3 9h11a6 6 0 0 1 0 12"/></svg></button><button type="button" data-figure-redo aria-label="${t("figure.redo")}" title="${t("figure.redo")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m16 4 5 5-5 5m5-5H10a6 6 0 0 0 0 12"/></svg></button></div></div><p class="block-studio-description" data-figure-section-help></p></header><div class="tool-content block-studio-controls studio-controls"></div></section></div></div></aside></div><footer class="block-studio-footer"><span class="block-studio-state" role="status" aria-live="polite">${t(lastStatus.key, lastStatus.params)}</span><button data-figure-restore>${t("figure.restore")}</button><button data-figure-download>${t("figure.download")}</button><button data-figure-close>${t("figure.cancel")}</button><button class="primary" data-figure-apply>${t("figure.apply")}</button></footer></div>`;
    renderPanel();
    renderControls();
    syncHistory();
    if (pixels) draw();
  }
  function setPickerOpen(next) {
    pickerOpen = Boolean(next);
    const trigger = $("[data-figure-picker-trigger]");
    const popover = $("[data-figure-picker-popover]");
    if (trigger) trigger.setAttribute("aria-expanded", String(pickerOpen));
    if (popover) popover.hidden = !pickerOpen;
    if (pickerOpen) {
      renderPickerGroups();
      requestAnimationFrame(() => $("[data-figure-search]")?.focus());
    }
  }
  function renderPickerGroups() {
    const groupsEl = $("[data-figure-picker-groups]");
    if (!groupsEl) return;
    const words = normalizeText(query.trim()).split(/\s+/).filter(Boolean);
    const visible = availableTools().filter(([key, group]) => {
      if (!words.length) return true;
      const haystack = normalizeText(
        `${t(`figure.${key}`)} ${t(`figure.group.${group}`)} ${t(`figure.${key}.help`)} ${toolKeywords[key] || ""} ${key}`,
      );
      return words.every((word) => haystack.includes(word));
    });
    const html = ["image", "detail", "access"]
      .map((group) => {
        const items = visible.filter(([, itemGroup]) => itemGroup === group);
        if (!items.length) return "";
        return `<div class="studio-picker-group"><span>${esc(t(`figure.group.${group}`))}</span>${items
          .map(([key, , path]) => {
            const isActive = active === key;
            const label = t(`figure.${key}`);
            return `<button type="button" role="tab" class="studio-picker-item studio-tab${isActive ? " is-active" : ""}" id="figure-studio-tab-${key}" aria-selected="${isActive}" aria-controls="figure-studio-tool-panel" data-figure-tool="${key}" data-studio-tab="${key}" title="${esc(label)}"><span class="studio-picker-item-label"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg><span>${esc(label)}</span></span>${isActive ? '<span class="studio-picker-check" aria-hidden="true">✓</span>' : ""}</button>`;
          })
          .join("")}</div>`;
      })
      .join("");
    groupsEl.innerHTML = html || `<p class="studio-picker-empty">${esc(t("figure.noResults"))}</p>`;
  }
  function renderPanel() {
    const activeTool = availableTools().find(([key]) => key === active) || tools[0];
    const [key, group] = activeTool;
    const groupLabel = t(`figure.group.${group}`);
    const toolLabel = t(`figure.${key}`);
    const crumb = $("[data-figure-picker-crumb]");
    if (crumb) {
      crumb.innerHTML = `<small>${esc(groupLabel)}</small><span class="studio-picker-sep" aria-hidden="true">›</span><strong>${esc(toolLabel)}</strong>`;
    }
    const trigger = $("[data-figure-picker-trigger]");
    const popover = $("[data-figure-picker-popover]");
    if (trigger) trigger.setAttribute("aria-expanded", String(pickerOpen));
    if (popover) popover.hidden = !pickerOpen;
    const section = $("#figure-studio-tool-panel");
    if (section) {
      section.dataset.tool = key;
      section.dataset.activeTool = key;
      section.setAttribute("aria-labelledby", `figure-studio-tab-${key}`);
    }
    const eyebrow = $("[data-figure-section-eyebrow]");
    if (eyebrow) eyebrow.textContent = groupLabel;
    const heading = $("[data-figure-section-title]");
    if (heading) heading.textContent = toolLabel;
    const help = $("[data-figure-section-help]");
    if (help) help.textContent = t(`figure.${key}.help`);
    renderPickerGroups();
  }
  const LAST_TOOL_KEY = "nuwell.figureStudio.lastTool";
  function lastToolKey() {
    try {
      const saved = localStorage.getItem(LAST_TOOL_KEY);
      if (saved && saved !== "replace" && availableTools().some(([key]) => key === saved)) return saved;
    } catch {}
    return "crop";
  }
  async function selectTool(nextTool) {
    finishInput();
    active = nextTool;
    try {
      localStorage.setItem(LAST_TOOL_KEY, nextTool);
    } catch {}
    selectedAnnotation = -1;
    selectedPin = -1;
    pickerOpen = false;
    query = "";
    const search = $("[data-figure-search]");
    if (search) search.value = "";
    renderPanel();
    renderControls();
    await draw();
  }
  async function stepTool(delta) {
    const list = availableTools();
    const currentIndex = list.findIndex(([key]) => key === active);
    const nextIndex = ((currentIndex < 0 ? 0 : currentIndex) + delta + list.length) % list.length;
    await selectTool(list[nextIndex][0]);
  }
  function range(key, value, min, max, step = 1, suffix = "") {
    return `<label class="block-studio-figure-field studio-control-field"><span>${t(`figure.${key}`)} <output>${value}${suffix}</output></span><input type="range" data-figure-value="${key}" value="${value}" min="${min}" max="${max}" step="${step}" aria-label="${t(`figure.${key}`)}"></label>`;
  }
  function swatches() {
    return window.NuwellStudioColors?.colorLine({
      kind: "annotation",
      value: color,
      label: t("figure.color"),
      inputAttrs: `data-figure-value="color"`,
      swatchClass: "studio-swatch block-studio-color",
      swatchAttrs: (_item, index) => `data-figure-color="var(--harmonia-annotation-${index})"`,
    }) || `<div class="studio-color-field studio-color-line"><label class="studio-color-custom studio-color-custom--trigger" style="--custom-color-preview:${accent()}"><input type="color" data-figure-value="color" value="${accent()}" aria-label="${t("figure.customColor")}"></label></div>`;
  }
  function renderControls() {
    const container = $(".block-studio-controls");
    if (!container) return;
    container.classList.add("studio-controls");
    if (!pixels) {
      container.innerHTML = `<p class="studio-control-note">${t(lastStatus.key, lastStatus.params)}</p>`;
      return;
    }
    const warning =
      model.annotations.length || model.pins.length
        ? `<p class="block-studio-figure-note">${t("figure.geometryWarning")}</p>`
        : "";
    let html = "";
    if (active === "replace")
      html = `<label class="block-studio-file"><input type="file" data-figure-file accept="image/png,image/jpeg,image/webp,image/avif"><span>${t("figure.choose")}</span></label><p class="block-studio-figure-note">${t("figure.fileHelp")}</p>`;
    if (active === "crop")
      html = `<div class="block-studio-figure-row studio-control-row"><label class="block-studio-figure-field studio-control-field">${t("figure.ratio")}<select data-figure-ratio><option value="0">${t("figure.free")}</option>${[
        [1, "1:1"],
        [16 / 9, "16:9"],
        [4 / 3, "4:3"],
        [pixels.width / pixels.height, `${pixels.width}:${pixels.height}`],
      ]
        .map(
          ([value, label]) =>
            `<option value="${value}" ${Number(ratio) === value ? "selected" : ""}>${label}</option>`,
        )
        .join("")}</select></label>${[
        ["x", "left"],
        ["y", "top"],
        ["w", "width"],
        ["h", "height"],
      ]
        .map(
          ([key, label]) =>
            `<label class="block-studio-figure-field studio-control-field">${t(`figure.${label}`)} %<input type="number" data-figure-crop="${key}" min="${key === "w" || key === "h" ? 1 : 0}" max="100" step="1" value="${Math.round(rectangle[key] * 100)}"></label>`,
        )
        .join(
          "",
        )}<div class="studio-control-actions"><button data-figure-reset-crop>${t("figure.resetSelection")}</button><button class="primary" data-figure-apply-crop>${t("figure.applyCrop")}</button></div></div>${warning}`;
    dialog.dataset.backgroundActive = String(active === "background");
    dialog.dataset.perspectivePreview = String(active === "perspective");
    if (active === "background")
      html = `<div class="block-studio-background-methods studio-control-actions" role="group" aria-label="${t("figure.backgroundMethods")}"><button type="button" class="primary" data-figure-background-ai>${t("figure.backgroundAI")}</button><button type="button" data-figure-background-editor data-figure-background-tool="chroma">${t("figure.backgroundColor")}</button><button type="button" data-figure-background-tool="brush">${t("figure.brush")}</button><button type="button" data-figure-background-tool="wand">${t("figure.wand")}</button></div><p class="block-studio-figure-note studio-control-note">${t("figure.backgroundFull")}</p>${model.backgroundChromaEntries?.length ? `<p class="block-studio-figure-note studio-control-note">${t("figure.backgroundSaved", { count: model.backgroundChromaEntries.length })}</p>` : ""}`;
    if (active === "perspective")
      html = `<div class="block-studio-background-methods studio-control-actions" role="group" aria-label="${t("figure.perspective")}"><button type="button" class="primary" data-figure-perspective-editor>${t("figure.perspectiveEditor")}</button><button type="button" data-figure-rotate-corners>${t("figure.perspectiveRotate")}</button><button type="button" data-figure-reset-corners>${t("figure.resetCorners")}</button><button type="button" class="primary" data-figure-apply-perspective>${t("figure.applyPerspective")}</button></div><p class="block-studio-figure-note studio-control-note">${t("figure.perspectiveFull")}</p><div class="block-studio-figure-row studio-control-row">${corners.map((point, index) => `<fieldset class="block-studio-figure-corner"><legend>${t("figure.corner", { number: index + 1 })}</legend>${["x", "y"].map((axis) => `<label class="studio-control-field">${axis.toUpperCase()} %<input type="number" data-figure-corner="${index},${axis}" min="0" max="100" value="${Math.round(point[axis] * 100)}"></label>`).join("")}</fieldset>`).join("")}</div>${warning}`;
    if (active === "annotate") {
      const annotation = model.annotations[selectedAnnotation];
      html = `<div class="block-studio-background-methods studio-control-actions" role="group" aria-label="${t("figure.annotate")}"><button type="button" class="primary" data-figure-annotate-editor>${t("figure.annotateEditor")}</button><button type="button" data-figure-annotate-style="pill">${t("figure.pill")}</button><button type="button" data-figure-annotate-style="glow">${t("figure.glow")}</button><button type="button" data-figure-annotate-style="focus">${t("figure.focus")}</button><button type="button" data-figure-annotate-style="tooltip">${t("figure.tooltip")}</button></div><p class="block-studio-figure-note studio-control-note">${t("figure.annotateFull")}</p><div class="block-studio-figure-row studio-control-row"><label class="block-studio-figure-field studio-control-field">${t("figure.annotationType")}<select data-figure-shape>${["arrow", "rect", "ellipse", "line", "text", "pill", "glow", "focus", "tooltip"].map((key) => `<option value="${key}" ${shape === key ? "selected" : ""}>${t(`figure.${key}`)}</option>`).join("")}</select></label>${swatches()}${range("stroke", annotation?.width || stroke, 1, 16, 1, " px")}${["text", "pill", "glow", "focus", "tooltip"].includes(shape) || ["text", "pill", "glow", "focus", "tooltip"].includes(annotation?.type) ? `${range("fontSize", annotation?.fontSize || textSize, 12, 80, 2, " px")}<label class="block-studio-figure-field studio-control-field">${t("figure.noteText")}<input type="text" data-figure-note value="${esc(annotation?.text ?? (annotationText || t("figure.note")))}"></label>` : ""}${annotation ? `<div class="studio-control-actions"><button data-figure-delete-annotation>${t("figure.delete")}</button></div>` : ""}</div><div class="block-studio-figure-object-list studio-control-actions">${model.annotations.length ? model.annotations.map((item, index) => `<button data-figure-select-annotation="${index}" aria-pressed="${index === selectedAnnotation}">${t("figure.annotation", { number: index + 1 })} · ${t(`figure.${item.type}`)}</button>`).join("") : `<p class="block-studio-figure-note studio-control-note">${t("figure.noAnnotations")}</p>`}</div>`;
    }
    if (active === "loupe") {
      const pin = model.pins[selectedPin];
      html = `<div class="block-studio-figure-row studio-control-row">${swatches()}${range("magnification", pin?.zoom || pinZoom, 1.2, 6, 0.2, "×")}${range("radius", Math.round((pin?.radiusFraction || pinRadius) * 100), 5, 25, 1, "%")}${range("darkness", model.darkness, 0, 75, 5, "%")}${pin ? `<div class="studio-control-actions"><button data-figure-delete-pin>${t("figure.delete")}</button></div>` : ""}</div><div class="block-studio-figure-object-list studio-control-actions">${model.pins.length ? model.pins.map((item, index) => `<button data-figure-select-pin="${index}" aria-pressed="${index === selectedPin}">${t("figure.loupeNumber", { number: item.id })}</button>`).join("") : `<p class="block-studio-figure-note studio-control-note">${t("figure.noLoupes")}</p>`}</div>`;
    }
    if (active === "curves")
      html = `<div class="studio-control-actions"><button type="button" class="primary" data-figure-extract-curves ${curvesState.busy ? "disabled" : ""}>${esc(curvesState.busy ? curvesState.text || t("figure.curvesBusy") : t("figure.curvesRun"))}</button></div>${curvesState.error ? `<p class="block-studio-figure-note studio-control-note" role="alert">${esc(curvesState.error)}</p>` : ""}`;
    if (active === "adjust")
      html = `<div class="block-studio-figure-row studio-control-row">${range("brightness", model.brightness, 20, 200, 5, "%")}${range("contrast", model.contrast, 20, 200, 5, "%")}${range("saturation", model.saturation, 0, 200, 5, "%")}${range("blur", model.blur, 0, 12, 0.5, " px")}<div class="studio-control-actions"><button data-figure-reset-adjust>${t("figure.resetAdjust")}</button></div></div>`;
    if (active === "align")
      html = `<div class="block-studio-figure-row studio-control-row">${[["alinhamento", "figure.alignX", [["left", "figure.alignLeft"], ["center", "figure.alignCenter"], ["right", "figure.alignRight"]]], ["alinhamentoVertical", "figure.alignY", [["top", "figure.alignTop"], ["center", "figure.alignCenter"], ["bottom", "figure.alignBottom"]]]].map(([field, label, options]) => `<fieldset class="studio-control-actions"><legend>${t(label)}</legend>${options.map(([value, key]) => `<button type="button" data-figure-align="${field}" value="${value}" class="${model[field] === value ? "primary" : ""}" aria-pressed="${model[field] === value}">${t(key)}</button>`).join("")}</fieldset>`).join("")}</div>`;
    if (active === "caption") {
      const fullscreenAllowed = hostOptions?.podeOcuparTela === true;
      const overlay = model.captionStyle === "sobreposta";
      const glass = model.fundoLegenda === "vidro";
      const contrast = contrastResult;
      const contrastChip = !glass ? "" : !contrast || contrast.razao == null
        ? `<span class="block-studio-contrast-chip" data-figure-contrast>${t("figure.contrastUnknown")}</span>`
        : `<span class="block-studio-contrast-chip" data-figure-contrast data-aa="${contrast.razao >= 4.5}">${t(contrast.razao >= 7 ? "figure.contrastAAA" : contrast.razao >= 4.5 ? "figure.contrastAA" : "figure.contrastLow", { ratio: contrast.razao.toFixed(2) })}</span>`;
      html = `<div class="block-studio-figure-row studio-control-row">
        <label class="block-studio-figure-field studio-control-field">${t("figure.captionStyle")}<select data-figure-caption-style>${[["nenhuma", "figure.captionNone"], ["sobreposta", "figure.captionOverlay"], ["academica", "figure.captionAcademic"], ["simples", "figure.captionSimple"]].map(([value, key]) => `<option value="${value}" ${model.captionStyle === value ? "selected" : ""}>${t(key)}</option>`).join("")}</select></label>
        <label class="block-studio-figure-field block-studio-figure-text-field studio-control-field">${t("figure.captionLabel")}<input type="text" data-figure-caption value="${esc(model.caption)}"></label>
        <label class="block-studio-figure-field block-studio-figure-text-field studio-control-field">${t("figure.sourceLabel")}<input type="text" data-figure-source value="${esc(model.source)}"><small>${t("figure.sourceHelp")}</small></label>
        <label class="block-studio-figure-field block-studio-figure-text-field studio-control-field">${t("figure.altLabel")}<textarea rows="2" data-figure-alt>${esc(model.alt)}</textarea><small>${t("figure.altHelp")}</small></label>
        ${overlay ? `<label class="block-studio-figure-field studio-control-field">${t("figure.captionPosition")}<select data-figure-model="posicaoLegenda">${[["faixa", "figure.positionBand"], ["inferior-esquerda", "figure.positionLowerLeft"], ["inferior-direita", "figure.positionLowerRight"], ["superior-esquerda", "figure.positionUpperLeft"], ["superior-direita", "figure.positionUpperRight"]].map(([value, key]) => `<option value="${value}" ${model.posicaoLegenda === value ? "selected" : ""}>${t(key)}</option>`).join("")}</select></label>
        <label class="block-studio-figure-field studio-control-field">${t("figure.captionBackground")}<select data-figure-model="fundoLegenda">${[["padrao", "figure.backgroundDefault"], ["vidro", "figure.backgroundGlass"], ["solido", "figure.backgroundSolid"], ["sombra", "figure.backgroundShadow"]].map(([value, key]) => `<option value="${value}" ${model.fundoLegenda === value ? "selected" : ""}>${t(key)}</option>`).join("")}</select></label>
        ${glass ? `<label class="block-studio-figure-toggle studio-control-check studio-control-switch"><span>${t("figure.autoContrast")}</span><input type="checkbox" class="studio-switch-input" data-figure-toggle="contrasteAutomaticoLegenda" ${model.contrasteAutomaticoLegenda !== false ? "checked" : ""}></label>${model.contrasteAutomaticoLegenda === false ? range("captionVeil", Math.round(Number(model.veuLegenda || 0) * 100), 0, 95, 1, "%") : ""}${contrastChip}` : ""}
        <label class="block-studio-figure-toggle studio-control-check studio-control-switch"><span>${t("figure.showFigureLabel")}</span><input type="checkbox" class="studio-switch-input" data-figure-toggle="rotuloLegenda" ${model.rotuloLegenda ? "checked" : ""}></label>` : ""}
        <label class="block-studio-figure-field studio-control-field">${t("figure.fitMode")}<select data-figure-fit-mode><option value="contain" ${model.fit === "contain" ? "selected" : ""}>${t("figure.contain")}</option><option value="cover" ${model.fit === "cover" ? "selected" : ""}>${t("figure.cover")}</option></select></label>
      </div>
      <section class="block-studio-fullscreen-settings" aria-labelledby="figure-fullscreen-heading"><h4 id="figure-fullscreen-heading">${t("figure.fullscreen")}</h4>
        <label class="block-studio-figure-toggle studio-control-check studio-control-switch"><span>${t("figure.fullscreen")}</span><input type="checkbox" class="studio-switch-input" data-figure-toggle="sangria" ${model.sangria ? "checked" : ""} ${fullscreenAllowed ? "" : "disabled"}></label>
        <p class="block-studio-figure-note">${fullscreenAllowed ? t("figure.fullscreenHelp") : t("figure.fullscreenDisabled")}</p>
        ${model.sangria && fullscreenAllowed ? `<label class="block-studio-figure-toggle studio-control-check studio-control-switch"><span>${t("figure.showSlideLabels")}</span><input type="checkbox" class="studio-switch-input" data-figure-toggle="rotulosSangria" ${model.rotulosSangria ? "checked" : ""}></label><fieldset class="block-studio-focus-controls"><legend>${t("figure.focusPoint")}</legend><p>${t("figure.focusDrag")}</p>${[["x", "figure.focusX"], ["y", "figure.focusY"]].map(([axis, label]) => `<label class="block-studio-figure-field studio-control-field">${t(label)}<input type="number" data-figure-focus="${axis}" min="0" max="100" step="1" value="${Math.round(Number(model.focoImagem?.[axis] ?? .5) * 100)}"></label>`).join("")}${range("imageZoom", Number(model.ampliacaoImagem || 1), 1, 3, .1, "×")}</fieldset>` : ""}
      </section>`;
    }
    container.innerHTML = html;
    container
      .querySelectorAll(".block-studio-figure-row")
      .forEach((row) => row.classList.add("studio-control-row"));
    container
      .querySelectorAll(".block-studio-figure-field")
      .forEach((field) => field.classList.add("studio-control-field"));
    container
      .querySelectorAll(".block-studio-figure-note")
      .forEach((note) => note.classList.add("studio-control-note"));
    if (busy || compare)
      container
        .querySelectorAll("button,input,select,textarea")
        .forEach((input) => {
          input.disabled = true;
        });
    syncHistory();
  }
  function scheduleDraw() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      draw();
    });
  }
  async function draw() {
    if (!pixels || !dialog.open) return;
    const version = ++renderVersion;
    try {
      const output = compare
        ? engine.canvasFromPixels(originalPixels)
        : await engine.compose(pixels, model);
      if (version !== renderVersion || !dialog.open) return;
      outputCanvas = output;
      const canvas = $(".block-studio-image-canvas");
      canvas.width = output.width;
      canvas.height = output.height;
      canvas.getContext("2d").drawImage(output, 0, 0);
      const picture = $(".block-studio-picture"),
        stage = $(".block-studio-canvas");
      const isSplit = active === "perspective" && !compare;
      const availableWidth = isSplit
        ? Math.max(120, (stage.clientWidth - 88) / 2)
        : Math.max(60, stage.clientWidth - 48);
      // Legenda abaixo da imagem (acadêmica, simples): a imagem encolhe para ela caber.
      syncBlockCaption(model);
      const preview = $("[data-figure-caption-preview]");
      const below = !isSplit && preview && !preview.hidden && ["academica", "simples"].includes(preview.dataset.legenda);
      const reserve = below ? preview.offsetHeight + 8 : 0;
      const availableHeight = isSplit
        ? Math.max(120, stage.clientHeight - 72)
        : Math.max(60, stage.clientHeight - 32 - reserve);
      picture.style.width = `${Math.max(60, Math.min(availableWidth, (availableHeight * output.width) / output.height))}px`;
      picture.style.aspectRatio = `${output.width}/${output.height}`;
      // A margem entra na centralização: imagem e legenda ficam centradas juntas.
      picture.style.marginBottom = reserve ? `${reserve}px` : "";
      picture.style.transform = `scale(${zoom / 100})`;
      const srcInfo = $("[data-figure-src-info]");
      if (srcInfo) srcInfo.textContent = `${output.width} × ${output.height} px`;
      $(".block-studio-dimensions").textContent = t("figure.dimensions", {
        width: output.width,
        height: output.height,
      });
      renderOverlay();
      if (figureView === "slide") syncFigureSlide(output);
    } catch (error) {
      console.error(error);
      status("figure.error");
    }
  }
  let perspectivePreviewVersion = 0;
  async function updatePerspectivePreview() {
    const outCanvas = $(".block-studio-perspective-output");
    const outInfo = $("[data-figure-out-info]");
    const emptyEl = $("[data-figure-perspective-empty]");
    const frame = $(".block-studio-perspective-frame");
    const stage = $(".block-studio-canvas");
    if (!outCanvas || !pixels || active !== "perspective") return;
    const currentVersion = ++perspectivePreviewVersion;
    try {
      const t0 = performance.now();
      const warped = await engine.perspectivePixels(pixels, corners);
      if (currentVersion !== perspectivePreviewVersion || active !== "perspective") return;
      outCanvas.width = warped.width;
      outCanvas.height = warped.height;
      outCanvas.getContext("2d").putImageData(warped, 0, 0);
      const availableWidth = Math.max(120, (stage.clientWidth - 88) / 2);
      const availableHeight = Math.max(120, stage.clientHeight - 72);
      const ratio = Math.min(availableWidth / warped.width, availableHeight / warped.height, 1);
      outCanvas.style.width = `${Math.max(60, Math.round(warped.width * ratio))}px`;
      outCanvas.style.height = `${Math.max(40, Math.round(warped.height * ratio))}px`;
      if (emptyEl) emptyEl.hidden = true;
      frame?.classList.remove("is-invalid");
      if (outInfo) {
        outInfo.textContent = `${warped.width} × ${warped.height} px · ${Math.round(performance.now() - t0)} ms`;
      }
    } catch {
      if (currentVersion !== perspectivePreviewVersion) return;
      outCanvas.width = 0;
      outCanvas.height = 0;
      if (emptyEl) emptyEl.hidden = false;
      frame?.classList.add("is-invalid");
      if (outInfo) outInfo.textContent = "";
    }
  }
  function renderOverlay() {
    const overlay = $(".block-studio-paint");
    if (!overlay || !pixels) return;
    dialog.dataset.perspectivePreview = String(active === "perspective" && !compare);
    overlay.setAttribute("viewBox", `0 0 ${pixels.width} ${pixels.height}`);
    overlay.style.pointerEvents = compare || busy ? "none" : "auto";
    overlay.innerHTML = "";
    if (compare) return;
    const w = pixels.width,
      h = pixels.height,
      unit = Math.max(w, h) / 900;
    if (active === "crop")
      overlay.innerHTML = `<path d="M0 0H${w}V${h}H0Z M${rectangle.x * w} ${rectangle.y * h}v${rectangle.h * h}h${rectangle.w * w}v-${rectangle.h * h}Z" fill="#0008" fill-rule="evenodd"/><rect x="${rectangle.x * w}" y="${rectangle.y * h}" width="${rectangle.w * w}" height="${rectangle.h * h}" fill="none" stroke="white" stroke-width="${2 * unit}" stroke-dasharray="${7 * unit} ${5 * unit}"/>`;
    if (active === "perspective") {
      const r = Math.max(12, Math.min(w, h) / 36);
      const lw = Math.max(2, w / 520);
      const edges = corners
        .map((point, index) => {
          const next = corners[(index + 1) % 4];
          return `<line x1="${point.x * w}" y1="${point.y * h}" x2="${next.x * w}" y2="${next.y * h}" stroke="#22d3ee" stroke-opacity="0.55" stroke-width="${lw}" stroke-dasharray="${lw * 3} ${lw * 3}"/>`;
        })
        .join("");
      overlay.innerHTML = `<polygon points="${corners.map((point) => `${point.x * w},${point.y * h}`).join(" ")}" fill="rgba(34,211,238,0.14)" stroke="#22d3ee" stroke-width="${lw}"/>${edges}${corners.map((point, index) => `<g><circle data-figure-handle="${index}" cx="${point.x * w}" cy="${point.y * h}" r="${r}" fill="white" stroke="#0e7490" stroke-width="${lw * 1.4}" tabindex="0" role="slider" aria-label="${t("figure.corner", { number: index + 1 })}" aria-valuetext="${Math.round(point.x * 100)}, ${Math.round(point.y * 100)}"/><text x="${point.x * w}" y="${point.y * h + 1}" text-anchor="middle" dominant-baseline="central" font-family="sans-serif" font-size="${Math.round(r * 1.05)}" font-weight="700" fill="#0b1620" pointer-events="none">${index + 1}</text></g>`).join("")}`;
      void updatePerspectivePreview();
    }
    if (active === "annotate")
      overlay.innerHTML = model.annotations
        .map((item, index) => {
          const x = item.x * w,
            y = item.y * h,
            aw = item.w * w,
            ah = item.h * h;
          return `<rect data-figure-annotation="${index}" x="${Math.min(x, x + aw) - 6 * unit}" y="${item.type === "text" ? y - (item.fontSize || 28) : Math.min(y, y + ah) - 6 * unit}" width="${Math.max(Math.abs(aw), item.type === "text" ? (item.text?.length || 3) * (item.fontSize || 28) * 0.6 : 8) + 12 * unit}" height="${Math.max(Math.abs(ah), item.type === "text" ? item.fontSize || 28 : 8) + 12 * unit}" fill="transparent" stroke="${index === selectedAnnotation ? accent() : "transparent"}" stroke-dasharray="${5 * unit} ${3 * unit}" stroke-width="${2 * unit}"/>`;
        })
        .join("");
    if (active === "loupe")
      overlay.innerHTML = model.pins
        .map(
          (pin, index) =>
            `<circle data-figure-pin="${index}" cx="${pin.x * w}" cy="${pin.y * h}" r="${pin.radiusFraction * w}" fill="transparent" stroke="${index === selectedPin ? "white" : "transparent"}" stroke-width="${2 * unit}" stroke-dasharray="${5 * unit} ${3 * unit}"/>`,
        )
        .join("");
  }
  function coordinates(event) {
    const box = $(".block-studio-image-canvas").getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)),
      y: Math.max(0, Math.min(1, (event.clientY - box.top) / box.height)),
    };
  }
  function setFigureView(value) {
    figureView = value === "slide" && figureSlideClone ? "slide" : "block";
    for (const button of dialog.querySelectorAll("[data-figure-view]"))
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.figureView === figureView),
      );
    const canvas = $(".block-studio-canvas");
    const slide = $("[data-figure-slide]");
    if (canvas) canvas.hidden = figureView === "slide";
    if (slide) {
      slide.hidden = figureView !== "slide";
      if (figureView === "slide") syncFigureSlide();
    }
    if (value === "slide" && !figureSlideClone) {
      figureView = "block";
      for (const button of dialog.querySelectorAll("[data-figure-view]"))
        button.setAttribute(
          "aria-pressed",
          String(button.dataset.figureView === "block"),
        );
      if (canvas) canvas.hidden = false;
      $("[data-figure-view-switch]")?.setAttribute("hidden", "");
    }
  }
  function buildFigureSlidePreview() {
    const frame = figure?.closest(".slide-frame, .deck-slide");
    const host = $("[data-figure-slide]");
    if (!frame || !host || figureSlideClone) return;
    const clone = frame.cloneNode(true);
    clone.classList.add("real-slide-preview");
    clone.querySelectorAll(".studio-open").forEach((node) => node.remove());
    const sourceList = [...frame.querySelector(".deck-content").children];
    const cloneList = [...clone.querySelector(".deck-content").children];
    const index = sourceList.indexOf(figure);
    figureSlideBlock = cloneList[index] || cloneList.find((el) => el.matches(".d-photo"));
    if (figureSlideBlock) {
      figureSlideBlock.dataset.blockPreviewActive = "";
      figureSlideBlock.querySelectorAll("script").forEach((s) => s.remove());
    }
    clone.querySelectorAll(".deck-content > *").forEach((el) => {
      if (el !== figureSlideBlock) el.dataset.blockPreviewDim = "";
    });
    figureSlideClone = clone;
    host.append(clone);
  }
  function syncFigureSlide(canvas = null) {
    if (!figureSlideBlock) return;
    const media = figureSlideBlock.querySelector(".figure-media");
    if (!media) return;
    try {
      const source =
        canvas ||
        outputCanvas ||
        (pixels ? engine.canvasFromPixels(pixels) : null);
      if (!source) return;
      const url = source.toDataURL("image/png");
      let img = media.querySelector("img[data-figure-slide-img]");
      if (!img) {
        media.replaceChildren();
        img = document.createElement("img");
        img.className = "coast-art";
        img.dataset.figureSlideImg = "";
        img.alt = model.alt || t("figure.title");
        img.style.cssText =
          "width:100%;height:100%;object-fit:contain;display:block";
        media.append(img);
      }
      img.src = url;
      const fullBleed = model.sangria === true && hostOptions?.podeOcuparTela === true;
      const slide = figureSlideClone?.matches?.(".deck-slide") ? figureSlideClone : figureSlideClone?.querySelector?.(".deck-slide");
      if (slide) {
        if (fullBleed) slide.dataset.sangria = figureSlideBlock.dataset.block || "figure";
        else delete slide.dataset.sangria;
        if (fullBleed && !model.rotulosSangria) slide.dataset.labelsHidden = "true";
        else delete slide.dataset.labelsHidden;
      }
      media.classList.toggle("figure-media--sangria", fullBleed);
      const fx = Number(model.focoImagem?.x ?? .5), fy = Number(model.focoImagem?.y ?? .5);
      img.style.objectFit = fullBleed ? "cover" : model.fit || "contain";
      img.style.objectPosition = fullBleed
        ? `${Math.round(fx * 100)}% ${Math.round(fy * 100)}%`
        : `${model.alinhamento || "center"} ${model.alinhamentoVertical || "center"}`;
      img.style.transform = `scale(${Number((fullBleed ? model.ampliacaoImagem : model.escalaImagem) || 1)})`;
      img.style.transformOrigin = fullBleed
        ? `${Math.round(fx * 100)}% ${Math.round(fy * 100)}%`
        : img.style.objectPosition;
      img.dataset.focusImage = "true";
    } catch {
      /* composição indisponível neste momento */
    }
    syncCaption(figureSlideBlock, model);
    syncBlockCaption(model);
  }
  /**
   * Prévia da legenda na vista "Bloco": a mesma legenda do slide (estilo, texto,
   * fonte), sobre a imagem ou logo abaixo dela. Só mostra; os cliques passam para a
   * imagem. "Sem legenda" e legenda vazia não desenham nada.
   */
  function syncBlockCaption(current) {
    const preview = dialog?.querySelector("[data-figure-caption-preview]");
    if (!preview) return;
    const style = current.captionStyle || "sobreposta";
    const text = String(current.caption || "").trim();
    const source = String(current.source || "").trim();
    preview.dataset.legenda = style;
    preview.dataset.posicao = current.posicaoLegenda || "faixa";
    preview.dataset.fundo = current.fundoLegenda || "padrao";
    preview.dataset.rotulo = String(current.rotuloLegenda === true);
    preview.style.setProperty("--legenda-veu", String(Number(current.veuLegenda ?? .65)));
    preview.hidden = style === "nenhuma" || (!text && !source);
    if (preview.hidden) return;
    const label = style === "academica" || style === "sobreposta" && current.rotuloLegenda === true
      ? `<span class="block-studio-caption-label">${esc(figure?.querySelector("[data-legenda-rotulo]")?.textContent?.trim() || "Figura")}</span>`
      : "";
    preview.innerHTML = `${label}${text ? `<span class="block-studio-caption-text">${esc(text)}</span>` : ""}${source ? `<span class="block-studio-caption-source"><strong>${esc(t("figure.sourceLabel"))}:</strong> ${esc(source)}</span>` : ""}`;
    if (current.fundoLegenda === "vidro" && outputCanvas && hostOptions?.calcularContrasteLegenda) {
      let sourceImage = preview.parentElement.querySelector("img[data-figure-contrast-source]");
      if (!sourceImage) {
        sourceImage = document.createElement("img");
        sourceImage.dataset.figureContrastSource = "true";
        sourceImage.alt = "";
        sourceImage.setAttribute("aria-hidden", "true");
        preview.parentElement.append(sourceImage);
      }
      sourceImage.onload = () => {
        atualizarContraste(preview, current);
      };
      sourceImage.src = outputCanvas.toDataURL("image/png");
    }
  }
  /** Leva estilo, legenda e fonte do modelo para a figura do slide (prévia ou alvo). */
  function syncCaption(target, current) {
    const caption = target?.querySelector("figcaption");
    if (!caption) return;
    target.dataset.legenda = current.captionStyle || "sobreposta";
    target.dataset.posicaoLegenda = current.posicaoLegenda || "faixa";
    target.dataset.fundoLegenda = current.fundoLegenda || "padrao";
    target.dataset.rotuloLegenda = String(current.rotuloLegenda === true);
    const text = caption.querySelector("[data-legenda-texto]");
    if (!text) {
      if (current.caption != null) caption.textContent = current.caption;
      return;
    }
    const source = caption.querySelector("[data-legenda-fonte]");
    const sourceText = caption.querySelector("[data-legenda-fonte-texto]");
    text.textContent = current.caption || "";
    text.hidden = !String(current.caption || "").trim();
    if (sourceText) sourceText.textContent = current.source || "";
    if (source) source.hidden = !String(current.source || "").trim();
    const label = caption.querySelector("[data-legenda-rotulo]");
    if (label) label.hidden = current.captionStyle === "sobreposta" && current.rotuloLegenda !== true;
    caption.hidden = text.hidden && (!source || source.hidden);
    if (current.fundoLegenda !== "vidro") {
      caption.style.removeProperty("--legenda-veu");
      delete caption.dataset.contraste;
      delete caption.dataset.semAmostra;
    } else if (target === figureSlideBlock) {
      const image = target.querySelector("img[data-figure-slide-img]");
      if (image) {
        image.onload = () => atualizarContraste(caption, current);
        if (image.complete) atualizarContraste(caption, current);
      }
    }
  }

  function atualizarContraste(legenda, current) {
    const contrast = hostOptions?.calcularContrasteLegenda?.(legenda, current);
    if (!contrast) return;
    contrastResult = contrast;
    legenda.style.setProperty("--legenda-veu", String(contrast.veu));
    legenda.dataset.semAmostra = String(contrast.semAmostra);
    if (contrast.razao == null) delete legenda.dataset.contraste;
    else legenda.dataset.contraste = Number(contrast.razao).toFixed(2);
    const chip = $("[data-figure-contrast]");
    if (chip && active === "caption") chip.textContent = contrast.razao == null ? t("figure.contrastUnknown") : t(contrast.razao >= 7 ? "figure.contrastAAA" : contrast.razao >= 4.5 ? "figure.contrastAA" : "figure.contrastLow", { ratio: Number(contrast.razao).toFixed(2) });
  }

  async function open(origin = null, options = {}) {
    registerMessages();
    hostOptions = options || {};
    returnFocus =
      origin instanceof HTMLElement ? origin : document.activeElement;
    figure =
      returnFocus?.closest?.(".d-photo") || document.querySelector(".d-photo");
    registrar("abrir", {
      origemEhFigura: Boolean(returnFocus?.closest?.(".d-photo")),
      achouFigura: Boolean(figure),
      janelaJaAberta: dialog.open,
      janelaNoDocumento: dialog.isConnected,
    });
    if (!figure) {
      registrar("ERRO: nenhuma figura (.d-photo) na página; nada a abrir");
      return;
    }
    const version = ++openVersion;
    query = "";
    curvesState = { busy: false, text: "", error: "" };
    active = lastToolKey();
    pickerOpen = false;
    zoom = 100;
    compare = false;
    pixels = null;
    past = [];
    future = [];
    selectedAnnotation = -1;
    selectedPin = -1;
    busy = true;
    model = fullModel();
    contrastResult = null;
    lastStatus = { key: "figure.loading", params: {} };
    renderShell();
    try {
      if (!dialog.isConnected) document.body.append(dialog);
      if (!dialog.open) dialog.showModal();
    } catch (error) {
      registrar("ERRO no showModal", { erro: String(error) });
      throw error;
    }
    registrar("janela aberta", { versao: version });
    figureSlideClone = figureSlideBlock = null;
    figureView = "block";
    buildFigureSlidePreview();
    setFigureView("block");
    $("[data-figure-close]").focus();
    try {
      engine = await import(moduleUrl);
      const savedState = saved.get(figure);
      if (
        savedState &&
        figure.querySelector(".coast-art")?.src === savedState.url
      ) {
        restoreSnapshot(savedState.current);
        originalPixels = engine.clonePixels(savedState.original);
      } else {
        const source =
          figure.querySelector(".figure-media .coast-art") ||
          figure.querySelector(".coast-art") ||
          figure.querySelector(".figure-media svg");
        registrar("lendo a imagem", {
          tipo: source ? (source.matches("[data-figure-placeholder]") ? "quadro vazio" : source.tagName.toLowerCase()) : "nenhuma",
          src: source?.getAttribute?.("src")?.slice(0, 120) ?? null,
          carregada: source instanceof HTMLImageElement ? source.complete && source.naturalWidth > 0 : null,
          pixelsSalvos: Boolean(hostOptions.pixelsSrc),
        });
        if (!source) throw new Error("missing-image");
        pixels = await engine.rasterize(
          hostOptions.pixelsSrc ? await imageFromSource(hostOptions.pixelsSrc) : source,
        );
        reference = hostOptions.referenceSrc
          ? await engine.rasterize(await imageFromSource(hostOptions.referenceSrc))
          : engine.clonePixels(pixels);
        originalPixels = hostOptions.originalSrc
          ? await engine.rasterize(await imageFromSource(hostOptions.originalSrc))
          : engine.clonePixels(reference);
        model.caption =
          hostOptions.model?.caption ??
          (figure.querySelector("[data-legenda-texto]") || figure.querySelector("figcaption"))?.textContent?.trim() ??
          "";
        model.alt = hostOptions.model?.alt ?? source.getAttribute("alt") ?? source.getAttribute("aria-label") ?? "";
        model.captionStyle = figure.dataset.legenda || "sobreposta";
        model.source = figure.querySelector("[data-legenda-fonte-texto]")?.textContent?.trim() ?? "";
        model = { ...model, ...(hostOptions.model || {}) };
        // Figura sem imagem: parte do quadro "Substituir imagem". Até trocar o arquivo,
        // aplicar só leva a legenda (o quadro não vira imagem do projeto).
        model.placeholder = source.matches?.("[data-figure-placeholder]") === true;
      }
      if (hostOptions.initialTool) active = hostOptions.initialTool;
      else if (model.placeholder) active = "replace";
      if (active === "replace") renderPanel();
      if (version !== openVersion || !dialog.open) {
        registrar("carregamento descartado (a janela fechou ou outra abertura começou)", { versao: version, atual: openVersion, janelaAberta: dialog.open });
        return;
      }
      registrar("pronto", { largura: pixels.width, altura: pixels.height });
      busy = false;
      rectangle = { x: 0.08, y: 0.08, w: 0.84, h: 0.84 };
      corners = fullCorners();
      color = "var(--harmonia-annotation-0)";
      ratio = 0;
      status("figure.ready", { width: pixels.width, height: pixels.height });
      renderControls();
      await draw();
    } catch (error) {
      registrar("ERRO ao carregar a imagem", { erro: String(error?.message ?? error), versao: version, atual: openVersion });
      if (version !== openVersion) return;
      busy = false;
      console.error(error);
      status("figure.loadError");
      renderControls();
    }
  }
  function close(reason = "cancel") {
    backgroundApi?.close();
    perspectiveApi?.close();
    annotatorApi?.close();
    pickerOpen = false;
    ++openVersion;
    ++renderVersion;
    finishInput();
    gesture = null;
    busy = false;
    registrar("fechar", { motivo: reason });
    fechandoPeloRuntime = dialog.open;
    dialog.close();
    pixels = null;
    reference = null;
    originalPixels = null;
    outputCanvas = null;
    past = [];
    future = [];
    returnFocus?.focus();
    const closedOptions = hostOptions;
    hostOptions = null;
    closedOptions?.onClose?.(reason);
  }
  window.openBlockStudio = open;
  async function applyPerspectiveCorners() {
    await run(async (isCurrent) => {
      const source = pixels,
        sourceReference = reference,
        quad = structuredClone(corners);
      const next = await engine.perspectivePixels(source, quad);
      const nextReference = await engine.perspectivePixels(
        sourceReference,
        quad,
      );
      if (!isCurrent()) return;
      pixels = next;
      reference = nextReference;
      model.annotations = [];
      model.pins = [];
      rectangle = { x: 0, y: 0, w: 1, h: 1 };
      corners = fullCorners();
    });
  }
  function cornersMoved() {
    const base = fullCorners();
    return corners.some(
      (c, i) => Math.abs(c.x - base[i].x) > 1e-6 || Math.abs(c.y - base[i].y) > 1e-6,
    );
  }
  async function exportImage(apply) {
    if (!pixels || busy) return;
    finishInput();
    // Os cantos arrastados só valem depois de "Aplicar correção"; ao aplicar o estúdio sem
    // esse passo a edição se perdia. Confirma a perspectiva pendente antes de exportar.
    if (active === "perspective" && !compare && cornersMoved()) {
      await applyPerspectiveCorners();
      if (cornersMoved() || !pixels) return;
    }
    const version = openVersion,
      current = snapshot(),
      original = engine.clonePixels(originalPixels),
      targetFigure = figure;
    busy = true;
    status("figure.sampling");
    renderControls();
    syncHistory();
    try {
      const output = await engine.compose(current.pixels, current.model),
        blob = await new Promise((resolve) =>
          output.toBlob(resolve, "image/png"),
        );
      if (!blob) throw new Error("export-failed");
      if (version !== openVersion || !dialog.open) return;
      if (apply && hostOptions?.onApply) {
        await hostOptions.onApply({
          resultado: blob,
          pixels: await pixelsBlob(current.pixels),
          referencia: await pixelsBlob(current.reference),
          original: await pixelsBlob(original),
          modelo: structuredClone(current.model),
        });
        if (version !== openVersion || !dialog.open) return;
        close("apply");
        return;
      }
      const url = URL.createObjectURL(blob);
      if (apply) {
        const old = saved.get(targetFigure),
          image = document.createElement("img");
        image.className = "coast-art";
        image.src = url;
        image.alt = current.model.alt;
        image.style.objectFit = current.model.fit;
        const media = targetFigure.querySelector(".figure-media");
        if (!media) {
          URL.revokeObjectURL(url);
          throw new Error("missing-media");
        }
        media.replaceChildren(image);
        syncCaption(targetFigure, current.model);
        saved.set(targetFigure, { original, current, url });
        if (old?.url) URL.revokeObjectURL(old.url);
        const toast = document.querySelector("#toast");
        if (toast) {
          toast.textContent = t("figure.applied");
          toast.classList.add("show");
          setTimeout(() => toast.classList.remove("show"), 2500);
        }
        close("apply");
      } else {
        const link = document.createElement("a");
        link.href = url;
        link.download = "nuwell-image.png";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        status("figure.downloaded");
      }
    } catch (error) {
      if (version === openVersion) {
        console.error(error);
        status("figure.error");
      }
    } finally {
      if (version === openVersion) {
        busy = false;
        renderControls();
        syncHistory();
      }
    }
  }
  function clampPin(pin) {
    // Mantém círculo, borda e rótulo dentro da imagem na prévia e no PNG.
    pin.radiusFraction = Math.min(
      pin.radiusFraction,
      (0.4 * pixels.height) / pixels.width,
    );
    const rx = pin.radiusFraction * 1.06,
      ry = ((pin.radiusFraction * pixels.width) / pixels.height) * 1.2;
    pin.x = Math.max(rx, Math.min(1 - rx, pin.x));
    pin.y = Math.max(ry, Math.min(1 - ry, pin.y));
  }
  function updateValue(key, value) {
    const annotation = model.annotations[selectedAnnotation],
      pin = model.pins[selectedPin];
    if (!inputBefore) inputBefore = snapshot();
    if (key === "color") {
      color = value;
      if (active === "annotate" && annotation) annotation.color = value;
      if (active === "loupe" && pin) pin.color = value;
    } else if (key === "stroke") {
      stroke = value;
      if (annotation) annotation.width = value;
    } else if (key === "fontSize") {
      textSize = value;
      if (annotation) annotation.fontSize = value;
    } else if (key === "magnification") {
      pinZoom = value;
      if (pin) pin.zoom = value;
    } else if (key === "radius") {
      pinRadius = value / 100;
      if (pin) {
        pin.radiusFraction = pinRadius;
        clampPin(pin);
      }
    } else if (key === "captionVeil") model.veuLegenda = Math.max(0, Math.min(.95, value / 100));
    else if (key === "imageZoom") model.ampliacaoImagem = Math.max(1, Math.min(3, value));
    else model[key] = value;
    scheduleDraw();
  }
  dialog.addEventListener("input", (event) => {
    const input = event.target;
    if (!pixels && !input.matches("[data-figure-search]")) return;
    if (input.matches("[data-figure-search]")) {
      query = input.value;
      renderPickerGroups();
      return;
    }
    if (input.dataset.figureValue) {
      updateValue(
        input.dataset.figureValue,
        input.type === "color"
          ? input.dataset.cssColor || input.value
          : Number(input.value),
      );
      const output = input.closest("label")?.querySelector("output");
      if (output) output.textContent = input.value;
    }
    if (input.dataset.figureFocus) {
      if (!inputBefore) inputBefore = snapshot();
      model.focoImagem ||= { x: .5, y: .5 };
      model.focoImagem[input.dataset.figureFocus] = Math.max(0, Math.min(1, Number(input.value) / 100));
      scheduleDraw();
    }
    if (
      input.matches(
        "[data-figure-caption],[data-figure-source],[data-figure-alt],[data-figure-note]",
      )
    ) {
      if (!inputBefore) inputBefore = snapshot();
      if (input.matches("[data-figure-caption]")) model.caption = input.value;
      if (input.matches("[data-figure-source]")) model.source = input.value;
      if (input.matches("[data-figure-alt]")) model.alt = input.value;
      if (input.matches("[data-figure-note]")) {
        annotationText = input.value;
        if (model.annotations[selectedAnnotation])
          model.annotations[selectedAnnotation].text = input.value;
      }
      scheduleDraw();
    }
    if (input.dataset.figureCrop) {
      rectangle[input.dataset.figureCrop] = Math.max(
        input.dataset.figureCrop === "w" || input.dataset.figureCrop === "h"
          ? 0.01
          : 0,
        Math.min(1, Number(input.value) / 100),
      );
      rectangle.w = Math.min(rectangle.w, 1 - rectangle.x);
      rectangle.h = Math.min(rectangle.h, 1 - rectangle.y);
      renderOverlay();
    }
    if (input.dataset.figureCorner) {
      const [index, axis] = input.dataset.figureCorner.split(",");
      corners[Number(index)][axis] = Math.max(
        0,
        Math.min(1, Number(input.value) / 100),
      );
      renderOverlay();
    }
  });
  dialog.addEventListener("change", async (event) => {
    const input = event.target;
    finishInput();
    if (input.matches("[data-figure-file]")) {
      const file = input.files?.[0];
      if (!file) return;
      if (
        !["image/png", "image/jpeg", "image/webp", "image/avif"].includes(
          file.type,
        ) ||
        file.size > 20 * 1024 * 1024
      ) {
        status("figure.fileError");
        return;
      }
      await run(async (isCurrent) => {
        const next = await engine.rasterize(file);
        if (!isCurrent()) return;
        pixels = next;
        reference = engine.clonePixels(next);
        model.placeholder = false;
        model.annotations = [];
        model.pins = [];
        model.backgroundChromaEntries = [];
        rectangle = { x: 0, y: 0, w: 1, h: 1 };
        corners = fullCorners();
      });
    }

    if (input.matches("[data-figure-ratio]")) {
      ratio = Number(input.value);
    }
    if (input.matches("[data-figure-shape]")) {
      shape = input.value;
      selectedAnnotation = -1;
      renderControls();
      renderOverlay();
    }
    if (input.matches("[data-figure-fit-mode]")) {
      const before = snapshot();
      model.fit = input.value;
      remember(before);
    }
    if (input.matches("[data-figure-caption-style]")) {
      const before = snapshot();
      model.captionStyle = input.value;
      remember(before);
      scheduleDraw();
    }
    if (input.matches("[data-figure-model]")) {
      const before = snapshot();
      model[input.dataset.figureModel] = input.value;
      if (input.dataset.figureModel === "fundoLegenda" && input.value !== "vidro") model.contrasteAutomaticoLegenda = true;
      remember(before);
      renderControls();
      scheduleDraw();
    }
    if (input.matches("[data-figure-toggle]")) {
      const before = snapshot();
      model[input.dataset.figureToggle] = input.checked;
      remember(before);
      renderControls();
      if (input.dataset.figureToggle === "sangria" && input.checked) setFigureView("slide");
      scheduleDraw();
    }
  });
  let focusPointer = null;
  dialog.addEventListener("pointerdown", (event) => {
    if (pickerOpen && !event.target.closest?.("[data-figure-picker]")) {
      setPickerOpen(false);
    }
    const image = event.target.closest?.("img[data-focus-image]");
    if (!image || figureView !== "slide" || !model.sangria || !hostOptions?.podeOcuparTela || event.button !== 0) return;
    finishInput();
    inputBefore = snapshot();
    focusPointer = event.pointerId;
    image.setPointerCapture?.(event.pointerId);
    setImageFocus(event, image);
    event.preventDefault();
  });
  dialog.addEventListener("pointermove", (event) => {
    if (focusPointer !== event.pointerId) return;
    const image = event.target.closest?.("img[data-focus-image]") || figureSlideBlock?.querySelector("img[data-focus-image]");
    if (image) setImageFocus(event, image);
  });
  const finishFocusPointer = (event) => {
    if (focusPointer !== event.pointerId) return;
    focusPointer = null;
    finishInput();
  };
  dialog.addEventListener("pointerup", finishFocusPointer);
  dialog.addEventListener("pointercancel", finishFocusPointer);
  function setImageFocus(event, image) {
    const box = image.getBoundingClientRect();
    if (!box.width || !box.height) return;
    model.focoImagem = {
      x: Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)),
      y: Math.max(0, Math.min(1, (event.clientY - box.top) / box.height)),
    };
    const fields = dialog.querySelectorAll("[data-figure-focus]");
    fields.forEach((field) => { field.value = String(Math.round(model.focoImagem[field.dataset.figureFocus] * 100)); });
    syncFigureSlide();
  }
  dialog.addEventListener("click", async (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    const data = button.dataset;
    if (data.figureAlign) {
      const before = snapshot();
      model[data.figureAlign] = button.value;
      remember(before);
      renderControls();
      // O alinhamento só se vê no slide: na vista "Bloco" a imagem aparece sozinha.
      setFigureView("slide");
      scheduleDraw();
      return;
    }
    if (dialog.classList.contains("is-annotating") &&
        ("figureCompare" in data || "figureRestore" in data || data.figureView)) {
      annotatorApi?.close();
    }
    if (data.figureView) {
      setFigureView(data.figureView);
      return;
    }
    if (
      "figureBackgroundAi" in data ||
      "figureBackgroundTool" in data ||
      "figureBackgroundEditor" in data
    ) {
      await openBackgroundEditor(
        data.figureBackgroundTool || "brush",
        "figureBackgroundAi" in data,
      );
      return;
    }
    if ("figureExtractCurves" in data) {
      if (curvesState.busy || typeof hostOptions?.onExtractCurves !== "function") return;
      const onExtract = hostOptions.onExtractCurves;
      const version = openVersion;
      const report = (next) => {
        if (version !== openVersion) return;
        curvesState = { ...curvesState, ...next };
        if (active === "curves") renderControls();
      };
      report({ busy: true, text: "", error: "" });
      try {
        await onExtract(report);
      } finally {
        report({ busy: false });
      }
      return;
    }
    if ("figurePerspectiveEditor" in data) {
      await openPerspectiveEditor();
      return;
    }
    if ("figureAnnotateEditor" in data || "figureAnnotateStyle" in data) {
      if (data.figureAnnotateStyle) shape = data.figureAnnotateStyle;
      await openAnnotatorEditor(data.figureAnnotateStyle || shape, data.figureAnnotateStyle ? "draw" : "select");
      return;
    }
    if ("figurePickerTrigger" in data) {
      setPickerOpen(!pickerOpen);
      return;
    }
    if (data.figureStep) {
      await stepTool(Number(data.figureStep));
      return;
    }
    if ("figureClose" in data) {
      close();
      return;
    }
    if (data.figureTool) {
      await selectTool(data.figureTool);
      return;
    }
    if (!pixels || busy) return;
    if ("figureCompare" in data) {
      compare = !compare;
      button.textContent = t(compare ? "figure.edited" : "figure.original");
      button.setAttribute("aria-pressed", String(compare));
      renderControls();
      await draw();
      return;
    }
    if ("figureZoom" in data || "figureFit" in data) {
      zoom =
        "figureFit" in data
          ? 100
          : Math.max(40, Math.min(200, zoom + Number(data.figureZoom)));
      $(".block-studio-zoom output").textContent = `${zoom}%`;
      $(".block-studio-picture").style.transform = `scale(${zoom / 100})`;
      return;
    }
    if ("figureDownload" in data) {
      await exportImage(false);
      return;
    }
    if ("figureApply" in data) {
      await exportImage(true);
      return;
    }
    if (compare) return;
    finishInput();
    if ("figureUndo" in data && past.length) {
      future.push(snapshot());
      restoreSnapshot(past.pop());
      renderControls();
      await draw();
      syncHistory();
    }
    if ("figureRedo" in data && future.length) {
      past.push(snapshot());
      restoreSnapshot(future.pop());
      renderControls();
      await draw();
      syncHistory();
    }
    if ("figureRestore" in data)
      await run(async () => {
        pixels = engine.clonePixels(originalPixels);
        reference = engine.clonePixels(originalPixels);
        const { caption, alt, fit } = model;
        model = { ...fullModel(), caption, alt, fit };
        corners = fullCorners();
        rectangle = { x: 0, y: 0, w: 1, h: 1 };
      }, "figure.restored");
    if ("figureResetCrop" in data) {
      rectangle = { x: 0, y: 0, w: 1, h: 1 };
      renderControls();
      renderOverlay();
    }
    if ("figureApplyCrop" in data)
      await run(async (isCurrent) => {
        const source = pixels,
          sourceReference = reference,
          selection = { ...rectangle };
        const next = await engine.cropPixels(source, selection),
          nextReference = await engine.cropPixels(sourceReference, selection);
        if (!isCurrent()) return;
        pixels = next;
        reference = nextReference;
        model.annotations = [];
        model.pins = [];
        rectangle = { x: 0, y: 0, w: 1, h: 1 };
        corners = fullCorners();
      });
    if ("figureResetCorners" in data) {
      corners = fullCorners();
      renderControls();
      renderOverlay();
    }
    if ("figureRotateCorners" in data) {
      corners = [corners[3], corners[0], corners[1], corners[2]];
      renderControls();
      renderOverlay();
    }
    if ("figureApplyPerspective" in data) await applyPerspectiveCorners();

    if (data.figureColor) {
      const before = snapshot();
      color = data.figureColor;
      if (active === "annotate" && model.annotations[selectedAnnotation])
        model.annotations[selectedAnnotation].color = color;
      if (active === "loupe" && model.pins[selectedPin])
        model.pins[selectedPin].color = color;
      remember(before);
      renderControls();
      await draw();
    }
    if ("figureSelectAnnotation" in data) {
      selectedAnnotation = Number(data.figureSelectAnnotation);
      const item = model.annotations[selectedAnnotation];
      color = item.color;
      shape = item.type;
      renderControls();
      renderOverlay();
    }
    if ("figureDeleteAnnotation" in data) {
      const before = snapshot();
      model.annotations.splice(selectedAnnotation, 1);
      selectedAnnotation = -1;
      remember(before);
      renderControls();
      await draw();
    }
    if ("figureSelectPin" in data) {
      selectedPin = Number(data.figureSelectPin);
      color = model.pins[selectedPin].color;
      renderControls();
      renderOverlay();
    }
    if ("figureDeletePin" in data) {
      const before = snapshot();
      model.pins.splice(selectedPin, 1);
      selectedPin = -1;
      remember(before);
      renderControls();
      await draw();
    }
    if ("figureResetAdjust" in data) {
      const before = snapshot();
      Object.assign(model, {
        brightness: 100,
        contrast: 100,
        saturation: 100,
        blur: 0,
      });
      remember(before);
      renderControls();
      await draw();
    }
  });
  dialog.addEventListener("pointerdown", async (event) => {
    const overlay = event.target.closest(".block-studio-paint");
    if (!overlay || !pixels || busy || compare) return;
    if (active === "background") {
      event.preventDefault();
      await openBackgroundEditor("chroma");
      return;
    }
    event.preventDefault();
    finishInput();
    const point = coordinates(event),
      before = snapshot();
    overlay.setPointerCapture(event.pointerId);
    if (active === "crop") gesture = { type: "crop", start: point, before };
    else if (active === "perspective") {
      const handle = event.target.closest("[data-figure-handle]");
      let index = handle ? Number(handle.dataset.figureHandle) : -1;
      if (index < 0) {
        let best = 0,
          bestD = Infinity;
        corners.forEach((c, i) => {
          const d = Math.hypot(point.x - c.x, point.y - c.y);
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        });
        index = best;
        corners[index] = point;
        renderOverlay();
      }
      gesture = {
        type: "corner",
        index,
        before,
      };
    } else if (active === "annotate") {
      const annotation = event.target.closest("[data-figure-annotation]");
      if (annotation) {
        selectedAnnotation = Number(annotation.dataset.figureAnnotation);
        const item = model.annotations[selectedAnnotation];
        color = item.color;
        shape = item.type;
        gesture = {
          type: "annotation-move",
          start: point,
          initial: { x: item.x, y: item.y },
          before,
        };
      } else {
        const item = {
          type: shape,
          x: point.x,
          y: point.y,
          w: 0,
          h: 0,
          color,
          width: stroke,
          fontSize: textSize,
          text: annotationText || t("figure.note"),
        };
        model.annotations.push(item);
        selectedAnnotation = model.annotations.length - 1;
        gesture = { type: "annotation-draw", start: point, before };
      }
      renderControls();
      scheduleDraw();
    } else if (active === "loupe") {
      const target = event.target.closest("[data-figure-pin]");
      if (target) {
        selectedPin = Number(target.dataset.figurePin);
        gesture = { type: "pin", before };
      } else {
        const id = Math.max(0, ...model.pins.map((pin) => pin.id)) + 1;
        model.pins.push({
          id,
          x: point.x,
          y: point.y,
          radiusFraction: pinRadius,
          zoom: pinZoom,
          color,
          filter: "none",
        });
        selectedPin = model.pins.length - 1;
        clampPin(model.pins[selectedPin]);
        gesture = { type: "pin", before };
      }
      renderControls();
      scheduleDraw();
    }
  });
  dialog.addEventListener("pointermove", (event) => {
    if (!gesture || !pixels) return;
    const point = coordinates(event);
    if (gesture.type === "crop") {
      let width = point.x - gesture.start.x,
        height = point.y - gesture.start.y;
      if (ratio) {
        height =
          Math.sign(height || 1) *
          Math.min(
            Math.abs(height),
            (Math.abs(width) * pixels.width) / pixels.height / ratio,
          );
        width =
          ((Math.sign(width || 1) * Math.abs(height) * pixels.height) /
            pixels.width) *
          ratio;
      }
      rectangle = {
        x: Math.min(gesture.start.x, gesture.start.x + width),
        y: Math.min(gesture.start.y, gesture.start.y + height),
        w: Math.max(0.005, Math.abs(width)),
        h: Math.max(0.005, Math.abs(height)),
      };
      renderOverlay();
    }
    if (gesture.type === "corner") {
      corners[gesture.index] = point;
      renderOverlay();
    }

    if (gesture.type === "annotation-draw") {
      const item = model.annotations[selectedAnnotation];
      item.w = point.x - gesture.start.x;
      item.h = point.y - gesture.start.y;
      scheduleDraw();
    }
    if (gesture.type === "annotation-move") {
      const item = model.annotations[selectedAnnotation];
      item.x = Math.max(
        0,
        Math.min(1, gesture.initial.x + point.x - gesture.start.x),
      );
      item.y = Math.max(
        0,
        Math.min(1, gesture.initial.y + point.y - gesture.start.y),
      );
      scheduleDraw();
    }
    if (gesture.type === "pin") {
      model.pins[selectedPin].x = point.x;
      model.pins[selectedPin].y = point.y;
      clampPin(model.pins[selectedPin]);
      scheduleDraw();
    }
  });
  function endGesture() {
    if (!gesture) return;
    if (!["crop", "corner"].includes(gesture.type)) remember(gesture.before);
    gesture = null;
    renderControls();
    scheduleDraw();
  }
  dialog.addEventListener("pointerup", endGesture);
  dialog.addEventListener("pointercancel", endGesture);
  dialog.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (pickerOpen) {
        setPickerOpen(false);
        $("[data-figure-picker-trigger]")?.focus();
        return;
      }
      if (dialog.classList.contains("is-annotating")) {
        annotatorApi?.close();
        return;
      }
      close();
      return;
    }
    if (dialog.classList.contains("is-annotating")) return;
    const handle = event.target.closest("[data-figure-handle]");
    if (
      handle &&
      ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)
    ) {
      event.preventDefault();
      const point = corners[Number(handle.dataset.figureHandle)],
        step = event.shiftKey ? 0.05 : 0.01;
      const axis =
        event.key === "ArrowLeft" || event.key === "ArrowRight" ? "x" : "y";
      point[axis] = Math.max(
        0,
        Math.min(
          1,
          point[axis] +
            (event.key === "ArrowLeft" || event.key === "ArrowUp"
              ? -step
              : step),
        ),
      );
      renderOverlay();
      $(`[data-figure-handle="${handle.dataset.figureHandle}"]`)?.focus();
      renderControls();
    }
    if (
      (event.ctrlKey || event.metaKey) &&
      event.key.toLowerCase() === "z" &&
      !event.target.matches("input,textarea")
    ) {
      event.preventDefault();
      $(event.shiftKey ? "[data-figure-redo]" : "[data-figure-undo]")?.click();
    }
  });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    if (dialog.classList.contains("is-annotating")) {
      annotatorApi?.close();
      return;
    }
    close();
  });
  window.NuwellI18n?.onChange(() => {
    if (dialog.open) {
      annotatorApi?.close();
      finishInput();
      renderShell();
    }
  });
  new ResizeObserver(() => {
    if (dialog.open && pixels) scheduleDraw();
  }).observe(dialog);
  if (new URLSearchParams(location.search).get("estudio") === "1")
    requestAnimationFrame(() => open());
})();
