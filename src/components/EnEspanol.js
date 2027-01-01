// First thing in a legal document, which stays in Spanish (docs/sdd/TASK-050.md §3): it is read in a Spanish voice, and who uses
// the app in another language is told so in theirs.
function mount(el) {
  setTimeout(function () { // el is placed in the page after mount
    var suyo = document.documentElement.lang, doc = el.parentElement;
    if (!doc || doc.closest("[lang=es]:not(html)")) return; // the data policy inside the whole set
    doc.lang = "es";
    if (suyo === "es") return;
    el.lang = suyo;
    el.className = "pv-otro";
    el.textContent = globalThis.__ddUtils.tx("Este documento está en español: ese es el texto que aceptas. Pide que te lo expliquen si algo no te queda claro.");
  });
}
