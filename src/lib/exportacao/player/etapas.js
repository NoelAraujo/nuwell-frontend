(function () {
  var plugins = (window.__NUWELL_PLUGINS__ = window.__NUWELL_PLUGINS__ || {});

  plugins.timelineSteps = function (wrap) {
    var copia = wrap.querySelectorAll('[data-nw-eventos]');
    var max = 0;
    for (var i = 0; i < copia.length; i++) max = Math.max(max, parseInt(copia[i].getAttribute('data-nw-eventos'), 10));
    return max;
  };

  plugins.extraStepCount = function (wrap, currentMax) {
    var max = currentMax;
    var stepNodes = wrap.querySelectorAll('[data-nw-step]');
    for (var i = 0; i < stepNodes.length; i++) {
      var s = parseInt(stepNodes[i].getAttribute('data-nw-step') || '0', 10);
      if (s + 1 > max) max = s + 1;
    }
    return max;
  };

  plugins.applyEtapas = function (wrap, step) {
    // 1) Formas com etapas marcadas em `data-nw-step`
    var stepNodes = wrap.querySelectorAll('[data-nw-step]');
    for (var i = 0; i < stepNodes.length; i++) {
      var node = stepNodes[i];
      var s = parseInt(node.getAttribute('data-nw-step') || '0', 10);
      node.style.opacity = s <= step ? '1' : '0';
      node.style.transition = 'opacity 240ms ease';
    }

    // 2) Timeline: mostra a cópia capturada com o evento da etapa atual
    var copias = wrap.querySelectorAll('[data-nw-evento]');
    for (var c = 0; c < copias.length; c++) {
      var copia = copias[c];
      var indice = parseInt(copia.getAttribute('data-nw-evento'), 10);
      var total = parseInt(copia.getAttribute('data-nw-eventos'), 10);
      copia.style.display = indice === Math.min(step, total - 1) ? '' : 'none';
    }
  };
})();
