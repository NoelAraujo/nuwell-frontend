(function () {
  var plugins = (window.__NUWELL_PLUGINS__ = window.__NUWELL_PLUGINS__ || {});

  plugins.applyMorph = function (wrap, step, direction) {
    var groups = wrap.querySelectorAll('.equation-morph-fragment, .aligned-equation');
    if (!groups.length) return;
    var dir = direction >= 0 ? 1 : -1;
    for (var i = 0; i < groups.length; i++) {
      var rows = groups[i].querySelectorAll('[data-fragment-index]');
      for (var r = 0; r < rows.length; r++) {
        var row = rows[r];
        if (row.getAttribute('data-fragment-state') === 'current' && typeof row.animate === 'function') {
          row.animate(
            [
              { transform: 'translate3d(0,' + dir * 10 + 'px,0) scale(0.985)', opacity: 0.25 },
              { transform: 'translate3d(0,0,0) scale(1)', opacity: 1 },
            ],
            { duration: 260, easing: 'cubic-bezier(0.22, 0.8, 0.28, 1)' },
          );
        }
      }
    }
  };
})();
