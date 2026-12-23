/* Abas de esporte: sport-esculturas.html (/esporte/, 8 esportes com as esculturas).
   Contrato: [data-sport] > [role="tablist"] (botões com data-slug) + [role="tabpanel"].
   Os painéis já estão no HTML; aqui só se mostra o escolhido. ?esporte=<slug> seleciona ao abrir; os links das regiões trazem também #esportes, e o navegador já abre nas abas.
   Nas esculturas, as imagens são loading="lazy": só a do painel visível é baixada. Antes deste script, o esporte.css
   mostra só o painel do data-want (gravado por um script curto na partial a partir de ?esporte=) ou o tênis. */
(function () {
  'use strict';
  var FT = window.FT;
  if (!FT) return;
  FT.$$('[data-sport]').forEach(function (box) {
    var list = FT.$('[role="tablist"]', box);
    var panels = FT.$$('[role="tabpanel"]', box);
    if (!list || !panels.length) return;
    function show(i, btn, user) {
      var id = btn.getAttribute('aria-controls');
      panels.forEach(function (p) {
        var on = p.id === id;
        p.hidden = !on;
        if (on && user && !FT.reduce) { p.classList.remove('is-swap'); void p.offsetWidth; p.classList.add('is-swap'); }
      });
      if (user) FT.refreshBook();
    }
    var t = FT.tabs(list, show, 'esporte');
    /* sem ?esporte na URL, mostra a aba marcada no HTML */
    var cur = 0;
    t.buttons.forEach(function (b, i) { if (b.getAttribute('aria-selected') === 'true') cur = i; });
    show(cur, t.buttons[cur], false);
    box.classList.add('is-ready');
    box.removeAttribute('data-want');
    FT.refreshBook();
    /* atalhos da abertura de /esporte/ (prancha da pista, [data-sport-go]): escolhem a aba e rolam até o painel
       escolhido (nome e queixas logo no alto; no celular o texto vem antes da escultura), sem recarregar */
    FT.$$('[data-sport-go]').forEach(function (a) {
      a.addEventListener('click', function (e) {
        var b = t.buttons.filter(function (x) { return x.dataset.slug === a.dataset.sportGo; })[0];
        var p = b && document.getElementById(b.getAttribute('aria-controls'));
        if (!b || !p) return;
        e.preventDefault();
        b.click();
        p.scrollIntoView({ behavior: FT.reduce ? 'auto' : 'smooth', block: 'start' });
        b.focus({ preventScroll: true });
      });
    });
  });
})();
