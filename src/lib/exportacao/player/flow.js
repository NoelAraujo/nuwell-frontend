(function () {
  var plugins = (window.__NUWELL_PLUGINS__ = window.__NUWELL_PLUGINS__ || {});
  var FLOW_PRESETS = { editorial: 1, morph: 1, 'proof-scroll': 1, parallax: 1, burn: 1 };

  plugins.isFlowPreset = function (preset) {
    return Boolean(FLOW_PRESETS[preset]);
  };

  plugins.runFlowTransition = function (stage, fromWrap, toWrap, preset, direction, speed, signal) {
    var dir = direction >= 0 ? 1 : -1;
    var dur = Math.max(180, Math.round(560 / Math.max(0.25, speed || 1)));
    var easing = 'cubic-bezier(0.22, 0.8, 0.28, 1)';

    fromWrap.classList.remove('is-active');
    fromWrap.classList.add('is-leaving');
    toWrap.classList.add('is-active');

    var outFrames;
    var inFrames;
    if (preset === 'proof-scroll') {
      outFrames = [
        { transform: 'translate3d(0,0,0)', opacity: 1 },
        { transform: 'translate3d(0,' + -dir * 100 + '%,0)', opacity: 0.2 },
      ];
      inFrames = [
        { transform: 'translate3d(0,' + dir * 100 + '%,0)', opacity: 0.2 },
        { transform: 'translate3d(0,0,0)', opacity: 1 },
      ];
    } else if (preset === 'parallax') {
      outFrames = [
        { transform: 'translate3d(0,0,0) scale(1)', opacity: 1 },
        { transform: 'translate3d(' + -dir * 32 + '%,0,0) scale(0.92)', opacity: 0 },
      ];
      inFrames = [
        { transform: 'translate3d(' + dir * 65 + '%,0,0) scale(1.04)', opacity: 0 },
        { transform: 'translate3d(0,0,0) scale(1)', opacity: 1 },
      ];
    } else if (preset === 'burn') {
      outFrames = [
        { filter: 'brightness(1) contrast(1)', opacity: 1 },
        { filter: 'brightness(1.85) contrast(1.4)', opacity: 0 },
      ];
      inFrames = [
        { filter: 'brightness(1.7) contrast(1.3)', opacity: 0 },
        { filter: 'brightness(1) contrast(1)', opacity: 1 },
      ];
    } else if (preset === 'morph') {
      outFrames = [
        { transform: 'scale(1)', opacity: 1, filter: 'blur(0px)' },
        { transform: 'scale(' + (dir > 0 ? 1.05 : 0.95) + ')', opacity: 0, filter: 'blur(4px)' },
      ];
      inFrames = [
        { transform: 'scale(' + (dir > 0 ? 0.96 : 1.04) + ')', opacity: 0, filter: 'blur(4px)' },
        { transform: 'scale(1)', opacity: 1, filter: 'blur(0px)' },
      ];
    } else {
      // editorial (Fluxo)
      outFrames = [
        { transform: 'translate3d(0,0,0) scale(1)', opacity: 1 },
        { transform: 'translate3d(' + -dir * 18 + '%,0,0) scale(0.97)', opacity: 0 },
      ];
      inFrames = [
        { transform: 'translate3d(' + dir * 18 + '%,0,0) scale(1.02)', opacity: 0 },
        { transform: 'translate3d(0,0,0) scale(1)', opacity: 1 },
      ];
    }

    if (typeof fromWrap.animate !== 'function' || typeof toWrap.animate !== 'function') {
      fromWrap.classList.remove('is-leaving');
      return Promise.resolve();
    }

    var a1 = fromWrap.animate(outFrames, { duration: dur, easing: easing, fill: 'forwards' });
    var a2 = toWrap.animate(inFrames, { duration: dur, easing: easing, fill: 'forwards' });
    var terminou = false;
    function limpar() {
      if (terminou) return;
      terminou = true;
      if (signal) signal.removeEventListener('abort', limpar);
      a1.cancel();
      a2.cancel();
      fromWrap.classList.remove('is-leaving');
    }
    if (signal) signal.addEventListener('abort', limpar, { once: true });
    // Cancelar uma animação rejeita finished. A limpeza ainda precisa ocorrer.
    return Promise.all([a1.finished.catch(function () {}), a2.finished.catch(function () {})]).then(limpar);
  };
})();
