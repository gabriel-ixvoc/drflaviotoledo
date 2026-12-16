/* Dr. Flávio Toledo · páginas de região (ombro, cotovelo, joelho, quadril, coluna, mão e punho, tornozelo e pé, esporte, tratamentos)
   Usa window.FT (main.js). Sem JS, as condições ficam abertas e os dois índices funcionam como links comuns.
   - Índice "Nesta página": marca a seção atual (.on e aria-current="true") no índice lateral (.toc, a partir de 1280 px)
     e no recolhível (.toc-m, abaixo de 1280 px), e escreve o nome dela no <summary> do .toc-m.
     O índice lateral some enquanto a seção final (.cta) ou o rodapé estão na tela.
   - Condições (details.cond): abaixo de 1024 px começam fechadas, menos a do endereço (#capsulite etc.);
     no computador ficam sempre abertas. Link interno, hashchange e clique no índice abrem a de destino antes de rolar. */
(function () {
  'use strict';
  var FT = window.FT;
  if (!FT) return;
  var $ = FT.$, $$ = FT.$$;
  var mobile = window.matchMedia('(max-width:1023px)');
  var conds = $$('details.cond');

  function byHash(hash) {
    if (!hash || hash.length < 2) return null;
    try { return document.getElementById(decodeURIComponent(hash.slice(1))); } catch (e) { return null; }
  }
  function openFor(el) {
    var d = el && el.closest('details.cond');
    if (d && !d.open) d.open = true;
  }

  /* ---------- condições em acordeão ---------- */
  if (conds.length) {
    var setup = function () {
      if (mobile.matches) {
        var t = byHash(location.hash), keep = t && t.closest('details.cond');
        conds.forEach(function (d) { d.open = d === keep; });
      } else {
        conds.forEach(function (d) { d.open = true; });
      }
    };
    setup();
    /* fechar as de cima muda a posição: realinha com a condição do endereço */
    var first = byHash(location.hash);
    if (first && mobile.matches) first.scrollIntoView({ block: 'start', behavior: 'instant' });
    if (mobile.addEventListener) mobile.addEventListener('change', setup); else if (mobile.addListener) mobile.addListener(setup);
    /* no computador o título não fecha a condição */
    conds.forEach(function (d) {
      var s = $('summary', d);
      if (s) s.addEventListener('click', function (e) { if (!mobile.matches) e.preventDefault(); });
    });
  }
  /* links internos (índice, chamadas no texto): abre o destino antes de o navegador rolar */
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a) return;
    openFor(byHash(a.getAttribute('href')));
    var m = a.closest('details.toc-m');
    if (m) m.open = false;
  }, true);
  window.addEventListener('hashchange', function () { openFor(byHash(location.hash)); });

  /* ---------- índice "Nesta página" ---------- */
  var toc = $('.rg > .toc'), tocM = $('.toc-m');
  var links = $$('.rg > .toc a[href^="#"], .toc-m__list a[href^="#"]');
  var cur = $('[data-toc-cur]');
  var ids = [], targets = [];
  links.forEach(function (a) {
    var id = a.getAttribute('href').slice(1);
    if (ids.indexOf(id) > -1) return;
    var t = document.getElementById(id);
    if (t) { ids.push(id); targets.push(t); }
  });
  function mark(id) {
    var label = '';
    links.forEach(function (a) {
      var on = a.getAttribute('href') === '#' + id;
      a.classList.toggle('on', on);
      if (on) { a.setAttribute('aria-current', 'true'); label = a.textContent.trim(); } else a.removeAttribute('aria-current');
    });
    if (cur) cur.textContent = label ? ': ' + label : '';
  }

  /* rolagem que salta (Home, End, voltar ao topo): sem seção na faixa, vale a última cujo topo já passou de 40% da tela;
     antes da 1ª seção, nenhuma fica marcada */
  function byPos() {
    /* linha de leitura: logo abaixo das faixas fixas (topo e "Nesta página") mais 10% da tela (até 80 px) */
    var sum = tocM && $('summary', tocM), bar = sum && sum.offsetParent ? sum.getBoundingClientRect().bottom : (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hdr')) || 72);
    var lim = Math.max(0, bar) + Math.min(80, window.innerHeight * 0.1), last = null;
    targets.forEach(function (t) { if (t.getBoundingClientRect().top < lim) last = t; });
    if (last && last.getBoundingClientRect().bottom < 0) last = null;
    mark(last ? last.id : '');
  }
  /* marca sempre pela posição: com as condições fechadas no celular, várias cabem na mesma faixa e a "última na faixa"
     apontava a seção seguinte à que está sendo lida */
  if (targets.length) {
    var tick = false;
    var onScroll = function () { if (tick) return; tick = true; requestAnimationFrame(function () { tick = false; byPos(); }); };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    document.addEventListener('toggle', onScroll, true);
    byPos();
  }

  /* o índice lateral sai de cena quando a seção final ou o rodapé aparecem */
  if (toc && 'IntersectionObserver' in window) {
    var ends = $$('.cta, .foot'), shown = new Set();
    var endIo = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) shown.add(e.target); else shown.delete(e.target); });
      toc.classList.toggle('is-off', shown.size > 0);
    });
    ends.forEach(function (el) { endIo.observe(el); });
  }

  /* sobre um capítulo azul-noite (3D, esporte), o índice lateral troca para a variante escura (.is-dark, completo.css) */
  var navys = toc ? $$('.rg__main > .sec--navy') : [];
  if (navys.length) {
    var darkRaf = 0;
    var darkChk = function () {
      darkRaf = 0;
      if (!toc.offsetParent) return;
      var r = toc.getBoundingClientRect(), y = r.top + Math.min(r.height, 240) / 2;
      toc.classList.toggle('is-dark', navys.some(function (s) { var b = s.getBoundingClientRect(); return b.top <= y && b.bottom >= y; }));
    };
    var darkAsk = function () { if (!darkRaf) darkRaf = requestAnimationFrame(darkChk); };
    window.addEventListener('scroll', darkAsk, { passive: true });
    window.addEventListener('resize', darkAsk);
    darkChk();
  }

  /* altura da faixa "Nesta página" (só o <summary>, que fica preso sob o cabeçalho) em --toc-m-h no :root:
     completo.css soma ao --header-h, o topo seguro dos módulos 3D. Some (0) quando o .toc-m não aparece (1280 px ou mais). */
  if (tocM) {
    var tocSum = $('summary', tocM), lastTocH = -1;
    var pubToc = function () {
      var h = tocSum && tocSum.offsetParent ? Math.round(tocSum.getBoundingClientRect().height) : 0;
      if (h !== lastTocH) { lastTocH = h; document.documentElement.style.setProperty('--toc-m-h', h + 'px'); }
    };
    pubToc();
    window.addEventListener('resize', pubToc);
    if ('ResizeObserver' in window && tocSum) new ResizeObserver(pubToc).observe(tocSum);
  }

  /* índice recolhível: fecha com Esc e ao tocar fora */
  if (tocM) {
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && tocM.open) { tocM.open = false; var s = $('summary', tocM); if (s) s.focus({ preventScroll: true }); }
    });
    document.addEventListener('click', function (e) { if (tocM.open && !tocM.contains(e.target)) tocM.open = false; });
  }
})();
