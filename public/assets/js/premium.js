/* Dr. Flávio Toledo · movimento do visual premium (spec: docs/visual-premium.md, seção 10)
   Carrega com defer depois de esporte-abas.js. Nada aqui é necessário para usar o site:
   toda classe de animação é posta por este arquivo, então sem JS (ou com movimento reduzido) tudo aparece no lugar.
   1 abertura da capa (html.pm-intro) · 2 revelação das fotos ao rolar (.pm-rv -> .is-in) · 3 luz do cursor nos botões
   (+ estado: o nó do trilho "Como é a consulta" acende no passo visível; vale também com movimento reduzido) */
(function () {
  'use strict';
  var FT = window.FT || {};
  var root = document.documentElement;
  var reduce = typeof FT.reduce === 'boolean' ? FT.reduce : window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var hasIO = 'IntersectionObserver' in window;
  var qa = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* trilho dos passos: o nó do passo visível fica em Azul Campo (desktop: .steps__rail li; celular: .step__n) */
  var steps = qa('.steps > .step');
  var nodes = qa('.steps__rail > li');
  if (steps.length && hasIO) {
    var cur = -1;
    var mark = function (i) {
      if (i === cur) return; cur = i;
      nodes.forEach(function (n, j) { n.classList.toggle('on', j === i); });
      steps.forEach(function (s, j) { s.classList.toggle('is-cur', j === i); });
    };
    /* passos lado a lado (computador, trilho visível): na primeira vez que a seção entra, o azul anda 1 → 4
       no ritmo da revelação das fotos e volta ao 1; depois segue o passo sob o mouse ou com o foco.
       Com movimento reduzido, fica no 1. (Antes, os 4 entravam juntos na faixa e o 4 acendia primeiro.) */
    var row = function () { return nodes.length && nodes[0].offsetParent !== null; };
    var walked = false;
    var walk = function () {
      if (walked) return; walked = true;
      if (reduce) { mark(0); return; }
      [0, 1, 2, 3, 0].forEach(function (i, k) { setTimeout(function () { if (!hovering) mark(i); }, 260 + k * 520); });
    };
    var hovering = false;
    steps.forEach(function (s, i) {
      s.addEventListener('pointerenter', function () { if (row()) { hovering = true; mark(i); } });
      s.addEventListener('pointerleave', function () { hovering = false; });
      s.addEventListener('focusin', function () { if (row()) mark(i); });
    });
    var box = steps[0].parentNode;
    new IntersectionObserver(function (es) {
      if (es[0].isIntersecting && row()) walk();
    }, { threshold: 0.3 }).observe(box);
    /* passos empilhados (tablet e celular): acende o primeiro dos passos que estão na faixa do meio da tela */
    var inBand = [];
    var vis = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        var i = steps.indexOf(e.target), at = inBand.indexOf(i);
        if (e.isIntersecting && at < 0) inBand.push(i);
        else if (!e.isIntersecting && at > -1) inBand.splice(at, 1);
      });
      if (!row() && inBand.length) mark(Math.min.apply(null, inBand));
    }, { rootMargin: '-40% 0px -45% 0px' });
    steps.forEach(function (s) { vis.observe(s); });
  }

  if (reduce) return;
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
