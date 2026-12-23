/* Dr. Flávio Toledo · listas que abrem (details.cond) nas páginas de região, em /tratamentos/ e em /esporte/
   Usa window.FT (main.js). Sem JS, as condições ficam fechadas e abrem ao toque (comportamento nativo do <details>).
   - Todas começam fechadas, em qualquer largura. A do endereço (#capsulite etc.) abre e a página rola até ela.
   - Link interno (href="#x" ou "/pagina/#x" da mesma página) e hashchange: abre a de destino antes de rolar.
   (O índice "Nesta página" saiu na rodada site-enxuto; ver docs/site-enxuto.md.) */
(function () {
  'use strict';
  var FT = window.FT;
  if (!FT) return;
  var conds = FT.$$('details.cond');
  if (!conds.length) return;

  function byHash(hash) {
    if (!hash || hash.length < 2) return null;
    try { return document.getElementById(decodeURIComponent(hash.slice(1))); } catch (e) { return null; }
  }
  /* abre o details.cond que é (ou contém) o alvo; devolve true se o alvo está numa condição */
  function openFor(el) {
    var d = el && el.closest && el.closest('details.cond');
    if (!d) return false;
    if (!d.open) d.open = true;
    return true;
  }
  function goTo(el, smooth) {
    if (!openFor(el)) return;
    /* espera o details abrir para o navegador calcular a posição certa */
    requestAnimationFrame(function () {
      el.scrollIntoView({ block: 'start', behavior: smooth && !FT.reduce ? 'smooth' : 'instant' });
    });
  }

  /* fechadas por padrão (o HTML já vem sem "open"; isto cobre páginas antigas que ainda tragam o atributo) */
  var first = byHash(location.hash), keep = first && first.closest && first.closest('details.cond');
  conds.forEach(function (d) { d.open = d === keep; });
  if (keep) goTo(first, false);

  /* link para uma condição desta página: abre antes de o navegador rolar */
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href*="#"]');
    if (!a || a.target === '_blank') return;
    var url;
    try { url = new URL(a.getAttribute('href'), location.href); } catch (err) { return; }
    if (url.origin !== location.origin || url.pathname !== location.pathname) return;
    openFor(byHash(url.hash));
  }, true);
  window.addEventListener('hashchange', function () { goTo(byHash(location.hash), true); });
})();
