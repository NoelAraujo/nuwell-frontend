(function () {
  'use strict';
  var urls = new Map();

  window.__NUWELL_MIDIA__ = function (id) {
    if (urls.has(id)) return urls.get(id);
    var partes = Array.from(document.querySelectorAll('script[data-nw-midia="' + id + '"]'));
    if (!partes.length) return '';
    var bytes = partes.map(function (parte) {
      var data = parte.textContent || '';
      parte.remove();
      if (Uint8Array.fromBase64) return Uint8Array.fromBase64(data);
      var binario = atob(data);
      var bytes = new Uint8Array(binario.length);
      for (var i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
      return bytes;
    });
    var url = URL.createObjectURL(new Blob(bytes, { type: partes[0].dataset.nwTipo }));
    urls.set(id, url);
    return url;
  };

  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('.nw-slide-wrap').forEach(function (slide) {
      var videos = slide.querySelectorAll('video');
      if (!videos.length) return;
      videos.forEach(function (video) {
        video.addEventListener('keydown', function (e) { e.stopPropagation(); });
      });
      function atualizar() {
        videos.forEach(function (video) {
          if (!slide.classList.contains('is-active')) {
            video.pause();
          } else if (video.dataset.nwVideo && !video.hasAttribute('src')) {
            video.src = window.__NUWELL_MIDIA__(video.dataset.nwVideo);
          }
        });
      }
      new MutationObserver(atualizar).observe(slide, { attributes: true, attributeFilter: ['class'] });
      atualizar();
    });
  });
})();
