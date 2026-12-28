// Byte's face alone, looking ahead (`quieto`: it only blinks, and not even that when the device asks for less motion).
// Decorative: the text beside it says everything.
function mount(el) {
  var src = "/manual/byte-buddy-face.js";
  el.className = "by-cara";
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = "<byte-buddy sin-fondo quieto></byte-buddy>";
  if (document.querySelector('script[src="' + src + '"]')) return;
  var s = document.createElement("script");
  s.src = src;
  document.head.appendChild(s);
}
