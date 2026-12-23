/* Dr. Flávio Toledo · interações do site (JavaScript puro, sem dependências)

   main.js carrega antes dos outros scripts (todos com defer, na ordem do layout:
   main.js, regiao.js, onde-doi.js, esporte-abas.js, premium.js) e expõe a API window.FT:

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
        (chame depois de montar ou mostrar por JS um [data-book] ou outro botão de WhatsApp).
   FT.mount(el)                      -> Promise          monta já um [data-module] (sem esperar a rolagem)

   Módulos sob demanda (3D e outros): <div data-module="knee3d" data-module-src="/assets/js/knee3d.js?v={{v:assets/js/knee3d.js}}"
        data-module-css="/assets/css/knee3d.css?v={{v:assets/css/knee3d.css}}"> (o CSS é opcional). Perto da tela o main.js
        carrega o CSS, faz import(src) e chama export default(el). data-module-state: loading | ready | error | missing.
   window.COE = window.Pastore = { reduceMotion(), loadScript(src), loadCss(href), loadGsap(),
       gpuLenta(), webgl2(), nivel3d(desenha, gl), oferecer3d(el, botao, abrir) }  (shim dos módulos; os quatro últimos: "3D leve")
  data-module-state também pode ser 'lite': o módulo 3D ficou na gravura com "Ver em 3D" (PC sem placa ou lento).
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
    var wide = window.matchMedia('(min-width:1024px)');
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
    /* a barra de baixo, o cabeçalho e o menu não têm data-msg: usam a mensagem da página (a do botão da abertura),
       para quem agenda pela barra no ombro mandar "avaliação do ombro" e não a mensagem genérica */
    var msg = a.dataset.msg;
    if (msg == null) { var p = $('main [data-book][data-msg]:not([data-msg=""])'); msg = p ? p.dataset.msg : ''; }
    if (openSheet(msg, from)) e.preventDefault();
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
  /* a 404 (.e404) conta como abertura: o botão dela fica no alto, como o de uma capa */
  var heroCtrl = $('.hero [data-book], .pg-hero [data-book], .e404 [data-book]');
  var heroBtn = heroCtrl || $('.hero, .pg-hero');
  var seen = new Set(), heroPassed = !heroBtn, heroFull = false, io = null, ioWait = false;
  /* conta como "Agendar" todo botão que abre a folha (data-book) ou leva direto ao WhatsApp (a.btn com wa.me:
     os das unidades em /consultorios/ e o "Abrir no WhatsApp" do contato em etapas), e o opt-in [data-book-ctl].
     Observa os botões, não os contêineres (.cta, #agendar), para o cabeçalho não ficar sem "Agendar".
     O rodapé (.foot) só segura a barra de baixo: os telefones dele não escondem o botão do cabeçalho. */
  var BOOK = '[data-book], [data-book-ctl], .btn--un, a.btn[href*="wa.me"], .foot';
  function ctaShown() { return !!hdrCta && getComputedStyle(hdrCta).display !== 'none'; }
  function barUpdate() {
    var busy = seen.size > 0, ctrl = heroFull || menuOpen();
    seen.forEach(function (x) { if (!x.matches('.foot') && (heroCtrl || x !== heroBtn)) ctrl = true; });
    /* até a primeira leitura do observador, a abertura com botão conta como visível: o Agendar do cabeçalho
       (que já sai escondido no HTML dessas páginas) não pisca ao carregar nem ao redimensionar */
    if (ioWait && heroCtrl) ctrl = true;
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
      ioWait = false;
      es.forEach(function (e) {
        var on = e.isIntersecting;
        if (e.target === heroBtn) {
          heroFull = !!heroCtrl && e.intersectionRatio > 0.99;
          if (heroCtrl) {
            /* o botão da abertura só conta como "Agendar" com metade dele à vista: uma tira na borda de baixo
               (celular deitado, 320 px) não é um botão que se usa, e aí a barra de baixo (ou a do cabeçalho) assume.
               Fora da tela (acima ou abaixo da dobra), a barra aparece e some quando ele entra (nunca dois "Agendar") */
            on = e.intersectionRatio >= 0.5;
            heroPassed = !on;
          } else {
            /* abertura sem botão (/duvidas/, /consultorios/): a barra só aparece depois que ela sai por cima */
            heroPassed = !on && e.boundingClientRect.bottom <= h + 1;
          }
        }
        if (on) seen.add(e.target); else seen.delete(e.target);
      });
      barUpdate();
    }, { rootMargin: '-' + h + 'px 0px 0px 0px', threshold: [0, 0.5, 1] });
    $$(BOOK).forEach(function (x) { if (!x.closest('#waBar, #menu, #hdr, dialog')) io.observe(x); });
    if (heroBtn && !heroBtn.closest('#hdr')) { io.observe(heroBtn); ioWait = true; }
    barUpdate();
  }
  var lastHdr = 0;
  window.addEventListener('resize', function () {
    var h = hdr ? Math.round(hdr.getBoundingClientRect().height) : 0;
    if (h !== lastHdr) { lastHdr = h; refreshBook(); } else barUpdate();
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
  var REG_NODES = { ombro: ['shL', 'shR'], cotovelo: ['elL', 'elR'], joelho: ['knL', 'knR'], quadril: ['hipL', 'hipR'], coluna: ['sp'], punho: ['wrL', 'wrR'], tornozelo: ['anL', 'anR'] };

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
        if (onPick && i === 0) {
          g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(k); } });
        }
        (nodes[k] = nodes[k] || []).push(g);
      });
    });
    /* toque e clique: vale a articulação mais próxima do ponto tocado (até 230 unidades do desenho, cerca de 50 px
       no celular estreito). Os pontos ficam pequenos no celular, e o quadril, a coluna e a mão ficam perto uns dos outros:
       assim cada região ganha a área inteira ao redor dela, sem um alvo roubar o do vizinho. */
    if (onPick) svg.addEventListener('click', function (e) {
      var m = svg.getScreenCTM();
      if (!m) return;
      var pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; pt = pt.matrixTransform(m.inverse());
      var best = null, bd = 230 * 230;
      Object.keys(REG_NODES).forEach(function (k) {
        REG_NODES[k].forEach(function (id) { var p = J[id], d = (p[0] - pt.x) * (p[0] - pt.x) + (p[1] - pt.y) * (p[1] - pt.y); if (d < bd) { bd = d; best = k; } });
      });
      if (best) onPick(best);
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
  /* ---------- 3D leve (docs/site-enxuto.md, seção "3D leve") ----------
     gpuLenta(): true quando o WebGL roda sem placa de vídeo (SwiftShader, "Microsoft Basic Render", llvmpipe...) ou o
     navegador avisa de grande perda de desempenho (failIfMajorPerformanceCaveat). Os módulos 3D então nem baixam o
     three.js: fica a gravura com o botão "Ver em 3D". Uma vez por sessão (sessionStorage 'ft-gpu'). webgl2(): se há WebGL 2
     (a mesma detecção; os módulos usam no lugar de criar outro contexto). Testes: ?3d=leve força o modo leve; ?3d=forcar
     ignora a detecção (para medir o FPS real e ver a sonda abaixo agir).
     nivel3d(desenha, gl): sonda curta (15 quadros, até 6 s) logo depois de o modelo ficar pronto (ainda atrás da gravura).
     Chama desenha() a cada quadro, conta só os quadros que a placa terminou (fenceSync) e devolve 'ok', 'leve'
     (< 24 fps: densidade 1) ou 'gravura' (< 15 fps: o modelo não aparece sozinho; fica a gravura com "Ver em 3D"). */
  var gpuMemo = null, gl2Memo = null;
  function detectaGpu() {
    try { var s = sessionStorage.getItem('ft-gpu'); if (/^[01][01]$/.test(s || '')) { gl2Memo = s[0] === '1'; gpuMemo = s[1] === '1'; } } catch (err) { /* sem storage */ }
    if (gpuMemo === null) {
      // Um contexto só (no SwiftShader, cada contexto WebGL custa ~300 ms da página), solto logo depois.
      gpuMemo = false; gl2Memo = false;
      var solta = function (gl) { try { var x = gl && gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } catch (err) { /* nada */ } };
      try {
        var gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
        if (gl) {
          gl2Memo = true;
          var r = String(gl.getParameter(gl.RENDERER) || '');
          if (/^webkit webgl$/i.test(r) || !r) {   // Chrome esconde o nome em RENDERER; o Firefox já entrega o nome limpo
            var ext = gl.getExtension('WEBGL_debug_renderer_info');
            if (ext) r = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
          }
          gpuMemo = /swiftshader|basic render|llvmpipe|softpipe|software/i.test(r);
          solta(gl);
        } else {
          var g2 = document.createElement('canvas').getContext('webgl2');
          if (g2) { gl2Memo = true; gpuMemo = true; solta(g2); }   // WebGL 2 só com grande perda de desempenho: software
        }
      } catch (err) { /* fica sem 3D */ }
      try { sessionStorage.setItem('ft-gpu', (gl2Memo ? '1' : '0') + (gpuMemo ? '1' : '0')); } catch (err) { /* sem storage */ }
    }
    var q = location.search;
    if (/[?&]3d=leve\b/.test(q)) gpuMemo = true;
    else if (/[?&]3d=forcar\b/.test(q)) gpuMemo = false;
  }
  function gpuLenta() { if (gpuMemo === null) detectaGpu(); return gpuMemo; }
  function webgl2() { if (gl2Memo === null) detectaGpu(); return gl2Memo; }
  function nivel3d(desenha, gl) {
    return new Promise(function (ok) {
      if (document.hidden || typeof desenha !== 'function' || !gl || typeof gl.fenceSync !== 'function') { ok('ok'); return; }
      // O canvas ainda está escondido (atrás da gravura): o navegador não segura o ritmo do rAF pela placa. Cada quadro
      // ganha uma cerca (fenceSync, WebGL 2) e só conta quando a placa o termina; no máximo 2 quadros em voo, sem travar a
      // página (nada de readPixels/finish). Os 3 primeiros quadros não contam (no Direct3D, o ANGLE ainda termina os shaders
      // nos primeiros desenhos: um engasgo de ~1 s numa placa integrada). O FPS vem da mediana dos intervalos entre os
      // 12 quadros seguintes, que ignora um engasgo isolado; a sonda para em 6 s mesmo que a placa não chegue lá.
      var cercas = [], fim = [], ini = 0, trilha = /[?&]debug\b/.test(location.search) ? (nivel3d.trilha = []) : null;   // ?debug: instantes (ms) em que cada quadro terminou
      var limpa = function () { try { cercas.forEach(function (c) { gl.deleteSync(c); }); } catch (err) { /* nada */ } cercas = []; };
      function f(now) {
        if (document.hidden) { limpa(); ok('ok'); return; }
        if (!ini) ini = now;
        try {
          while (cercas.length && gl.getSyncParameter(cercas[0], gl.SYNC_STATUS) === gl.SIGNALED) { gl.deleteSync(cercas.shift()); fim.push(now); if (trilha) trilha.push(Math.round(now - ini)); }
        } catch (err) { limpa(); ok('ok'); return; }
        if (fim.length >= 15 || now - ini > 6000) {
          var iv = [];
          for (var i = 3; i < fim.length; i++) iv.push(fim[i] - fim[i - 1]);
          iv.sort(function (x, y) { return x - y; });
          var fps = iv.length >= 4 ? 1000 / Math.max(1, iv[iv.length >> 1]) : fim.length * 1000 / (now - ini);
          nivel3d.ultimo = Math.round(fps);
          limpa();
          ok(fps < 15 ? 'gravura' : fps < 24 ? 'leve' : 'ok');
          return;
        }
        if (cercas.length < 2) {
          try { desenha(); cercas.push(gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)); gl.flush(); } catch (err) { limpa(); ok('ok'); return; }
        }
        requestAnimationFrame(f);
      }
      requestAnimationFrame(f);
    });
  }
  /* oferecer3d(el, botao, abrir): a gravura fica e o botão "Ver em 3D" (o mesmo do movimento reduzido) monta o 3D.
     Estado: 'lite' até o clique; 'loading' enquanto monta; 'ready' quando o 3D aparece; 'error' se abrir() devolver false
     (ou falhar): aí fica a gravura, como num navegador sem WebGL. O movimento reduzido não passa por aqui: lá o módulo
     fica 'ready' com a gravura e o botão "Abrir o modelo 3D" (o 'lite' é só do PC sem placa e da sonda lenta). */
  function oferecer3d(el, btn, abrir) {
    if (!btn) return false;
    el.dataset.moduleState = 'lite';
    btn.textContent = 'Ver em 3D'; btn.hidden = false;
    btn.addEventListener('click', function () {
      btn.hidden = true; el.dataset.moduleState = 'loading';
      var r; try { r = abrir(); } catch (err) { r = false; }
      Promise.resolve(r).then(function (ok) { el.dataset.moduleState = ok === false ? 'error' : 'ready'; },
        function () { el.dataset.moduleState = 'error'; });
    }, { once: true });
    return true;
  }
  var shim = Object.freeze({ reduceMotion: reduceMotion, loadScript: loadScript, loadCss: loadCss, loadGsap: loadGsap, gpuLenta: gpuLenta, webgl2: webgl2, nivel3d: nivel3d, oferecer3d: oferecer3d });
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
      .then(function () { if (m.dataset.moduleState === 'loading') m.dataset.moduleState = 'ready'; refreshBook(); })   // 'lite': o módulo ficou na gravura (3D leve)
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
