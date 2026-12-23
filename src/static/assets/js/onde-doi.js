/* Onde dói? (home). Os 7 painéis estão no HTML; aqui só se mostra o da aba escolhida.
   Abas e ilustração do corpo escolhem a mesma região; ?regiao=<chave> abre a região pedida, sem rolar.
   Abaixo de 1024 px, a ficha escolhida sobe até caber inteira na tela (sem pular se já está à vista). */
(function () {
  'use strict';
  var FT = window.FT;
  var od = FT && FT.$('#onde-doi');
  if (!od) return;
  var chips = FT.$('[data-od-chips]', od), svg = FT.$('[data-bodymap-svg]', od);
  var panels = FT.$$('.od__card[role="tabpanel"]', od);
  if (!chips || !panels.length) return;
  var light = function () {}, t;

  function swap(p) {
    if (!p || FT.reduce) return;
    p.classList.remove('is-swap'); void p.offsetWidth; p.classList.add('is-swap');
  }
  /* abaixo de 1024 px: depois da escolha, a ficha inteira (nome, sinais e "Ver tudo") fica à vista, entre o cabeçalho
     e a barra de agendar; se não cabe, o nome dela vai para logo abaixo do cabeçalho */
  function reveal(p) {
    if (!p || window.innerWidth >= 1024) return;
    var r = p.getBoundingClientRect(), hdr = FT.$('#hdr'), bar = FT.$('#waBar');
    var top = (hdr ? hdr.getBoundingClientRect().bottom : 0) + 12;
    var bottom = window.innerHeight - (bar && bar.classList.contains('is-on') ? bar.offsetHeight : 0) - 12;
    var dy = 0;
    if (r.bottom > bottom) dy = Math.min(r.bottom - bottom, r.top - top);
    else if (r.top < top) dy = r.top - top;
    if (Math.abs(dy) > 4) window.scrollBy({ top: dy, behavior: FT.reduce ? 'auto' : 'smooth' });
  }

  function show(i, btn, user) {
    var k = btn.dataset.slug, cur = null;
    panels.forEach(function (p) {
      var on = p.dataset.panel === k;
      p.hidden = !on;
      if (on) cur = p;
    });
    light([k]);
    if (user && cur) { swap(cur); reveal(cur); FT.refreshBook(); }
    return cur;
  }

  t = FT.tabs(chips, show, 'regiao');
  if (svg) light = FT.buildBodymap(svg, function (k) {
    var i = t.buttons.map(function (b) { return b.dataset.slug; }).indexOf(k);
    if (i < 0) return;
    /* escolha pelo corpo: seleciona a aba, grava ?regiao e leva o painel à vista no celular */
    t.select(i);
    var b = t.buttons[i], p = FT.$('#' + b.getAttribute('aria-controls'));
    try { var u = new URL(location.href); u.searchParams.set('regiao', k); history.replaceState(history.state, '', u); } catch (err) { /* file:// */ }
    swap(p); reveal(p);
    FT.refreshBook();
  });

  var cur = 0;
  t.buttons.forEach(function (b, i) { if (b.getAttribute('aria-selected') === 'true') cur = i; });
  show(cur, t.buttons[cur], false);
  od.classList.add('is-ready');
  FT.refreshBook();
})();
