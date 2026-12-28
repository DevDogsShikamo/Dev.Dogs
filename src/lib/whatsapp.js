// A WhatsApp chat with a number typed by a person: a Colombian cell phone often comes without its country code.
export function waEnlace(telefono) {
  const n = telefono.replace(/\D/g, "");
  return "https://wa.me/" + (/^3\d{9}$/.test(n) ? "57" + n : n);
}

export function whatsappAbrir(telefono) {
  window.open(waEnlace(telefono), "_blank", "noopener");
}
