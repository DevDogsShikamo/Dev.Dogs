// Opens the section a button of Byte's widget asks for (telefono.ts leaves it in sessionStorage). Any other app can start
// ours with any name: only the ones in `destinos` are obeyed. No return: in a mount it is an updater, not a cleanup.
function mount(el, inputs, on) {
  el.style.display = "none";
  function ir() {
    if (!el.isConnected) return; // a portal already left
    var a = sessionStorage.getItem("dd:ir");
    sessionStorage.removeItem("dd:ir");
    if (!a || inputs.destinos.split(" ").indexOf(a) === -1) return;
    on.ir(a);
    // "Conectar" of a client: the business's phone is in the middle of the profile.
    if (a === "perfil") setTimeout(function () { var c = document.getElementById("dd-contacto"); if (c) c.scrollIntoView(); });
  }
  window.addEventListener("dd:ir", ir);
  setTimeout(ir); // el is placed in the page after mount
}
