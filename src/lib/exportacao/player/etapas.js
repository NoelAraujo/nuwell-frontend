(function () {
  var plugins = (window.__NUWELL_PLUGINS__ = window.__NUWELL_PLUGINS__ || {});

  plugins.extraStepCount = function (wrap, currentMax) {
    var max = currentMax;
    var stepNodes = wrap.querySelectorAll('[data-nw-step]');
    for (var i = 0; i < stepNodes.length; i++) {
      var s = parseInt(stepNodes[i].getAttribute('data-nw-step') || '0', 10);
      if (s + 1 > max) max = s + 1;
    }
    var eventos = wrap.querySelectorAll('.timeline [data-timeline-evento]');
    if (eventos.length > 1 && eventos.length > max) max = eventos.length;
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

    // 2) Timeline: destaca o marco da etapa atual
    var timelines = wrap.querySelectorAll('.timeline');
    for (var t = 0; t < timelines.length; t++) {
      var tl = timelines[t];
      var eventos = tl.querySelectorAll('[data-timeline-evento]');
      if (!eventos.length) continue;
      var ativo = Math.max(0, Math.min(eventos.length - 1, step));
      for (var e = 0; e < eventos.length; e++) {
        var ev = eventos[e];
        ev.classList.toggle('passado', e < ativo);
        ev.classList.toggle('atual', e === ativo);
        ev.classList.toggle('futuro', e > ativo);
      }
    }
  };
})();
