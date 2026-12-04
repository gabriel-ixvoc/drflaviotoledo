/* Onde dói? (home). Os 7 painéis estão no HTML; aqui só se mostra o da aba escolhida.
   Abas e ilustração do corpo escolhem a mesma região; ?regiao=<chave> abre a região pedida, sem rolar. */
(function () {
  'use strict';
  var FT = window.FT;
  var od = FT && FT.$('#onde-doi');
  if (!od) return;
  var chips = FT.$('[data-od-chips]', od), svg = FT.$('[data-bodymap-svg]', od);
  var panels = FT.$$('.od__card[role="tabpanel"]', od);
  if (!chips || !panels.length) return;
  var light = function () {}, t;

  function show(i, btn, user) {
    var k = btn.dataset.slug, cur = null;
    panels.forEach(function (p) {
      var on = p.dataset.panel === k;
      p.hidden = !on;
      if (on) cur = p;
    });
    light([k]);
    /* o questionário só aproveita a região se a pessoa a escolheu (data-escolha) */
    if (user) chips.dataset.escolha = k;
    if (user && cur) {
      if (!FT.reduce) { cur.classList.remove('is-swap'); void cur.offsetWidth; cur.classList.add('is-swap'); }
      FT.refreshBook();
    }
    return cur;
  }

  t = FT.tabs(chips, show, 'regiao');
  if (svg) light = FT.buildBodymap(svg, function (k) {
    var i = t.buttons.map(function (b) { return b.dataset.slug; }).indexOf(k);
    if (i < 0) return;
    /* escolha pelo corpo: seleciona sem rolar a lista de abas, grava ?regiao e leva o painel à vista no celular */
    t.select(i);
    chips.dataset.escolha = k;
    var b = t.buttons[i], p = FT.$('#' + b.getAttribute('aria-controls'));
    try { var u = new URL(location.href); u.searchParams.set('regiao', k); history.replaceState(history.state, '', u); } catch (err) { /* file:// */ }
    if (chips.scrollWidth > chips.clientWidth) chips.scrollLeft += b.getBoundingClientRect().left - chips.getBoundingClientRect().left - 20;
    if (p && !FT.reduce) { p.classList.remove('is-swap'); void p.offsetWidth; p.classList.add('is-swap'); }
    FT.refreshBook();
    if (p && window.innerWidth < 1024) p.scrollIntoView({ behavior: FT.reduce ? 'auto' : 'smooth', block: 'nearest' });
  });

  var pedida = new URLSearchParams(location.search).get('regiao');
  if (pedida && t.buttons.some(function (b) { return b.dataset.slug === pedida; })) chips.dataset.escolha = pedida;
  var cur = 0;
  t.buttons.forEach(function (b, i) { if (b.getAttribute('aria-selected') === 'true') cur = i; });
  show(cur, t.buttons[cur], false);
  od.classList.add('is-ready');
  FT.refreshBook();
})();
