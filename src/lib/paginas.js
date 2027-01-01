// What the public page of a business and the directory draw, from what the server sends (docs/sdd/TASK-060.md).
import { lista, tx } from "./t.js";
import { tipoLabel } from "./svc";
import { waEnlace } from "./whatsapp.js";

export const esProducto = (tipo) => tipo === "comida" || tipo === "accesorio";

// The picture of a published page, which an <img> asks for by itself; the date in the address changes when the picture does.
const foto = (ruta, id, at) => (at ? globalThis.__ddFotos + "/publico/" + ruta + "/" + id + "?v=" + Date.parse(at) : "");

// What a business is, by what it offers: as the first word of a headline and after another one.
const ES = [
  [["veterinaria"], tx("Veterinaria"), tx("veterinaria")],
  [["bano", "corte"], tx("Spa"), tx("spa")],
  [["guarderia"], tx("Guardería"), tx("guardería")],
  [["paseo"], tx("Paseos"), tx("paseos")],
  [["adiestramiento"], tx("Escuela"), tx("escuela")],
  [["comida", "accesorio"], tx("Tienda"), tx("tienda")],
];
export function renglones(titular, tipos, nombre) {
  const t = (titular || "").trim();
  if (!t) {
    const es = ES.filter(([l]) => l.some((x) => tipos.includes(x)));
    if (!es.length) return renglones(nombre, [], "");
    const dos = es.length > 2 && tipos.some(esProducto) ? [es[0], es.at(-1)] : es.slice(0, 2);
    return [lista(dos.map((e, i) => e[i ? 2 : 1])), tx("para tu perro.")];
  }
  // Two lines as equal as they can be.
  const p = t.split(/\s+/), cortes = p.slice(1).map((_, i) => [p.slice(0, i + 1).join(" "), p.slice(i + 1).join(" ")]);
  if (!cortes.length || t.length <= 9) return [t, ""];
  const largo = (c) => Math.max(c[0].length, c[1].length);
  return cortes.reduce((a, b) => (largo(b) < largo(a) ? b : a));
}

// How wide the headline is, in sizes of its letter: its longest line and its longest word. The size of the letter comes out of it.
export async function medir(titular) {
  const letra = '1000 100px "Afacad Flux"', c = document.createElement("canvas").getContext("2d");
  await document.fonts.load(letra, titular).catch(() => {});
  c.font = letra + ", Poppins, system-ui, sans-serif";
  const ancho = (partes) => Math.max(...partes.map((p) => c.measureText(p).width)) / 100;
  return { linea: ancho(titular.split("\n")), palabra: ancho(titular.split(/\s+/)) };
}

const estrellas = (r) => ({ total: r.total || 0, promedio: Number(r.promedio || 0).toFixed(1).replace(".", ",") });

export function paginaDe(d) {
  const servicios = d.servicios.map((s) => ({
    id: s.id, tipo: s.tipo, nombre: s.nombre, descripcion: s.descripcion, minutos: s.minutos, mensual: s.mensual, precio: s.precio,
    foto: foto("s", s.id, s.foto_at), enlace: d.whatsapp ? waEnlace(d.whatsapp, tx("Hola, vi tu página en DevDogs. Me interesa: %1", s.nombre)) : "",
  }));
  const tipos = [...new Set(servicios.map((s) => s.tipo))], zonas = (d.zonas || []).filter((z) => typeof z === "string");
  let caben = 1; // areas in the oval: three, or the ones that fit in a line
  while (caben < Math.min(3, zonas.length) && zonas.slice(0, caben + 1).join(" - ").length <= 30) caben++;
  const [uno, dos] = renglones(d.titular, tipos, d.nombre);
  return {
    negocio: [{
      id: d.id, nombre: d.nombre, logo: foto("n", d.id, d.logo_at), titular: (uno + "\n" + dos).trim(), una: !dos, frase: d.frase || d.nombre,
      presentacion: d.presentacion, ciudad: d.ciudad, direccion: d.direccion, instagram: d.instagram, zonas: zonas.slice(0, caben).join(" - "), nZonas: zonas.length, caben,
      whatsapp: d.whatsapp ? waEnlace(d.whatsapp, tx("Hola, vi tu página en DevDogs y quiero reservar.")) : "",
      razon: d.legal.razon_social, nit: d.legal.nit || "", ...estrellas(d.resenas),
    }],
    palabras: tipos.sort((a, b) => esProducto(a) - esProducto(b)).slice(0, 3).map(tipoLabel),
    zonas,
    servicios: servicios.filter((s) => !esProducto(s.tipo)),
    productos: servicios.filter((s) => esProducto(s.tipo)),
    resenas: d.resenas.items.map((r, i) => ({ id: String(i), autor: r.autor, rating: r.rating, texto: r.texto })),
    politicas: (d.politicas || []).map((p, i) => ({ id: String(i), titulo: p.titulo || "", texto: p.texto || "" })),
  };
}

export function tarjetaDe(d) {
  return { id: d.id, slug: d.slug, nombre: d.nombre, logo: foto("n", d.id, d.logo_at), ciudad: d.ciudad, frase: d.frase, ofrece: lista(d.tipos.map(tipoLabel)), ...estrellas(d.resenas) };
}

// The buttons of the page: a link to #section would make the router draw the page again.
export function bajarA(id) {
  const s = document.getElementById(id);
  if (!s) return;
  s.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "instant" : "smooth" });
  s.querySelector("h1, h2")?.focus({ preventScroll: true });
}

export function abrirEnlace(url) {
  window.open(url, "_blank", "noopener");
}
export const instagramDe = (usuario) => "https://www.instagram.com/" + usuario + "/";
