(function () {
  var plugins = (window.__NUWELL_PLUGINS__ = window.__NUWELL_PLUGINS__ || {});

  function prepararCopia(wrap) {
    var copia = wrap.cloneNode(true);
    copia.className = 'nw-slide-wrap is-active';
    copia.querySelectorAll('iframe,object,embed,audio,canvas,script,form,button').forEach(function (el) { el.remove(); });
    copia.querySelectorAll('video').forEach(function (video) {
      var poster = video.getAttribute('poster');
      if (!poster) {
        video.remove();
        return;
      }
      var img = new Image();
      img.alt = '';
      img.src = poster;
      img.style.cssText = 'width:100%;height:100%;object-fit:contain';
      video.replaceWith(img);
    });
    copia.querySelectorAll('.object3d-poster.oculto').forEach(function (img) { img.classList.remove('oculto'); });
    copia.querySelectorAll('[data-fragment-state]').forEach(function (el) { el.setAttribute('data-fragment-state', 'past'); });
    // O quadro retrata o zoom exportado, mesmo se a pessoa já tiver alterado o zoom do palco.
    copia.querySelectorAll('img[data-nw-estilo]').forEach(function (img) {
      img.setAttribute('style', img.getAttribute('data-nw-estilo'));
    });
    copia.querySelectorAll('[data-nw-zoom]').forEach(function (el) {
      el.style.zoom = el.getAttribute('data-nw-zoom');
    });
    if (typeof plugins.applyEtapas === 'function') plugins.applyEtapas(copia, Number.MAX_SAFE_INTEGER);
    return copia;
  }

  plugins.criarPainelMiniaturas = function (root, wraps, largura, altura, zoomDaCaptura, irParaSlide) {
    var painel = document.getElementById('nw-miniaturas');
    var lista = document.getElementById('nw-miniaturas-lista');
    var abrir = document.getElementById('nw-miniaturas-btn');
    var fechar = document.getElementById('nw-miniaturas-fechar');
    var estilos = document.getElementById('nw-estilos');
    if (!painel || !lista || !abrir || !fechar || !estilos) return null;

    var botoes = [];
    var atual = 0;
    var css =
      estilos.textContent +
      ':host{display:block}.nw-stage,.nw-stage *{animation:none!important;transition:none!important}';
    var folha = null;

    var quadros = new WeakMap();
    var ajustar = function (vista) {
      var quadro = quadros.get(vista);
      if (quadro) quadro.style.setProperty('--nw-fit', String(vista.clientWidth / largura));
    };
    var tamanhos = typeof ResizeObserver === 'function' ? new ResizeObserver(function (entradas) {
      entradas.forEach(function (entrada) { ajustar(entrada.target); });
    }) : null;

    function desenhar(vista, indice) {
      if (quadros.has(vista) || !vista.clientWidth) return;
      var sombra = vista.shadowRoot;
      if (!sombra) {
        sombra = vista.attachShadow({ mode: 'open' });
        if (folha && 'adoptedStyleSheets' in sombra) {
          sombra.adoptedStyleSheets = [folha];
        } else {
          var estilo = document.createElement('style');
          estilo.textContent = css;
          sombra.append(estilo);
        }
      }
      var quadro = document.createElement('div');
      quadro.className = 'nw-stage';
      quadro.style.setProperty('--nw-slide-w', largura + 'px');
      quadro.style.setProperty('--nw-slide-h', altura + 'px');
      quadro.style.setProperty('--deck-content-scale', String(zoomDaCaptura));
      quadro.style.position = 'absolute';
      quadro.style.inset = '0 auto auto 0';
      quadro.style.transformOrigin = 'top left';
      quadro.style.boxShadow = 'none';
      quadro.append(prepararCopia(wraps[indice]));
      sombra.append(quadro);
      quadros.set(vista, quadro);
      ajustar(vista);
      if (tamanhos) tamanhos.observe(vista);
    }

    var visiveis = typeof IntersectionObserver === 'function' ? new IntersectionObserver(function (entradas) {
      entradas.forEach(function (entrada) {
        var vista = entrada.target;
        if (entrada.isIntersecting) {
          desenhar(vista, Number(vista.dataset.nwMiniatura));
        } else {
          var quadro = quadros.get(vista);
          if (!quadro) return;
          quadro.remove();
          quadros.delete(vista);
          if (tamanhos) tamanhos.unobserve(vista);
        }
      });
    }, { root: lista, rootMargin: '120px 0px' }) : null;

    function preencher() {
      // Compartilha o CSS entre as prévias e só o analisa quando o painel é aberto.
      // O Shadow DOM também isola os IDs dos SVGs das miniaturas.
      try {
        folha = new CSSStyleSheet();
        folha.replaceSync(css);
      } catch (_e) {
        folha = null;
      }
      wraps.forEach(function (wrap, indice) {
        var h1 = wrap.querySelector('.d-title h1, h1');
        var titulo = h1 ? h1.textContent.replace(/\u00ad/g, '').replace(/\s+/g, ' ').trim() : '';
        var item = document.createElement('li');
        var botao = document.createElement('button');
        botao.type = 'button';
        botao.className = 'nw-miniatura';
        botao.setAttribute('aria-label', 'Slide ' + (indice + 1) + (titulo ? ' — ' + titulo : ''));

        var vista = document.createElement('span');
        vista.className = 'nw-miniatura-vista';
        vista.dataset.nwMiniatura = String(indice);
        vista.setAttribute('aria-hidden', 'true');
        vista.inert = true;

        var legenda = document.createElement('span');
        legenda.className = 'nw-miniatura-legenda';
        var numero = document.createElement('span');
        numero.className = 'nw-miniatura-numero';
        numero.textContent = String(indice + 1).padStart(2, '0');
        legenda.append(numero);
        if (titulo) {
          var nome = document.createElement('span');
          nome.className = 'nw-miniatura-titulo';
          nome.textContent = titulo;
          legenda.append(nome);
          botao.title = titulo;
        }
        botao.append(vista, legenda);
        botao.addEventListener('click', function () { irParaSlide(indice); });
        item.append(botao);
        lista.append(item);
        botoes.push(botao);
        if (visiveis) visiveis.observe(vista);
        else desenhar(vista, indice);
      });
    }

    function marcar(indice) {
      if (botoes[atual]) botoes[atual].removeAttribute('aria-current');
      atual = indice;
      var botao = botoes[atual];
      if (!botao) return;
      botao.setAttribute('aria-current', 'true');
      if (!painel.hidden) botao.scrollIntoView({ block: 'nearest' });
    }

    function alternar(visivel) {
      painel.hidden = !visivel;
      abrir.setAttribute('aria-expanded', String(visivel));
      root.classList.toggle('nw-miniaturas-abertas', visivel);
      if (visivel) {
        if (!botoes.length) preencher();
        marcar(atual);
      }
    }

    painel.style.setProperty('--nw-miniatura-proporcao', largura + '/' + altura);
    function fecharPainel() {
      alternar(false);
      abrir.focus();
    }
    abrir.addEventListener('click', function () {
      if (!painel.hidden) return fecharPainel();
      alternar(true);
      if (botoes[atual]) botoes[atual].focus({ preventScroll: true });
    });
    fechar.addEventListener('click', fecharPainel);
    root.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || painel.hidden) return;
      e.preventDefault();
      e.stopPropagation();
      fecharPainel();
    });

    return marcar;
  };
})();
