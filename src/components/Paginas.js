// The pages of the list just before it: eight rows on screen, "9–16 de 34" and an arrow at each side (docs/sdd/TASK-058.md, P-1).
// In a .dd-der (the list at the right, D-2) the computer shows the rows that fit, and that zone does not scroll.
// With inputs(total, pagina) and on(ir) the server gives the rows of each page, and it only draws the arrows.
function mount(el, inputs, on) {
  var tx = globalThis.__ddUtils.tx, POR = 8, pag = 0, primera = 0, total = 0, ultima = 0, lista, titulo, abierta, buscado, alta, ancha = matchMedia("(min-width:64rem)");
  el.className = "dd-pags";
  el.setAttribute("role", "group");
  el.innerHTML = '<button type="button" class="dd-cal-navbtn"></button><span></span><button type="button" class="dd-cal-navbtn"></button>';
  var antes = el.children[0], texto = el.children[1], sigue = el.children[2];
  antes.onclick = sigue.onclick = function () { ir(this); };

  function pinta() {
    ultima = Math.max(0, Math.ceil(total / POR) - 1);
    pag = Math.min(pag, ultima);
    el.hidden = !ultima;
    antes.disabled = !pag;
    sigue.disabled = pag === ultima;
    texto.textContent = tx("%1–%2 de %3", pag * POR + 1, Math.min(total, (pag + 1) * POR), total);
    var de = titulo ? titulo.textContent : "";
    el.setAttribute("aria-label", tx("Páginas de %1", de));
    antes.setAttribute("aria-label", tx("Página anterior de %1", de));
    sigue.setAttribute("aria-label", tx("Página siguiente de %1", de));
    if (!on.ir) filas().forEach(function (f, i) {
      f.hidden = i < pag * POR || i >= (pag + 1) * POR;
      f.toggleAttribute("data-primera", i === pag * POR); // says its day again, if the page starts in the middle of one
    });
  }
  function filas() { return [].filter.call(lista.children, function (f) { return !f.matches(".dd-tab-cab,.dd-fac-head"); }); }
  function ir(b) {
    texto.setAttribute("aria-live", "polite"); // said when it is asked, not each time a search changes it
    pag += b === antes ? -1 : 1;
    primera = pag * POR;
    if (on.ir) on.ir(pag);
    pinta();
    if (b.disabled) (b === antes ? sigue : antes).focus();
    if (lista.getBoundingClientRect().top < 0) lista.scrollIntoView();
  }
  // How many rows fit. The row that was looked at stays on screen, however many times the window changes.
  function cabe() {
    var fila = filas()[0], n = 8;
    if (alta && ancha.matches && fila) {
      fila.hidden = el.hidden = false; // to measure them: pinta() comes next
      var gap = parseFloat(getComputedStyle(lista).rowGap), alto = fila.getBoundingClientRect().height + gap;
      var sitio = alta.getBoundingClientRect().bottom - parseFloat(getComputedStyle(alta).paddingBottom) - lista.getBoundingClientRect().top - alta.scrollTop + gap;
      n = total * alto <= sitio ? total : Math.max(1, Math.floor((sitio - el.offsetHeight) / alto));
    }
    if (n !== POR) pag = Math.floor(primera / n);
    POR = n;
  }
  // The rows changed, or which one is open: that one is in the page on screen, and a search starts again.
  function mira() {
    var todas = filas(), caja = el.parentElement.querySelector("input[type=search]"), busca = caja ? caja.value : "";
    var i = todas.findIndex(function (f) { return f.matches("[aria-current=true]") || f.querySelector("[aria-current=true]"); });
    total = todas.length;
    cabe();
    if (todas[i] !== abierta && i >= 0) pag = Math.floor((primera = i) / POR);
    if (busca !== buscado && buscado !== undefined) pag = primera = 0;
    abierta = todas[i];
    buscado = busca;
    texto.removeAttribute("aria-live");
    pinta();
  }
  queueMicrotask(function () { // the page is drawn whole, and then it is in it
    lista = el.previousElementSibling;
    var zona = el.closest(".dd-bloque,.dd-det-sec,.dd-lista,.dd-cal-sheet,.dd-sec,.mg-sec");
    titulo = zona && zona.querySelector("h1,h2,h3");
    if (on.ir) { total = inputs.total; pag = inputs.pagina; return pinta(); }
    var cambios = new MutationObserver(mira);
    cambios.observe(lista, { childList: true, subtree: true, attributeFilter: ["aria-current"] });
    alta = el.closest(".dd-der > .dd-lista");
    if (alta) { // its height, and what comes and goes above the list: the search, the notice of what was not read
      cambios.observe(alta, { childList: true });
      var medida = new ResizeObserver(function () { cabe(); pinta(); });
      medida.observe(alta);
      alta.querySelectorAll(":scope > .dd-lectura").forEach(function (l) { medida.observe(l); });
    }
    mira();
  });
  return function (next) { if (on.ir) { total = next.total; pag = next.pagina; pinta(); } };
}
