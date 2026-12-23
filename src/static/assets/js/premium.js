/* Dr. Flávio Toledo · movimento do visual premium (spec: docs/visual-premium.md, seção 10)
   Carrega com defer depois de esporte-abas.js. Nada aqui é necessário para usar o site:
   toda classe de animação é posta por este arquivo, então sem JS (ou com movimento reduzido) tudo aparece no lugar.
   1 abertura da capa (html.pm-intro) · 2 revelação das fotos ao rolar (.pm-rv -> .is-in) · 3 luz do cursor nos botões */
(function () {
  'use strict';
  var FT = window.FT || {};
  var root = document.documentElement;
  var reduce = typeof FT.reduce === 'boolean' ? FT.reduce : window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var hasIO = 'IntersectionObserver' in window;
  var qa = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* PC sem placa de vídeo (renderização por software, a mesma detecção do 3D leve no main.js): tudo no lugar, como no
     movimento reduzido. A abertura da capa e a revelação das fotos (escala e recorte animados) custavam engasgos de
     0,4 a 0,8 s ao rolar o alto das páginas. A detecção custa ~5 ms uma vez por sessão. */
  var lenta = false;
  try { lenta = !!(window.COE && typeof window.COE.gpuLenta === 'function' && window.COE.gpuLenta()); } catch (err) { lenta = false; }
  if (reduce || lenta) return;
  root.classList.add('pm');

  /* 1. abertura da capa: depois das fontes e do retrato, com teto de 400 ms; só se a capa estiver no alto da tela */
  var hero = document.querySelector('.hero');
  if (hero && window.scrollY < 80) {
    var done = false;
    var start = function () { if (!done) { done = true; root.classList.add('pm-intro'); } };
    var waits = [];
    if (document.fonts && document.fonts.ready) waits.push(document.fonts.ready);
    var img = hero.querySelector('.hero__dr img');
    if (img && img.decode) waits.push(img.decode().catch(function () {}));
    Promise.all(waits).then(start, start);
    setTimeout(start, 400);
  }

  /* 2. revelação das fotos ao rolar (uma vez) */
  var rv = qa('.pm-rv');
  if (rv.length && hasIO) {
    root.classList.add('pm-rv-on');
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } });
    }, { threshold: 0.15 });
    rv.forEach(function (el) { io.observe(el); });
  }

  /* 3. luz baixa que segue o cursor dentro do botão (só com mouse) */
  if (window.matchMedia('(hover: hover)').matches) {
    document.addEventListener('pointermove', function (ev) {
      var b = ev.target.closest && ev.target.closest('.btn');
      if (!b) return;
      var r = b.getBoundingClientRect();
      b.style.setProperty('--bx', (ev.clientX - r.left) + 'px');
      b.style.setProperty('--by', (ev.clientY - r.top) + 'px');
    }, { passive: true });
  }
})();
