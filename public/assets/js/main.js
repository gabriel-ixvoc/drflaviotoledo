/* Dr. Flávio Toledo · interações do site (JavaScript puro, sem dependências) */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var NS = 'http://www.w3.org/2000/svg';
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
  var hdr = $('#hdr'), burger = $('.hdr__burger'), menu = $('#menu');
  var hasHero = !!$('.hero, .pg-hero');
  if (hasHero) document.body.classList.add('has-hero');
  function onScroll() {
    var y = window.scrollY;
    hdr.classList.toggle('is-solid', y > 24);
    waBarUpdate();
  }
  burger.addEventListener('click', function () {
    var open = menu.hidden;
    menu.hidden = !open; burger.setAttribute('aria-expanded', open); hdr.classList.toggle('is-open', open);
    burger.setAttribute('aria-label', open ? 'Fechar menu' : 'Abrir menu');
    $('use', burger).setAttribute('href', open ? '#i-close' : '#i-menu');
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !menu.hidden) { burger.click(); burger.focus(); } });
  $$('a', menu).forEach(function (a) { a.addEventListener('click', function () { if (!menu.hidden) burger.click(); }); });

  /* ---------- barra de agendamento ---------- */
  var waBar = $('#waBar'), stopAt = $$('.cta, #agendar, .foot');
  function waBarUpdate() {
    if (!waBar) return;
    var vh = window.innerHeight, past = window.scrollY > vh * 0.7;
    var covered = stopAt.some(function (s) { var r = s.getBoundingClientRect(); return r.top < vh && r.bottom > 0; });
    var sheetOpen = sheet && sheet.open;
    waBar.classList.toggle('is-on', past && !covered && !sheetOpen && menu.hidden);
  }

  /* ---------- folha "onde você prefere ser atendido?" ---------- */
  var sheet = $('#bookSheet'), opener = null;
  function openSheet(msg, from) {
    if (!sheet || !sheet.showModal) return false;
    opener = from;
    $$('[data-unit]', sheet).forEach(function (a) { a.href = wa(a.dataset.unit, msg); });
    sheet.showModal(); waBarUpdate();
    return true;
  }
  if (sheet) {
    $$('[data-close]', sheet).forEach(function (b) { b.addEventListener('click', function () { sheet.close(); }); });
    sheet.addEventListener('click', function (e) { if (e.target === sheet) sheet.close(); });
    sheet.addEventListener('close', function () { waBarUpdate(); if (opener) opener.focus({ preventScroll: true }); });
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-book]');
    if (!a) return;
    if (openSheet(a.dataset.msg || '', a)) e.preventDefault();
  });

  /* ---------- escolha do consultório (capa) ---------- */
  $$('[data-picker]').forEach(function (f) {
    var go = $('[data-picker-go]', f);
    function upd() { var u = $('input:checked', f); go.href = wa(u ? u.value : 'alphaville'); }
    f.addEventListener('change', upd); f.addEventListener('submit', function (e) { e.preventDefault(); }); upd();
  });

  /* ---------- abas com teclado ---------- */
  function tabs(list, onSelect) {
    var bs = $$('[role="tab"]', list);
    function sel(i, focus) {
      bs.forEach(function (b, j) { b.setAttribute('aria-selected', j === i ? 'true' : 'false'); b.tabIndex = j === i ? 0 : -1; });
      if (focus) bs[i].focus();
      onSelect(i, bs[i]);
    }
    bs.forEach(function (b, i) {
      b.addEventListener('click', function () { sel(i); });
      b.addEventListener('keydown', function (e) {
        var k = e.key, n = null;
        if (k === 'ArrowRight' || k === 'ArrowDown') n = (i + 1) % bs.length;
        else if (k === 'ArrowLeft' || k === 'ArrowUp') n = (i - 1 + bs.length) % bs.length;
        else if (k === 'Home') n = 0; else if (k === 'End') n = bs.length - 1;
        if (n !== null) { e.preventDefault(); sel(n, true); }
      });
    });
    return { select: function (i) { sel(i); }, buttons: bs };
  }

  /* ---------- onde dói ---------- */
  var REGIONS = {
    ombro: { n: 'Ombro', g: 'do ombro', page: '/ombro/', line: 'A articulação de maior amplitude do corpo e o centro da carreira do Dr. Flávio.', s: ['Dor ao levantar o braço ou ao dormir sobre o lado', 'Perda de força para alcançar objetos', 'Ombro que trava ou parece sair do lugar'], t: ['Fisioterapia e medicação', 'Infiltração, quando indicada', 'Artroscopia e prótese, se necessário'] },
    cotovelo: { n: 'Cotovelo', g: 'do cotovelo', page: '/cotovelo/', line: 'Dor ao segurar a raquete, carregar peso ou estender o braço.', s: ['Dor na parte de fora ou de dentro do cotovelo', 'Fraqueza para apertar ou girar objetos', 'Estalo ou bloqueio ao dobrar o braço'], t: ['Repouso relativo e fisioterapia', 'Infiltração, quando indicada', 'Artroscopia ou reparo do tendão, se necessário'] },
    punho: { n: 'Punho e mão', g: 'do punho e da mão', line: 'Formigamento, dedos que travam ou dor ao digitar.', s: ['Formigamento nos dedos, pior à noite', 'Dedo que trava ao dobrar', 'Dor ao apoiar a mão depois de uma queda'], t: ['Órtese e fisioterapia', 'Infiltração, quando indicada', 'Cirurgia, nos casos que pedem'] },
    coluna: { n: 'Coluna', g: 'da coluna', line: 'Dor lombar, dor no pescoço e hérnia de disco.', s: ['Dor nas costas que piora ao ficar sentado', 'Dor que desce para a perna ou o braço', 'Rigidez ao acordar'], t: ['Tratamento conservador', 'Fisioterapia e reforço muscular', 'Encaminhamento ao especialista, quando necessário'] },
    quadril: { n: 'Quadril', g: 'do quadril', line: 'Dor ao caminhar, subir escadas ou dormir de lado.', s: ['Dor na virilha ao caminhar', 'Dificuldade para calçar meias', 'Dor na lateral ao deitar'], t: ['Fisioterapia e medicação', 'Infiltração, quando indicada', 'Artroscopia ou prótese, se necessário'] },
    joelho: { n: 'Joelho', g: 'do joelho', line: 'Menisco, ligamentos e cartilagem.', s: ['Dor ao subir e descer escadas', 'Inchaço depois do esporte', 'Sensação de falseio ou travamento'], t: ['Fisioterapia e reforço muscular', 'Infiltração, quando indicada', 'Artroscopia ou reconstrução, se necessário'] },
    tornozelo: { n: 'Tornozelo e pé', g: 'do tornozelo e do pé', page: '/tornozelo-e-pe/', line: 'Entorses que se repetem e dor ao caminhar.', s: ['Tornozelo que vira com facilidade', 'Dor no calcanhar ao dar os primeiros passos', 'Dor e inchaço depois de uma entorse'], t: ['Fisioterapia e fortalecimento', 'Órtese ou palmilha, quando indicada', 'Artroscopia ou reconstrução, se necessário'] }
  };
  var ORDER = ['ombro', 'cotovelo', 'punho', 'coluna', 'quadril', 'joelho', 'tornozelo'];
  var J = { shL: [328, 322], shR: [696, 322], elL: [250, 576], elR: [774, 576], wrL: [176, 798], wrR: [848, 798], sp: [512, 666], hipL: [420, 804], hipR: [604, 804], knL: [425, 1086], knR: [599, 1086], anL: [414, 1390], anR: [610, 1390] };
  var REG_NODES = { ombro: ['shL', 'shR'], cotovelo: ['elL', 'elR'], coluna: ['sp'], quadril: ['hipL', 'hipR'], punho: ['wrL', 'wrR'], joelho: ['knL', 'knR'], tornozelo: ['anL', 'anR'] };
  var currentRegion = 'ombro';

  function buildBodymap(svg, onPick) {
    var nodes = {};
    Object.keys(REG_NODES).forEach(function (k) {
      REG_NODES[k].forEach(function (id, i) {
        var p = J[id], a = { 'class': 'jn', 'data-r': k, transform: 'translate(' + p[0] + ' ' + p[1] + ')' };
        if (onPick && i === 0) { a.tabindex = 0; a.role = 'button'; a['aria-label'] = REGIONS[k].n; }
        else a['aria-hidden'] = 'true';
        var g = el('g', a, svg);
        el('circle', { 'class': 'j-hit', r: 62 }, g);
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
      Object.keys(nodes).forEach(function (k) { nodes[k].forEach(function (g) { g.classList.toggle('on', keys.indexOf(k) > -1); }); });
    };
  }

  var od = $('#onde-doi');
  if (od) (function () {
    var svg = $('[data-bodymap-svg]', od), card = $('[data-od-card]', od), chipsEl = $('[data-od-chips]', od);
    var t = tabs(chipsEl, function (i) { show(ORDER[i], true); });
    var light = buildBodymap(svg, function (k) { t.select(ORDER.indexOf(k)); if (window.innerWidth < 1024) card.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' }); });
    function li(a) { return a.map(function (x) { return '<li>' + x + '</li>'; }).join(''); }
    function show(k, anim) {
      currentRegion = k; light([k]);
      var d = REGIONS[k], msg = 'Olá! Gostaria de agendar uma avaliação ' + d.g + ' com o Dr. Flávio Toledo';
      card.innerHTML = '<h3 class="od__name">' + d.n + '</h3><p class="od__line">' + d.line + '</p>' +
        '<div class="od__cols"><div><h4>Sinais comuns</h4><ul>' + li(d.s) + '</ul></div><div><h4>Caminhos de tratamento</h4><ul>' + li(d.t) + '</ul></div></div>' +
        '<div class="od__go"><a class="btn" href="' + wa('alphaville', msg) + '" data-book data-msg="' + msg + '"><svg aria-hidden="true"><use href="#i-wa"/></svg>Agendar avaliação ' + d.g + '</a>' +
        (d.page ? '<a class="link" href="' + d.page + '">Saiba mais sobre ' + (k === 'tornozelo' ? 'tornozelo e pé' : 'o ' + d.n.toLowerCase()) + '<svg aria-hidden="true"><use href="#i-arrow"/></svg></a>' : '') + '</div>';
      if (anim && !reduce) { card.classList.remove('is-swap'); void card.offsetWidth; card.classList.add('is-swap'); }
    }
    light(['ombro']);
  })();

  /* mapa do corpo estático nas páginas internas (só destaca a região) */
  $$('[data-bodymap-static]').forEach(function (b) {
    var light = buildBodymap($('[data-bodymap-svg]', b), null);
    light(b.dataset.bodymapStatic.split(','));
  });

  /* ---------- questionário ---------- */
  var quiz = $('[data-quiz]');
  if (quiz) (function () {
    var steps = $$('[data-step]', quiz), bars = $$('.quiz__progress li', quiz), back = $('[data-quiz-back]', quiz), i = 0;
    var openBtn = $('[data-quiz-open]');
    function go(n) {
      i = n;
      steps.forEach(function (s, j) { s.hidden = j !== n; });
      bars.forEach(function (b, j) { b.classList.toggle('on', j <= n); });
      back.hidden = n === 0 || n === 4;
      if (n === 4) summarize();
      var f = steps[n].querySelector('input:checked') || steps[n].querySelector('input, a, button');
      if (f && quiz.contains(document.activeElement)) f.focus({ preventScroll: true });
    }
    function val(name) { var c = $('input[name="' + name + '"]:checked', quiz); return c ? c.value : ''; }
    function summarize() {
      var NO = { 'ombro': 'no ombro', 'cotovelo': 'no cotovelo', 'punho e mão': 'no punho e na mão', 'coluna': 'na coluna', 'quadril': 'no quadril', 'joelho': 'no joelho', 'tornozelo e pé': 'no tornozelo e no pé' };
      var onde = NO[val('q-regiao')] || '';
      var msg = 'Olá! Gostaria de agendar uma consulta com o Dr. Flávio Toledo {u}. Sinto dor ' + onde + ', ' + val('q-tempo') + ', ' + val('q-inicio') + '; ' + val('q-exame');
      $('[data-quiz-summary]', quiz).textContent = 'Dor ' + onde + ', ' + val('q-tempo') + ', ' + val('q-inicio') + '. Exames: ' + val('q-exame') + '.';
      var send = $('[data-quiz-send]', quiz); send.dataset.msg = msg; send.href = wa('alphaville', msg);
    }
    quiz.addEventListener('change', function (e) { var s = e.target.closest('[data-step]'); if (s) setTimeout(function () { go(+s.dataset.step + 1); }, reduce ? 0 : 220); });
    back.addEventListener('click', function () { go(Math.max(0, i - 1)); });
    $('[data-quiz-restart]', quiz).addEventListener('click', function () { $$('input', quiz).forEach(function (x) { x.checked = false; }); go(0); });
    $('[data-quiz-close]', quiz).addEventListener('click', function () { quiz.hidden = true; if (openBtn) { openBtn.hidden = false; openBtn.focus(); } });
    if (openBtn) openBtn.addEventListener('click', function () {
      quiz.hidden = false; openBtn.hidden = true;
      var REG_VAL = { ombro: 'ombro', cotovelo: 'cotovelo', punho: 'punho e mão', coluna: 'coluna', quadril: 'quadril', joelho: 'joelho', tornozelo: 'tornozelo e pé' };
      var r = $('input[name="q-regiao"][value="' + REG_VAL[currentRegion] + '"]', quiz);
      if (r) { r.checked = true; go(1); } else go(0);
      quiz.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      setTimeout(function () { var f = steps[i].querySelector('input'); if (f) f.focus({ preventScroll: true }); }, reduce ? 0 : 450);
    });
  })();

  /* ---------- esportes ---------- */
  var SPORTS = [
    { m: 'tênis ou beach tennis', j: 'Ombro · cotovelo · tornozelo', line: 'No saque e na areia, o esforço recai sobre ombro, cotovelo e tornozelo.', i: ['Cotovelo de tenista', 'Tendinite do manguito', 'Entorse de tornozelo'] },
    { m: 'golfe', j: 'Ombro · cotovelo · coluna', line: 'A rotação do swing cobra da lombar e dos tendões do braço.', i: ['Cotovelo de golfista', 'Lombalgia', 'Lesão do manguito'] },
    { m: 'corrida', j: 'Joelho · tornozelo · quadril', line: 'O impacto repetido aparece primeiro no joelho e no tornozelo.', i: ['Dor na frente do joelho', 'Tendinite de Aquiles', 'Fascite plantar'] },
    { m: 'ciclismo', j: 'Ombro · punho · joelho', line: 'As quedas atingem ombro e punho. As horas de pedal cobram do joelho.', i: ['Fratura da clavícula', 'Luxação do ombro', 'Fratura do punho'] },
    { m: 'musculação', j: 'Ombro · coluna', line: 'Quando carga e técnica saem do equilíbrio, ombro e coluna avisam.', i: ['Lesão do manguito', 'Instabilidade do ombro', 'Dor lombar'] },
    { m: 'futebol', j: 'Joelho · tornozelo', line: 'Arranques e contato exigem muito de joelhos e tornozelos.', i: ['Ligamento cruzado anterior', 'Lesão do menisco', 'Entorse de tornozelo'] }
  ];
  $$('[data-sport]').forEach(function (box) {
    var card = $('[data-sport-card]', box), go = $('[data-sport-go]', box);
    tabs($('[role="tablist"]', box), function (i) {
      var s = SPORTS[i], msg = 'Olá! Pratico ' + s.m + ' e gostaria de agendar uma avaliação com o Dr. Flávio Toledo';
      $('[data-sport-joints]', box).textContent = s.j;
      $('[data-sport-line]', box).textContent = s.line;
      $('[data-sport-inj]', box).innerHTML = s.i.map(function (x) { return '<li>' + x + '</li>'; }).join('');
      go.dataset.msg = msg; go.href = wa('alphaville', msg);
      if (!reduce) { card.classList.remove('is-swap'); void card.offsetWidth; card.classList.add('is-swap'); }
    });
  });

  /* ---------- índice lateral ---------- */
  var toc = $('.toc');
  if (toc && 'IntersectionObserver' in window) {
    var links = $$('a', toc), map = {};
    links.forEach(function (a) { var t = document.getElementById(a.hash.slice(1)); if (t) map[t.id] = a; });
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { links.forEach(function (a) { a.classList.remove('on'); }); if (map[e.target.id]) map[e.target.id].classList.add('on'); } });
    }, { rootMargin: '-30% 0px -60% 0px' });
    Object.keys(map).forEach(function (id) { io.observe(document.getElementById(id)); });
    if (links[0]) links[0].classList.add('on');
  }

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

  /* ---------- imagem que não carregou ---------- */
  $$('img').forEach(function (i) {
    function fail() { i.style.visibility = 'hidden'; }
    i.addEventListener('error', fail);
    if (i.complete && i.getAttribute('src') && i.naturalWidth === 0) fail();
  });

  window.addEventListener('scroll', function () { requestAnimationFrame(onScroll); }, { passive: true });
  window.addEventListener('resize', waBarUpdate);
  onScroll();
})();
