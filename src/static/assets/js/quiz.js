/* Questionário "Antes da consulta" (partial quiz.html). Funciona com várias instâncias na mesma página.
   - Fechado: abre pelo [data-quiz-open] da mesma seção; a região inicial vem da aba ativa do Onde dói.
   - Aberto: [data-quiz-aberto] no próprio [data-quiz] ou num elemento que o envolve (sem abrir nem fechar).
   O texto mostrado na prévia sai do mesmo link que o botão abre (FT.wa), então os dois são sempre iguais.
   O formulário de contato (contato-etapas.html) também leva data-quiz="contato", só para contar como "Agendar"
   na regra do main.js (nunca dois na tela); a lógica dele mora em contato.js, então fica de fora daqui. */
(function () {
  'use strict';
  var FT = window.FT;
  if (!FT) return;
  var $ = FT.$, $$ = FT.$$;
  var NO = { ombro: 'no ombro', cotovelo: 'no cotovelo', punho: 'na mão e no punho', coluna: 'na coluna', quadril: 'no quadril', joelho: 'no joelho', tornozelo: 'no tornozelo e no pé' };
  var UNITS = ['alphaville', 'jardins', 'vila'];

  $$('[data-quiz]:not([data-quiz="contato"])').forEach(function (quiz, n) {
    var steps = $$('[data-step]', quiz), last = steps.length - 1;
    var bars = $$('.quiz__progress li', quiz), back = $('[data-quiz-back]', quiz), i = 0;
    var aberto = !!quiz.closest('[data-quiz-aberto]');
    var scope = quiz.closest('section') || document;
    var openBtn = aberto ? null : $('[data-quiz-open]', scope);
    var closeBtn = $('[data-quiz-close]', quiz);

    /* nomes dos rádios únicos por instância (rádios sem form com o mesmo name formam um grupo só) */
    $$('input[type="radio"]', quiz).forEach(function (r) { r.dataset.q = r.name; if (n > 0) r.name = r.name + '-' + n; });

    function val(q) { var c = $('input[data-q="' + q + '"]:checked', quiz); return c ? c.value : ''; }
    function go(k, focus) {
      i = k;
      steps.forEach(function (s, j) { s.hidden = j !== k; });
      bars.forEach(function (b, j) { b.classList.toggle('on', j <= k); });
      back.hidden = k === 0 || k === last;
      if (k === last) summarize();
      if (focus || quiz.contains(document.activeElement)) {
        var f = $('input:checked', steps[k]) || $('input, a:not([hidden]), button', steps[k]);
        if (f) f.focus({ preventScroll: true });
      }
    }
    function summarize() {
      var resumo = 'Dor ' + (NO[val('q-regiao')] || '') + ' ' + val('q-tempo') + '. ' + val('q-inicio') + ' ' + val('q-exame');
      var u = val('q-unidade'), wa = UNITS.indexOf(u) > -1;
      $('[data-quiz-summary]', quiz).textContent = resumo;
      var send = $('[data-quiz-send]', quiz), doc = $('[data-quiz-doc]', quiz);
      $('[data-quiz-wa]', quiz).hidden = !wa;
      $('[data-quiz-priv]', quiz).hidden = !wa;
      send.hidden = !wa; doc.hidden = wa;
      if (wa) {
        var href = FT.wa(u, 'Olá! Gostaria de agendar uma consulta com o Dr. Flávio Toledo {u}. ' + resumo);
        send.href = href;
        $('[data-quiz-preview]', quiz).textContent = decodeURIComponent(href.split('?text=')[1]);
      }
    }
    /* só vale a região que a pessoa escolheu no Onde dói (aba, corpo ou ?regiao=); a aba aberta por padrão não conta */
    function regiaoAtiva() {
      var c = $('[data-od-chips][data-escolha]');
      return c ? c.dataset.escolha : '';
    }

    /* avança com toque, clique, Espaço ou Enter; as setas só trocam a opção marcada (WCAG 3.2.2) */
    var viaSeta = false, timer = 0;
    function next(s) {
      clearTimeout(timer);
      timer = setTimeout(function () { if (i === +s.dataset.step) go(i + 1); }, FT.reduce ? 0 : 220);
    }
    quiz.addEventListener('pointerdown', function () { viaSeta = false; });
    quiz.addEventListener('keydown', function (e) {
      var r = e.target, s = r.closest && r.closest('[data-step]');
      if (/^Arrow/.test(e.key)) { viaSeta = true; return; }
      viaSeta = false;
      if (!s || r.type !== 'radio') return;
      if (e.key === 'Enter' || (e.key === ' ' && r.checked)) { e.preventDefault(); r.checked = true; next(s); }
    });
    quiz.addEventListener('change', function (e) {
      var s = e.target.closest('[data-step]');
      if (s && !viaSeta) next(s);
    });
    back.addEventListener('click', function () { go(Math.max(0, i - 1), true); });
    $('[data-quiz-restart]', quiz).addEventListener('click', function () {
      $$('input', quiz).forEach(function (x) { x.checked = false; });
      go(0, true);
    });

    if (aberto) {
      if (closeBtn) closeBtn.remove();
      quiz.classList.add('quiz--aberto');
      quiz.hidden = false;
      go(0);
      FT.refreshBook();
      return;
    }

    if (closeBtn) closeBtn.addEventListener('click', function () {
      quiz.hidden = true;
      if (openBtn) { openBtn.hidden = false; openBtn.focus({ preventScroll: true }); }
      FT.refreshBook();
    });
    if (openBtn) openBtn.addEventListener('click', function () {
      quiz.hidden = false; openBtn.hidden = true;
      var r = $('input[data-q="q-regiao"][value="' + regiaoAtiva() + '"]', quiz);
      $$('input[data-q="q-regiao"]', quiz).forEach(function (x) { x.checked = x === r; });
      go(r ? 1 : 0);
      quiz.scrollIntoView({ behavior: FT.reduce ? 'auto' : 'smooth', block: 'start' });
      setTimeout(function () { var f = $('input:checked', steps[i]) || $('input', steps[i]); if (f) f.focus({ preventScroll: true }); }, FT.reduce ? 0 : 450);
      FT.refreshBook();
    });
  });
})();
