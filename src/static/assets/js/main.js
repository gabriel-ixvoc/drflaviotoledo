/* Dr. Flávio Toledo · interações do site (JavaScript puro, sem dependências)

   main.js carrega antes dos outros scripts (todos com defer, na ordem do layout:
   main.js, regiao.js, onde-doi.js, quiz.js, esporte-abas.js) e expõe a API window.FT:

   FT.$(seletor, raiz?)              -> Element|null     querySelector (raiz padrão: document)
   FT.$$(seletor, raiz?)             -> Element[]        querySelectorAll convertido em array
   FT.reduce                         -> boolean          true se o usuário pediu movimento reduzido
   FT.wa(unidade, msg?)              -> string           link wa.me da unidade ('alphaville' | 'jardins' | 'vila').
                                                         msg sem ponto final; '{u}' na msg vira "em Alphaville" etc.;
                                                         sem '{u}', a unidade é acrescentada no fim.
   FT.openSheet(msg, origem?)        -> boolean          abre a folha #bookSheet com a msg nos 3 links;
                                                         ao fechar, devolve o foco à origem. false se não abriu.
                                                         (todo [data-book] já abre a folha sozinho, usando data-msg)
   FT.tabs(lista, onSelect, param?)  -> { select(i), buttons }
        lista: elemento com [role=tab] dentro. onSelect(i, botao, doUsuario) é chamado a cada escolha.
        param (opcional): nome do parâmetro da URL. Se o botão tiver data-slug, a escolha do usuário é gravada
        com history.replaceState (?param=slug) e, ao criar, ?param=slug já seleciona a aba (sem foco nem rolagem).
        Setas, Home e End trocam de aba. select(i) escolhe sem foco e sem gravar na URL.
   FT.buildBodymap(svg, onPick?)     -> light(chaves[])
        Desenha as articulações no <svg viewBox="0 0 1024 1536">. Chaves: ombro, cotovelo, punho, coluna,
        quadril, joelho, tornozelo. Com onPick(chave), cada região vira role=button (clique, Enter, Espaço).
        light(['ombro']) acende as regiões passadas.
   FT.refreshBook()                  -> void             refaz a observação dos controles de agendar
        (chame depois de montar ou mostrar por JS um [data-book], o questionário etc.).
   FT.mount(el)                      -> Promise          monta já um [data-module] (sem esperar a rolagem)

   Módulos sob demanda (3D e outros): <div data-module="knee3d" data-module-src="/assets/js/knee3d.js?v={{v:assets/js/knee3d.js}}"
        data-module-css="/assets/css/knee3d.css?v={{v:assets/css/knee3d.css}}"> (o CSS é opcional). Perto da tela o main.js
        carrega o CSS, faz import(src) e chama export default(el). data-module-state: loading | ready | error | missing.
   window.COE = window.Pastore = { reduceMotion(), loadScript(src), loadCss(href), loadGsap() }  (shim dos módulos)
   html.reduce                       classe presente enquanto o sistema pede movimento reduzido
*/
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var NS = 'http://www.w3.org/2000/svg';
  var root = document.documentElement;
  function el(n, a, p) { var e = document.createElementNS(NS, n); for (var k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; }

  /* ---------- WhatsApp ---------- */
  var PHONES = { alphaville: '5511994654185', jardins: '5511994654185', vila: '5511984842230' };
  var UNIT_TXT = { alphaville: 'em Alphaville', jardins: 'nos Jardins', vila: 'na Vila Clementino' };
  function wa(unit, msg) {
    var base = (msg || 'Olá! Gostaria de agendar uma consulta com o Dr. Flávio Toledo').replace(/[.\s]+$/, '');
    var m = base.indexOf('{u}') > -1 ? base.replace('{u}', UNIT_TXT[unit]) + '.' : base + ' ' + UNIT_TXT[unit] + '.';
    return 'https://wa.me/' + PHONES[unit] + '?text=' + encodeURIComponent(m);
  }

  /* ---------- cabeçalho ---------- */
  var hdr = $('#hdr'), burger = $('.hdr__burger'), menu = $('#menu'), hdrCta = $('.hdr__cta');
  var rotulo = burger && $('[data-menu-rotulo]', burger);
  var hasHero = !!$('.hero, .pg-hero');
  if (hasHero) document.body.classList.add('has-hero');
  function onScroll() { hdr.classList.toggle('is-solid', window.scrollY > 24); }

  /* ---------- menu do celular (tela cheia) ---------- */
  var inertSaved = [];
  function menuOpen() { return menu && !menu.hidden; }
  function setMenu(open, focusBack) {
    if (!menu || open === menuOpen()) return;
    menu.hidden = !open;
    burger.setAttribute('aria-expanded', open ? 'true' : 'false');
    hdr.classList.toggle('is-open', open);
    $('use', burger).setAttribute('href', open ? '#i-close' : '#i-menu');
    if (rotulo) rotulo.textContent = open ? 'Fechar' : 'Menu';
    root.classList.toggle('menu-aberto', open);
    if (open) {
      inertSaved = $$('#conteudo, .foot, .skip, #waBar').map(function (e) { return [e, e.inert]; });
      inertSaved.forEach(function (p) { p[0].inert = true; });
      var first = $('a', menu); if (first) first.focus({ preventScroll: true });
    } else {
      inertSaved.forEach(function (p) { p[0].inert = p[1]; });
      inertSaved = [];
      if (focusBack !== false) burger.focus({ preventScroll: true });
    }
    barUpdate();
  }
  if (burger && menu) {
    burger.addEventListener('click', function () { setMenu(!menuOpen()); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && menuOpen()) setMenu(false); });
    $$('a:not([data-book])', menu).forEach(function (a) { a.addEventListener('click', function () { setMenu(false, false); }); });
    var wide = window.matchMedia('(min-width:1121px)');
    var onWide = function () { if (wide.matches) setMenu(false, false); };
    if (wide.addEventListener) wide.addEventListener('change', onWide); else if (wide.addListener) wide.addListener(onWide);
  }

  /* ---------- folha "onde você prefere ser atendido?" ---------- */
  var sheet = $('#bookSheet'), opener = null;
  function openSheet(msg, from) {
    if (!sheet || !sheet.showModal) return false;
    opener = from || null;
    $$('[data-unit]', sheet).forEach(function (a) { a.href = wa(a.dataset.unit, msg); });
    sheet.showModal(); barUpdate();
    return true;
  }
  if (sheet) {
    $$('[data-close]', sheet).forEach(function (b) { b.addEventListener('click', function () { sheet.close(); }); });
    sheet.addEventListener('click', function (e) { if (e.target === sheet) sheet.close(); });
    sheet.addEventListener('close', function () { barUpdate(); if (opener && opener.isConnected) opener.focus({ preventScroll: true }); });
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-book]');
    if (!a) return;
    var from = a;
    if (menu && menu.contains(a)) { setMenu(false, false); from = burger; }
    if (openSheet(a.dataset.msg || '', from)) e.preventDefault();
  });
  /* ao sair da página (View Transitions), não levar menu nem folha abertos para o retrato */
  window.addEventListener('pageswap', function () {
    setMenu(false, false);
    if (sheet && sheet.open) { opener = null; sheet.close(); }
  });

  /* ---------- barra de agendamento: nunca dois "Agendar" na tela ---------- */
  var waBar = $('#waBar');
  /* a abertura só conta como "Agendar" se tiver um botão de agendar de verdade
     (/duvidas/ e /consultorios/ não têm: lá a abertura só segura a barra, não esconde o botão do cabeçalho) */
  /* na capa conta o botão do seletor (não a linha das unidades): com só as unidades na tela, a barra ainda aparece */
  var heroCtrl = $('.hero [data-picker-go]') || $('.pg-hero [data-book]');
  var heroBtn = heroCtrl || $('.hero, .pg-hero');
  var seen = new Set(), heroPassed = !heroBtn, heroFull = false, io = null;
  /* o questionário aberto também conta (o seletor fica montado em partes: a lógica do quiz mora em quiz.js);
     observa os botões, não os contêineres (.cta, #agendar), para o cabeçalho não ficar sem "Agendar" */
  var BOOK = '[data-book], [data-picker-go], [data-' + 'quiz]:not([hidden]), .btn--un, .foot';
  function ctaShown() { return !!hdrCta && getComputedStyle(hdrCta).display !== 'none'; }
  function barUpdate() {
    var busy = seen.size > 0, ctrl = heroFull || menuOpen();
    seen.forEach(function (x) { if (!x.matches('.foot') && (heroCtrl || x !== heroBtn)) ctrl = true; });
    /* o botão do cabeçalho some enquanto houver outro "Agendar" visível (a abertura, um cartão, a seção final) */
    if (hdrCta) hdrCta.classList.toggle('is-hidden', ctrl);
    if (!waBar) return;
    var on = !busy && heroPassed && !(sheet && sheet.open) && !menuOpen() && !ctaShown();
    waBar.classList.toggle('is-on', on);
    if (!menuOpen()) waBar.inert = !on;
  }
  function refreshBook() {
    if (io) io.disconnect();
    seen.clear();
    if (!('IntersectionObserver' in window)) { heroPassed = true; barUpdate(); return; }
    var h = hdr ? Math.round(hdr.getBoundingClientRect().height) : 0;
    io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (e.target === heroBtn) {
          heroFull = !!heroCtrl && e.intersectionRatio > 0.99;
          /* passou a abertura; ou, ao carregar (celular), o botão de agendar da abertura ainda está abaixo da dobra:
             a barra aparece e some quando ele entra na tela (nunca dois "Agendar") */
          heroPassed = !e.isIntersecting && (e.boundingClientRect.bottom <= h + 1 || (!!heroCtrl && e.boundingClientRect.top >= (e.rootBounds ? e.rootBounds.bottom : window.innerHeight) - 1));
        }
        if (e.isIntersecting) seen.add(e.target); else seen.delete(e.target);
      });
      barUpdate();
    }, { rootMargin: '-' + h + 'px 0px 0px 0px', threshold: [0, 1] });
    $$(BOOK).forEach(function (x) { if (!x.closest('#waBar, #menu, #hdr, dialog')) io.observe(x); });
    if (heroBtn && !heroBtn.closest('#hdr')) io.observe(heroBtn);
    barUpdate();
  }
  var lastHdr = 0;
  window.addEventListener('resize', function () {
    var h = hdr ? Math.round(hdr.getBoundingClientRect().height) : 0;
    if (h !== lastHdr) { lastHdr = h; refreshBook(); } else barUpdate();
  });

  /* ---------- escolha do consultório (capa) ---------- */
  $$('[data-picker]').forEach(function (f) {
    var go = $('[data-picker-go]', f);
    function upd() { var u = $('input:checked', f); go.href = wa(u ? u.value : 'alphaville'); }
    f.addEventListener('change', upd); f.addEventListener('submit', function (e) { e.preventDefault(); }); upd();
  });

  /* ---------- abas com teclado (e escolha guardada na URL) ---------- */
  function tabs(list, onSelect, param) {
    var bs = $$('[role="tab"]', list);
    function sel(i, focus, user) {
      bs.forEach(function (b, j) { b.setAttribute('aria-selected', j === i ? 'true' : 'false'); b.tabIndex = j === i ? 0 : -1; });
      if (focus) bs[i].focus({ preventScroll: true });
      if (user) {
        bs[i].scrollIntoView({ inline: 'nearest', block: 'nearest' });
        if (param && bs[i].dataset.slug) {
          try { var u = new URL(location.href); u.searchParams.set(param, bs[i].dataset.slug); history.replaceState(history.state, '', u); } catch (err) { /* file:// ou URL inválida */ }
        }
      }
      onSelect(i, bs[i], !!user);
    }
    bs.forEach(function (b, i) {
      b.addEventListener('click', function () { sel(i, false, true); });
      b.addEventListener('keydown', function (e) {
        var k = e.key, n = null;
        if (k === 'ArrowRight' || k === 'ArrowDown') n = (i + 1) % bs.length;
        else if (k === 'ArrowLeft' || k === 'ArrowUp') n = (i - 1 + bs.length) % bs.length;
        else if (k === 'Home') n = 0; else if (k === 'End') n = bs.length - 1;
        if (n !== null) { e.preventDefault(); sel(n, true, true); }
      });
    });
    if (param) {
      var want = new URLSearchParams(location.search).get(param);
      if (want) { for (var i = 0; i < bs.length; i++) if (bs[i].dataset.slug === want) { sel(i); break; } }
    }
    return { select: function (i) { sel(i); }, buttons: bs };
  }

  /* ---------- mapa do corpo ---------- */
  var LABELS = { ombro: 'Ombro', cotovelo: 'Cotovelo', punho: 'Mão e punho', coluna: 'Coluna', quadril: 'Quadril', joelho: 'Joelho', tornozelo: 'Tornozelo e pé' };
  var J = { shL: [328, 322], shR: [696, 322], elL: [250, 576], elR: [774, 576], wrL: [176, 798], wrR: [848, 798], sp: [512, 666], hipL: [420, 804], hipR: [604, 804], knL: [425, 1086], knR: [599, 1086], anL: [414, 1390], anR: [610, 1390] };
  /* mesma ordem das abas do "Onde dói" (é a ordem de Tab no mapa) */
  var REG_NODES = { ombro: ['shL', 'shR'], cotovelo: ['elL', 'elR'], punho: ['wrL', 'wrR'], coluna: ['sp'], quadril: ['hipL', 'hipR'], joelho: ['knL', 'knR'], tornozelo: ['anL', 'anR'] };

  function buildBodymap(svg, onPick) {
    var nodes = {};
    Object.keys(REG_NODES).forEach(function (k) {
      REG_NODES[k].forEach(function (id, i) {
        var p = J[id], a = { 'class': 'jn', 'data-r': k, transform: 'translate(' + p[0] + ' ' + p[1] + ')' };
        if (onPick && i === 0) { a.tabindex = 0; a.role = 'button'; a['aria-label'] = LABELS[k]; }
        else a['aria-hidden'] = 'true';
        var g = el('g', a, svg);
        el('circle', { 'class': 'j-hit', r: 80 }, g);
        el('circle', { 'class': 'j-ring', r: 22 }, g);
        el('circle', { 'class': 'j-dot', r: 20 }, g);
        if (onPick) {
          g.addEventListener('click', function () { onPick(k); });
          if (i === 0) g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(k); } });
        }
        (nodes[k] = nodes[k] || []).push(g);
      });
    });
    return function light(keys) {
      Object.keys(nodes).forEach(function (k) {
        var on = keys.indexOf(k) > -1;
        nodes[k].forEach(function (g) {
          g.classList.toggle('on', on);
          if (g.getAttribute('role') === 'button') g.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      });
    };
  }

  /* mapa do corpo estático nas páginas internas (só destaca a região) */
  $$('[data-bodymap-static]').forEach(function (b) {
    var light = buildBodymap($('[data-bodymap-svg]', b), null);
    light(b.dataset.bodymapStatic.split(','));
  });

  /* ---------- certificado ---------- */
  var cert = $('#certBox');
  $$('[data-cert]').forEach(function (b) {
    b.addEventListener('click', function (e) {
      if (!cert || !cert.showModal) return;
      e.preventDefault(); cert.showModal();
    });
  });
  if (cert) {
    $('[data-close]', cert).addEventListener('click', function () { cert.close(); });
    cert.addEventListener('click', function (e) { if (e.target === cert) cert.close(); });
  }

  /* ---------- mapas sob demanda ---------- */
  $$('[data-map]').forEach(function (slot) {
    var b = $('button', slot);
    b.addEventListener('click', function () {
      var f = document.createElement('iframe');
      f.src = 'https://maps.google.com/maps?q=' + encodeURIComponent(slot.dataset.map) + '&z=16&output=embed';
      f.title = 'Mapa: ' + slot.dataset.map; f.loading = 'lazy'; f.referrerPolicy = 'no-referrer-when-downgrade';
      slot.appendChild(f); b.remove();
    });
  });

  /* ---------- glossário: estado do popover para leitor de tela ---------- */
  if (HTMLElement.prototype.hasOwnProperty('popover')) {
    $$('.termo[popovertarget]').forEach(function (b) {
      var d = document.getElementById(b.getAttribute('popovertarget'));
      if (!d) return;
      b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', d.id);
      d.addEventListener('toggle', function (e) { b.setAttribute('aria-expanded', e.newState === 'open' ? 'true' : 'false'); });
    });
  }

  /* ---------- imagem que não carregou ---------- */
  $$('img').forEach(function (i) {
    function fail() { i.style.visibility = 'hidden'; }
    i.addEventListener('error', fail);
    if (i.complete && i.getAttribute('src') && i.naturalWidth === 0) fail();
  });

  window.addEventListener('scroll', function () { requestAnimationFrame(onScroll); }, { passive: true });
  onScroll();
  lastHdr = hdr ? Math.round(hdr.getBoundingClientRect().height) : 0;
  refreshBook();

  /* ---------- grupo "Regiões" do cabeçalho (disclosure) ----------
     Botão com aria-expanded; abre e fecha no clique, Enter e Espaço. Seta para baixo abre e foca o 1º link;
     setas, Home e End andam pela lista. Esc fecha e devolve o foco ao botão; clique fora ou foco fora fecha. */
  $$('[data-regioes]').forEach(function (g) {
    var b = $('.hdr__grupo-btn', g), links = $$('.hdr__grupo-lista a', g);
    if (!b) return;
    function isOpen() { return g.classList.contains('is-open'); }
    function set(open, focusBtn) {
      g.classList.toggle('is-open', open);
      b.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (!open && focusBtn) b.focus({ preventScroll: true });
    }
    b.addEventListener('click', function () { set(!isOpen()); });
    b.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' && links.length) { e.preventDefault(); set(true); links[0].focus(); }
    });
    links.forEach(function (a, i) {
      a.addEventListener('keydown', function (e) {
        var n = null;
        if (e.key === 'ArrowDown') n = (i + 1) % links.length;
        else if (e.key === 'ArrowUp') n = (i - 1 + links.length) % links.length;
        else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = links.length - 1;
        if (n !== null) { e.preventDefault(); links[n].focus(); }
      });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && isOpen()) set(false, g.contains(document.activeElement) || document.activeElement === document.body);
    });
    document.addEventListener('click', function (e) { if (isOpen() && !g.contains(e.target)) set(false); });
    g.addEventListener('focusout', function (e) { if (isOpen() && e.relatedTarget && !g.contains(e.relatedTarget)) set(false); });
    window.addEventListener('pageswap', function () { set(false); });
  });

  /* ---------- movimento reduzido: classe html.reduce, que acompanha a preferência do sistema ---------- */
  var mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  function reduceMotion() { return mqReduce.matches; }
  function syncReduce() { root.classList.toggle('reduce', mqReduce.matches); }
  syncReduce();
  if (mqReduce.addEventListener) mqReduce.addEventListener('change', syncReduce); else if (mqReduce.addListener) mqReduce.addListener(syncReduce);

  /* ---------- carregadores (CSS, script clássico, GSAP) e o shim dos módulos 3D ----------
     Os módulos vieram de outros sites e leem window.COE / window.Pastore (reduceMotion, loadScript, loadCss, loadGsap).
     O GSAP não está no layout: só baixa por COE.loadGsap(). */
  var absUrl = function (u) { return new URL(u, location.href).href; };
  var cssDone = {}, jsDone = {};
  function loadCss(href) {
    if (!href) return Promise.resolve();
    var key = absUrl(href);
    if (cssDone[key]) return cssDone[key];
    cssDone[key] = new Promise(function (ok) {
      var has = $$('link[rel="stylesheet"]').some(function (l) { return l.href === key; });
      if (has) { ok(); return; }
      var l = document.createElement('link');
      l.rel = 'stylesheet'; l.href = href; l.onload = ok; l.onerror = ok;
      document.head.appendChild(l);
    });
    return cssDone[key];
  }
  function loadScript(src) {
    var key = absUrl(src);
    if (jsDone[key]) return jsDone[key];
    jsDone[key] = new Promise(function (ok, fail) {
      var s = document.createElement('script');
      s.src = src; s.onload = ok; s.onerror = function () { delete jsDone[key]; fail(new Error('falhou ao carregar ' + src)); };
      document.head.appendChild(s);
    });
    return jsDone[key];
  }
  function loadGsap() {
    return loadScript('/assets/vendor/gsap.min.js?v=3.12.7').then(function () { return loadScript('/assets/vendor/ScrollTrigger.min.js?v=3.12.7'); }).then(function () {
      if (window.gsap && window.ScrollTrigger) window.gsap.registerPlugin(window.ScrollTrigger);
      return window.gsap;
    });
  }
  var shim = Object.freeze({ reduceMotion: reduceMotion, loadScript: loadScript, loadCss: loadCss, loadGsap: loadGsap });
  window.COE = shim; window.Pastore = shim;

  /* ---------- módulos sob demanda: <div data-module="x" data-module-src="/assets/js/x.js?v=…" [data-module-css="…"]>
     Perto da tela: loadCss(css), import(src) e default(el), num momento ocioso. Estado em data-module-state:
     loading | ready | error | missing. Os 3D (HEAVY) montam a 250 px da tela; os outros, a 600 px; sem IntersectionObserver,
     montam na hora. Os erros "sem WebGL" e "economia de dados" são esperados (fica a gravura) e não vão ao console. */
  var dynImport = null;
  try { dynImport = new Function('u', 'return import(u)'); } catch (err) { dynImport = null; }   // navegador sem import(): fica a alternativa estática
  var idle = function (fn) { if ('requestIdleCallback' in window) window.requestIdleCallback(fn, { timeout: 600 }); else setTimeout(fn, 60); };
  var HEAVY = ['shoulder3d', 'knee3d', 'hip3d', 'spine3d', 'mao3d'];
  function mount(m) {
    if (!m || m.dataset.moduleState) return Promise.resolve();
    var src = m.dataset.moduleSrc;
    if (!src || !dynImport) { m.dataset.moduleState = 'missing'; return Promise.resolve(); }
    m.dataset.moduleState = 'loading';
    return loadCss(m.dataset.moduleCss)
      .then(function () { return dynImport(absUrl(src)); })
      .then(function (mod) { return new Promise(function (ok) { idle(ok); }).then(function () { return mod.default(m); }); })
      .then(function () { m.dataset.moduleState = 'ready'; refreshBook(); })
      .catch(function (err) {
        m.dataset.moduleState = 'error';
        if (!/sem WebGL|economia de dados/.test(err && err.message)) console.warn('[módulo ' + m.dataset.module + ']', err);
      });
  }
  var mods = $$('[data-module]');
  if (mods.length) {
    if ('IntersectionObserver' in window) {
      var watch = function (margin) {
        return new IntersectionObserver(function (es, obs) {
          es.forEach(function (e) { if (e.isIntersecting) { obs.unobserve(e.target); mount(e.target); } });
        }, { rootMargin: margin + ' 0px' });
      };
      var near = watch('600px'), close = watch('250px');
      mods.forEach(function (m) { (HEAVY.indexOf(m.dataset.module) > -1 ? close : near).observe(m); });
    } else mods.forEach(mount);
  }

  window.FT = { $: $, $$: $$, reduce: reduce, wa: wa, openSheet: openSheet, tabs: tabs, buildBodymap: buildBodymap, refreshBook: refreshBook, mount: mount };
})();
