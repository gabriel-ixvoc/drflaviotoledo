/* Abas de esporte (partial sport-picker.html, na home e em /esporte/).
   Os painéis já estão no HTML; aqui só se mostra o escolhido. ?esporte=<slug> seleciona ao abrir, sem rolar. */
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
    FT.refreshBook();
  });
})();
