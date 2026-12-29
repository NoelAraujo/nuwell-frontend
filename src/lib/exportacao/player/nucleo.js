(function () {
  var cfg = window.__NUWELL_CONFIG__ || {};
  var plugins = (window.__NUWELL_PLUGINS__ = window.__NUWELL_PLUGINS__ || {});
  var root = document.getElementById('nw-root');
  var viewport = document.getElementById('nw-viewport');
  var stage = document.getElementById('nw-stage');
  if (!root || !viewport || !stage) return;

  var wraps = Array.prototype.slice.call(stage.querySelectorAll('.nw-slide-wrap'));
  if (!wraps.length) return;

  // Reidrata imagens deduplicadas (ex.: fundo de template repetido em vários slides).
  var assets = window.__NUWELL_ASSETS__;
  if (assets) {
    var assetImgs = stage.querySelectorAll('img[data-nw-asset]');
    for (var ai = 0; ai < assetImgs.length; ai++) {
      var key = assetImgs[ai].getAttribute('data-nw-asset');
      if (key && assets[key]) assetImgs[ai].setAttribute('src', assets[key]);
    }
  }

  var slidesMeta = Array.isArray(cfg.slides) ? cfg.slides : [];
  var slideW = Number(cfg.width) || 960;
  var slideH = Number(cfg.height) || 540;
  var zoom = Number(cfg.initialZoom) || 1;
  // As medidas gravadas nas imagens são as da captura, já neste zoom.
  var zoomDaCaptura = zoom;
  // A mesma faixa do editor: fora dela o texto ficaria num zoom e as imagens em outro.
  var zoomMin = Number(cfg.zoomMin) || 0.5;
  var zoomMax = Number(cfg.zoomMax) || 5;
  var preferenciaMovimento = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');

  stage.style.setProperty('--nw-slide-w', slideW + 'px');
  stage.style.setProperty('--nw-slide-h', slideH + 'px');

  var gotoEl = document.getElementById('nw-goto');
  var progressEl = document.getElementById('nw-progress-bar');
  var zoomInput = document.getElementById('nw-zoom-input');
  var zoomVal = document.getElementById('nw-zoom-val');
  var notesBtn = document.getElementById('nw-notes-btn');
  var notesPanel = document.getElementById('nw-notes');
  var notesBody = document.getElementById('nw-notes-body');
  var notesClose = document.getElementById('nw-notes-close');
  var prevBtn = document.getElementById('nw-prev-btn');
  var nextBtn = document.getElementById('nw-next-btn');
  var fsBtn = document.getElementById('nw-fs-btn');
  var movimentoBtn = document.getElementById('nw-movimento-btn');

  var currentIndex = 0;
  var currentStep = 0;
  var movimentoAtivo = true;
  var interromperTransicao = null;
  var hudTimer = 0;

  function fitStage() {
    var vw = viewport.clientWidth || window.innerWidth;
    var vh = viewport.clientHeight || window.innerHeight;
    var scale = Math.min(vw / slideW, vh / slideH);
    stage.style.setProperty('--nw-fit', String(Math.max(0.1, scale)));
  }

  function stepCountFor(index) {
    var wrap = wraps[index];
    if (!wrap) return 0;
    var slide = wrap.querySelector('.deck-slide');
    if (!slide) return 0;
    // A linha do tempo avança mesmo em slide sem animação: é o único jeito de ler cada evento.
    var daLinha = typeof plugins.timelineSteps === 'function' ? plugins.timelineSteps(wrap) : 0;
    if (slide.getAttribute('data-presentation-mode') === 'static') return daLinha;
    var frags = wrap.querySelectorAll('[data-fragment-index]');
    var maxStep = daLinha;
    for (var i = 0; i < frags.length; i++) {
      var idx = parseInt(frags[i].getAttribute('data-fragment-index') || '0', 10);
      var cnt = parseInt(frags[i].getAttribute('data-fragment-step-count') || '1', 10);
      var end = idx + Math.max(1, cnt);
      if (end > maxStep) maxStep = end;
    }
    if (typeof plugins.extraStepCount === 'function') {
      var extra = plugins.extraStepCount(wrap, maxStep);
      if (extra > maxStep) maxStep = extra;
    }
    return maxStep;
  }

  function applyStep(index, step, direction) {
    var wrap = wraps[index];
    if (!wrap) return;
    if (!movimentoAtivo) step = Number.MAX_SAFE_INTEGER;
    var frags = wrap.querySelectorAll('[data-fragment-index]');
    var activeFrag = null;
    for (var i = 0; i < frags.length; i++) {
      var el = frags[i];
      var start = parseInt(el.getAttribute('data-fragment-index') || '0', 10);
      var cnt = parseInt(el.getAttribute('data-fragment-step-count') || '1', 10);
      var end = start + Math.max(1, cnt) - 1;
      var state = step > end ? 'past' : step >= start ? 'current' : 'future';
      if (state === 'future') el.setAttribute('aria-hidden', 'true');
      else if (el.getAttribute('data-fragment-state') === 'future') el.removeAttribute('aria-hidden');
      el.setAttribute('data-fragment-state', state);
      if (state === 'current' && !activeFrag) activeFrag = el;
    }
    var reduzirMovimento = !movimentoAtivo || (preferenciaMovimento && preferenciaMovimento.matches);
    if (!reduzirMovimento && typeof plugins.applyMorph === 'function') plugins.applyMorph(wrap, step, direction);
    if (typeof plugins.applyEtapas === 'function') plugins.applyEtapas(wrap, step);
    if (activeFrag && typeof activeFrag.scrollIntoView === 'function') {
      var scroller = activeFrag.closest('[data-rolagem]');
      if (scroller) {
        try {
          activeFrag.scrollIntoView({ behavior: reduzirMovimento ? 'auto' : 'smooth', block: 'nearest' });
        } catch (_e) {
          /* A revelação continua mesmo sem rolagem automática. */
        }
      }
    }
  }

  /** Guarda o estilo capturado de cada imagem, para voltar a ele no zoom da exportação. */
  function estiloCapturado(img) {
    if (!img.hasAttribute('data-nw-estilo')) img.setAttribute('data-nw-estilo', img.getAttribute('style') || '');
    return img.getAttribute('data-nw-estilo');
  }

  function applyZoom(nextZoom) {
    zoom = Math.max(zoomMin, Math.min(zoomMax, Math.round(nextZoom * 100) / 100));
    stage.style.setProperty('--deck-content-scale', String(zoom));
    if (zoomInput) zoomInput.value = String(Math.round(zoom * 100));
    if (zoomVal) zoomVal.textContent = Math.round(zoom * 100) + '%';
    var fator = zoom / zoomDaCaptura;
    var imgs = stage.querySelectorAll('img[data-nw-base-w]');
    for (var i = 0; i < imgs.length; i++) {
      var img = imgs[i];
      // A imagem que segue o quadro da figura é refeita com a legenda, no encaixe do slide.
      if (encaixe && img.hasAttribute('data-ajuste-quadro')) continue;
      var original = estiloCapturado(img);
      // No zoom da exportação, a imagem fica exatamente como no editor.
      img.setAttribute('style', original);
      if (fator === 1) continue;
      var bw = parseFloat(img.getAttribute('data-nw-base-w') || '0') * fator;
      var bh = parseFloat(img.getAttribute('data-nw-base-h') || '0') * fator;
      if (!(bw > 0 && bh > 0)) continue;
      // Como no editor: cresce com o zoom, mas não passa do espaço do bloco.
      var caixa = img.closest('.d-photo') || img.parentElement;
      var limite = 1;
      if (fator > 1 && caixa && caixa.clientWidth && caixa.clientHeight)
        limite = Math.min(1, caixa.clientWidth / bw, caixa.clientHeight / bh);
      img.style.width = Math.max(1, Math.round(bw * limite)) + 'px';
      img.style.height = Math.max(1, Math.round(bh * limite)) + 'px';
      img.style.maxWidth = 'none';
      img.style.maxHeight = 'none';
    }
    agendarEncaixe();
  }

  // Encaixe do conteúdo (o mesmo código do editor, embutido como player-encaixe). No zoom da exportação vale o
  // que foi capturado; em outro zoom o texto cresce ou diminui e o encaixe é refeito, como no editor: sem isso o
  // título da caixa passava da moldura e era cortado.
  var encaixe = window.__NUWELL_ENCAIXE__;
  var quadroEncaixe = 0;

  /** Devolve false se o bloco ainda não tem tamanho (slide fora de layout): o slide é refeito na próxima vez. */
  function reencaixarBloco(bloco) {
    if (bloco.querySelector('.piece, [data-flow-lines-host]')) return true;
    var filhos = Array.prototype.filter.call(bloco.children, function (filho) {
      return filho instanceof HTMLElement && !filho.hidden;
    });
    if (!filhos.length) return true;
    filhos.forEach(function (filho) {
      if (!filho.hasAttribute('data-nw-zoom')) filho.setAttribute('data-nw-zoom', filho.style.zoom || '');
    });
    var vertical = bloco.getAttribute('data-encaixe') !== 'largura';
    var medidor;
    if (zoom === zoomDaCaptura) {
      var capturados = new Map();
      filhos.forEach(function (filho) {
        filho.style.zoom = filho.getAttribute('data-nw-zoom');
        capturados.set(filho, Number(filho.getAttribute('data-nw-zoom')) || 1);
      });
      encaixe.alinharMoldura(bloco);
      if (!bloco.clientWidth || !bloco.clientHeight) return false;
      // Outro navegador ou outra máquina pode desenhar o texto um pouco mais largo que o editor: uma linha a
      // mais e o texto passava da caixa. Confere o capturado e, se não couber, encolhe a partir dele.
      medidor = encaixe.medirTransbordo(bloco, { vertical: vertical });
      if (!medidor.cabe())
        encaixe.encaixarBloco(bloco, { vertical: vertical, teto: 1, originais: capturados, medidor: medidor });
      return true;
    }
    // Como no editor: parte do zoom próprio de cada filho (sem o do encaixe) e encaixa de novo.
    var originais = new Map();
    filhos.forEach(function (filho) {
      var base = filho.getAttribute('data-encaixe-base') || '';
      originais.set(filho, Number(base) || 1);
      filho.style.zoom = base;
    });
    encaixe.alinharMoldura(bloco);
    if (!bloco.clientWidth || !bloco.clientHeight) return false;
    medidor = encaixe.medirTransbordo(bloco, { vertical: vertical });
    if (!medidor.cabe())
      encaixe.encaixarBloco(bloco, { vertical: vertical, teto: 1, originais: originais, medidor: medidor });
    return true;
  }

  /** Figura: a legenda divide o quadro com a imagem; as duas são refeitas juntas, como no editor. */
  function reencaixarFiguras(wrap) {
    var legendas = Array.prototype.filter.call(wrap.querySelectorAll('.d-photo > figcaption'), function (legenda) {
      return Boolean(legenda.style.fontSize || legenda.hasAttribute('data-nw-estilo'));
    });
    var imagens = wrap.querySelectorAll('img[data-ajuste-quadro]');
    var todos = legendas.concat(Array.prototype.slice.call(imagens));
    todos.forEach(function (elemento) {
      elemento.setAttribute('style', estiloCapturado(elemento));
    });
    if (zoom === zoomDaCaptura) return;
    // A imagem ocupa o que a legenda deixa, e a legenda mede a área da imagem: duas voltas estabilizam.
    for (var volta = 0; volta < 2; volta++) {
      legendas.forEach(function (legenda) {
        if (!legenda.hidden) encaixe.encaixarLegenda(legenda);
      });
      Array.prototype.forEach.call(imagens, function (img) {
        var estilo = getComputedStyle(img);
        var escala =
          (parseFloat(estilo.getPropertyValue('--deck-content-scale')) || 1) *
          (parseFloat(estilo.getPropertyValue('--deck-slide-content-scale')) || 1);
        encaixe.encaixarImagemNoQuadro(img, escala);
      });
    }
  }

  function reencaixarSlide(wrap) {
    if (!encaixe || !wrap) return;
    // Também no zoom da exportação, na primeira vez: confere se o capturado cabe neste navegador.
    var feito = wrap.getAttribute('data-nw-encaixe-zoom');
    if (feito !== null && Number(feito) === zoom) return;
    reencaixarFiguras(wrap);
    var blocos = wrap.querySelectorAll('[data-encaixe]');
    var completo = true;
    for (var i = 0; i < blocos.length; i++) if (reencaixarBloco(blocos[i]) === false) completo = false;
    if (completo) wrap.setAttribute('data-nw-encaixe-zoom', String(zoom));
  }

  // As fontes embutidas carregam depois do primeiro quadro: o texto muda de largura, então confere de novo.
  if (document.fonts && document.fonts.ready)
    document.fonts.ready.then(function () {
      wraps.forEach(function (wrap) {
        wrap.removeAttribute('data-nw-encaixe-zoom');
      });
      agendarEncaixe();
    });

  /** O slider dispara a cada passo: refaz o slide da vez uma vez por quadro; os outros, quando entrarem. */
  function agendarEncaixe() {
    if (!encaixe || quadroEncaixe) return;
    quadroEncaixe = requestAnimationFrame(function () {
      quadroEncaixe = 0;
      reencaixarSlide(wraps[currentIndex]);
    });
  }

  function updateNotes() {
    if (!notesBody) return;
    var meta = slidesMeta[currentIndex] || {};
    var txt = (meta.notes || '').trim();
    if (txt) {
      notesBody.textContent = txt;
      notesBody.classList.remove('nw-notes-empty');
    } else {
      notesBody.textContent = cfg.labels && cfg.labels.noNotes ? cfg.labels.noNotes : 'Sem notas neste slide.';
      notesBody.classList.add('nw-notes-empty');
    }
  }

  function updateHud() {
    if (gotoEl) gotoEl.value = String(currentIndex + 1);
    if (marcarMiniatura) marcarMiniatura(currentIndex);
    if (progressEl) {
      var pct = wraps.length > 1 ? (currentIndex / (wraps.length - 1)) * 100 : 100;
      progressEl.style.width = pct.toFixed(1) + '%';
    }
    updateNotes();
    try {
      if (location.hash !== '#slide=' + (currentIndex + 1)) {
        history.replaceState(null, '', '#slide=' + (currentIndex + 1));
      }
    } catch (_e) {
      /* file:// may restrict replaceState in some browsers */
    }
  }

  function showHudTemporarily() {
    root.classList.add('hud-visible');
    clearTimeout(hudTimer);
    hudTimer = setTimeout(function () {
      root.classList.remove('hud-visible');
    }, 2200);
  }

  function runCssTransition(fromWrap, toWrap, preset, direction, speed, signal) {
    var baseMs = preset === 'cube' ? 560 : preset === 'flip' ? 520 : 420;
    var ms = Math.max(120, Math.round(baseMs / Math.max(0.25, speed || 1)));
    stage.setAttribute('data-tx', preset);
    stage.style.setProperty('--nw-tx-ms', ms + 'ms');
    toWrap.classList.remove('from-next', 'from-prev', 'to-next', 'to-prev', 'is-leaving');
    fromWrap.classList.remove('from-next', 'from-prev', 'to-next', 'to-prev');

    if (preset === 'slide' || preset === 'cube' || preset === 'flip') {
      toWrap.classList.add(direction > 0 ? 'from-next' : 'from-prev');
      void toWrap.offsetWidth;
    }
    fromWrap.classList.remove('is-active');
    fromWrap.classList.add('is-leaving', direction > 0 ? 'to-prev' : 'to-next');
    toWrap.classList.remove('from-next', 'from-prev');
    toWrap.classList.add('is-active');

    return new Promise(function (resolve) {
      function terminar() {
        clearTimeout(timer);
        signal.removeEventListener('abort', terminar);
        fromWrap.classList.remove('is-leaving', 'to-prev', 'to-next');
        resolve();
      }
      var timer = setTimeout(terminar, ms + 30);
      signal.addEventListener('abort', terminar, { once: true });
    });
  }

  function goToSlide(targetIndex, startAtEnd, directionOverride) {
    if (interromperTransicao) return;
    if (targetIndex < 0 || targetIndex >= wraps.length || targetIndex === currentIndex) return;
    var direction = directionOverride || (targetIndex > currentIndex ? 1 : -1);
    var fromWrap = wraps[currentIndex];
    var toWrap = wraps[targetIndex];
    reencaixarSlide(toWrap);
    var totalSteps = stepCountFor(targetIndex);
    var nextStep = startAtEnd ? Math.max(0, totalSteps - 1) : 0;
    applyStep(targetIndex, nextStep, direction);

    var meta = slidesMeta[targetIndex] || {};
    var preset = meta.transition || cfg.transition || 'fade';
    var speed = meta.transitionSpeed || cfg.transitionSpeed || 1;

    if (!movimentoAtivo || (preferenciaMovimento && preferenciaMovimento.matches) || preset === 'none') {
      fromWrap.classList.remove('is-active');
      toWrap.classList.add('is-active');
      currentIndex = targetIndex;
      currentStep = nextStep;
      updateHud();
      return;
    }

    var controller = new AbortController();
    function interromper() {
      controller.abort();
      done();
    }
    function done() {
      if (interromperTransicao !== interromper) return;
      interromperTransicao = null;
      currentIndex = targetIndex;
      currentStep = nextStep;
      updateHud();
    }
    interromperTransicao = interromper;

    if (typeof plugins.runFlowTransition === 'function' && plugins.isFlowPreset && plugins.isFlowPreset(preset)) {
      Promise.resolve(
        plugins.runFlowTransition(stage, fromWrap, toWrap, preset, direction, speed, controller.signal),
      ).then(done, done);
    } else {
      runCssTransition(fromWrap, toWrap, preset, direction, speed, controller.signal).then(done, done);
    }
  }

  function next() {
    if (interromperTransicao) return;
    var total = stepCountFor(currentIndex);
    if (movimentoAtivo && currentStep + 1 < total) {
      currentStep += 1;
      applyStep(currentIndex, currentStep, 1);
      return;
    }
    if (currentIndex + 1 < wraps.length) {
      goToSlide(currentIndex + 1, false, 1);
    }
  }

  function prev() {
    if (interromperTransicao) return;
    if (movimentoAtivo && currentStep > 0) {
      currentStep -= 1;
      applyStep(currentIndex, currentStep, -1);
      return;
    }
    if (currentIndex > 0) {
      goToSlide(currentIndex - 1, true, -1);
    }
  }

  function toggleNotes() {
    if (!notesPanel) return;
    var opening = notesPanel.hasAttribute('hidden');
    if (opening) {
      notesPanel.removeAttribute('hidden');
      if (notesBtn) notesBtn.setAttribute('aria-pressed', 'true');
    } else {
      notesPanel.setAttribute('hidden', '');
      if (notesBtn) notesBtn.setAttribute('aria-pressed', 'false');
    }
  }

  // Se o navegador recusar a troca, a apresentação continua no modo atual.
  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      if (root.requestFullscreen) root.requestFullscreen().catch(function () {});
    } else if (document.exitFullscreen) {
      document.exitFullscreen().catch(function () {});
    }
  }

  var marcarMiniatura =
    typeof plugins.criarPainelMiniaturas === 'function'
      ? plugins.criarPainelMiniaturas(root, wraps, slideW, slideH, zoomDaCaptura, goToSlide)
      : null;

  // Inicializa slide inicial via hash (#slide=N)
  var hashMatch = /^#slide=(\d+)$/.exec(location.hash || '');
  if (hashMatch) {
    var requested = parseInt(hashMatch[1], 10) - 1;
    if (requested >= 0 && requested < wraps.length) currentIndex = requested;
  }
  for (var i = 0; i < wraps.length; i++) {
    wraps[i].classList.toggle('is-active', i === currentIndex);
    applyStep(i, 0, 1);
  }
  fitStage();
  applyZoom(zoom);
  updateHud();
  showHudTemporarily();

  window.addEventListener('resize', fitStage);
  if (typeof ResizeObserver === 'function') new ResizeObserver(fitStage).observe(viewport);
  document.addEventListener('fullscreenchange', fitStage);
  root.addEventListener('mousemove', showHudTemporarily, { passive: true });
  root.addEventListener('touchstart', showHudTemporarily, { passive: true });

  if (prevBtn) prevBtn.addEventListener('click', prev);
  if (nextBtn) nextBtn.addEventListener('click', next);
  if (notesBtn) notesBtn.addEventListener('click', toggleNotes);
  if (notesClose) notesClose.addEventListener('click', toggleNotes);
  if (fsBtn) fsBtn.addEventListener('click', toggleFullscreen);
  if (movimentoBtn)
    movimentoBtn.addEventListener('click', function () {
      movimentoAtivo = !movimentoAtivo;
      movimentoBtn.setAttribute('aria-checked', String(movimentoAtivo));
      root.toggleAttribute('data-nw-movimento-desligado', !movimentoAtivo);
      if (interromperTransicao) interromperTransicao();
      if (!movimentoAtivo && typeof stage.getAnimations === 'function') {
        stage.getAnimations({ subtree: true }).forEach(function (animacao) {
          animacao.cancel();
        });
      }
      applyStep(currentIndex, currentStep, 1);
    });
  if (gotoEl) {
    var irParaDigitado = function () {
      var pedido = parseInt(gotoEl.value, 10);
      if (pedido >= 1) goToSlide(Math.min(pedido, wraps.length) - 1);
      if (!interromperTransicao) gotoEl.value = String(currentIndex + 1);
    };
    gotoEl.addEventListener('focus', function () {
      gotoEl.select();
    });
    gotoEl.addEventListener('change', irParaDigitado);
    gotoEl.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') gotoEl.value = String(currentIndex + 1);
      gotoEl.blur();
    });
  }
  if (zoomInput) {
    zoomInput.addEventListener('input', function (e) {
      applyZoom(Number(e.target.value) / 100);
    });
  }

  document.addEventListener('keydown', function (e) {
    if (e.target instanceof Element) {
      if (e.target.closest('input,textarea,select,[contenteditable]')) return;
      if ((e.key === ' ' || e.key === 'Enter') && e.target.closest('button,a[href]')) return;
    }
    if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown' || e.key === 'Enter') {
      e.preventDefault();
      next();
    } else if (e.key === 'ArrowLeft' || e.key === 'PageUp' || e.key === 'Backspace') {
      e.preventDefault();
      prev();
    } else if (e.key === 'Home') {
      e.preventDefault();
      goToSlide(0, false, -1);
    } else if (e.key === 'End') {
      e.preventDefault();
      goToSlide(wraps.length - 1, false, 1);
    } else if (e.key === 'n' || e.key === 'N') {
      e.preventDefault();
      toggleNotes();
    } else if (e.key === 'f' || e.key === 'F') {
      e.preventDefault();
      toggleFullscreen();
    } else if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      applyZoom(zoom + 0.1);
    } else if (e.key === '-') {
      e.preventDefault();
      applyZoom(zoom - 0.1);
    } else if (e.key === '0') {
      e.preventDefault();
      applyZoom(1);
    }
  });

  // Navegação por gesto (touch swipe)
  var touchStartX = null;
  var touchStartY = null;
  viewport.addEventListener(
    'touchstart',
    function (e) {
      if (e.touches.length !== 1) return;
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
    },
    { passive: true },
  );
  viewport.addEventListener(
    'touchend',
    function (e) {
      if (touchStartX === null || !e.changedTouches.length) return;
      var dx = e.changedTouches[0].clientX - touchStartX;
      var dy = e.changedTouches[0].clientY - touchStartY;
      touchStartX = null;
      touchStartY = null;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        if (dx < 0) next();
        else prev();
      }
    },
    { passive: true },
  );
})();
