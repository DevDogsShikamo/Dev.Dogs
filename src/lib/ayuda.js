// "¿Qué puedo hacer aquí?" (docs/sdd/TASK-052.md): what each section is for and what is done in it, in everyday words, and the voice
// that reads it. A name between « » is a button of that screen, written as the button says it (tests/ui/ayuda.test.mjs).
import { lang, tx } from "./t.js";

// portal → section → [what it is for, what is done in it…]. duenio: only for whoever owns the business; gestion: only for the rest.
// The walker's home has none: it stays as the published one (docs/sdd/TASK-049.md).
const duenio = (t) => ({ t, d: true }), gestion = (t) => ({ t, d: false });
const AYUDAS = {
  app: {
    agenda: [tx("Aquí ves tus paseos en un calendario."), tx("Toca «Día», «Semana» o «Mes» para cambiar cuánto se ve."), tx("Toca un paseo para ver qué perros van."), duenio(tx("Toca «Descanso» para marcar los días en que no trabajas.")), duenio(tx("Toca «Proponer servicio» para ofrecerle una fecha a un cliente."))],
    grupos: [tx("Aquí llevas los paseos de hoy, de principio a fin."), tx("Toca un grupo. Cuando salgas con los perros, toca «Iniciar paseo»; al volver, «Finalizar paseo»."), tx("Si un perro no va hoy, toca «No salió» al lado de su nombre."), tx("Durante el paseo puedes subir fotos: las ve el dueño de cada perro.")],
    perros: [tx("Aquí están todos los perros y lo que hay que saber de cada uno."), tx("Toca un perro para ver su raza, sus cuidados, con quién se lleva mal y sus paseos."), duenio(tx("Toca «Agregar» para registrar un perro nuevo."))],
    perfil: [tx("Aquí están tus datos y las opciones de tu cuenta."), tx("Toca «Cambiar foto» para poner tu foto. Si no quieres, se queda tu letra."), tx("Toca «Mi horario» para decir qué días y a qué horas trabajas."), tx("Toca «Idioma y letra» para cambiar el idioma o agrandar las letras."), tx("Toca «Cerrar sesión» para salir de tu cuenta.")],
    servicios: [tx("Aquí están los servicios del negocio y los productos que vende."), duenio(tx("Toca «Servicios» o «Productos» y luego «Agregar» para crear uno con su precio.")), duenio(tx("Toca uno de la lista y luego «Editar» para cambiar su precio, o «Subir foto» para mostrarlo.")), tx("Toca «Volver» para regresar a tu perfil.")],
    gruposadmin: [tx("Aquí están los grupos que se repiten cada semana."), tx("Toca un grupo para ver su hora y sus perros."), duenio(tx("Toca «Agregar perro» para sumar un perro al grupo.")), tx("Toca «Volver» para regresar a tu perfil.")],
    horario: [tx("Aquí dices qué días y a qué horas trabajas."), tx("Toca los días que trabajas y escribe la hora en que empiezas y terminas."), tx("Al final, toca «Guardar horario». Si no lo tocas, no se guarda.")],
    clientes: [tx("Aquí están los dueños de los perros."), tx("Toca un cliente para ver sus perros y su cuenta: lo que te debe, sus paseos y sus pagos."), tx("Cuando te pague, toca «Cobrado» al lado del paseo."), tx("Toca «Invitar» para que un cliente nuevo entre a DevDogs.")],
    legales: [tx("Aquí escribes los datos legales de tu negocio. Sin ellos tus clientes no pueden reservar."), tx("Llena los espacios y toca «Guardar».")],
    pagina: [tx("Aquí haces la página pública de tu negocio: la ve cualquiera, también quien todavía no es tu cliente."), tx("Escribe lo que quieras contar y toca «Publicar mi página». Nada es público antes de eso.")],
    politicas: [tx("Aquí escribes las reglas de tu negocio, como las de cancelación."), tx("Cuando termines, toca «Publicar nueva versión». Tus clientes la leen y la aceptan.")],
    incidentes: [tx("Aquí queda escrito lo que pasó en un paseo: una lesión, una pelea o una pérdida."), tx("Toca «Reportar un incidente» para contar algo nuevo."), tx("Toca un incidente de la lista para leerlo.")],
    planes: [tx("Aquí están los perros que pagan un valor fijo cada mes."), tx("Toca «Activar plan mensual» para que un perro pague por mes.")],
    reportes: [tx("Aquí ves el dinero del mes: lo que ya te pagaron y lo que falta."), tx("Toca un cliente para abrir su cuenta y cobrarle."), tx("Toca «Excel» para guardar las cuentas en tu dispositivo.")],
    resenas: [tx("Aquí lees lo que tus clientes opinan de tu servicio."), tx("Una reseña nueva espera a que la apruebes para que otros la vean.")],
  },
  empresa: {
    dashboard: [tx("Aquí ves el día del negocio: cada paseador y sus salidas, por horas."), tx("Toca una salida para abrirla."), tx("Si una salida no tiene paseador, toca «Asignar».")],
    paseadores: [tx("Aquí están las personas que pasean los perros."), tx("Toca un paseador para ver sus salidas de hoy."), duenio(tx("Toca «Invitar» para sumar a alguien a tu equipo."))],
    clientes: [tx("Aquí están los dueños de los perros."), tx("Toca un cliente para ver sus perros y sus paseos."), duenio(tx("Cuando te pague, toca «Cobrado» al lado del paseo.")), duenio(tx("Toca «Invitar» para que un cliente nuevo entre a DevDogs.")), duenio(tx("En «Invitar» también están las invitaciones sin usar.")), gestion(tx("Ves el nombre de cada cliente; sus datos de contacto los ve solo el jefe del negocio."))],
    salidas: [tx("Aquí están los paseos que se repiten cada semana."), tx("Toca una salida para ver su paseador y sus perros."), tx("Toca «Agregar perro» para sumar un perro a esa salida."), tx("Toca «Ver la ruta de hoy» para ver el mapa de las recogidas."), duenio(tx("Toca «Agregar» para crear una salida nueva."))],
    agenda: [tx("Aquí ves las salidas de cada día de la semana."), tx("Toca un día y luego una salida para ver sus perros."), tx("Toca «Proponer servicio» para ofrecerle una fecha a un cliente."), duenio(tx("Toca «Agregar días sin servicio» para marcar los días en que el negocio no trabaja."))],
    servicios: [tx("Aquí están los servicios del negocio y los productos que vende."), tx("Toca «Servicios» o «Productos» y luego «Agregar» para crear uno con su precio."), tx("Toca uno de la lista y luego «Editar» para cambiar su precio, o «Subir foto» para mostrarlo.")],
    perros: [tx("Aquí están todos los perros y lo que hay que saber de cada uno."), tx("Toca un perro para ver su raza, sus cuidados, con quién se lleva mal y sus paseos."), duenio(tx("Toca «Agregar» para registrar un perro nuevo."))],
    resenas: [tx("Aquí lees lo que tus clientes opinan de tu servicio."), tx("Toca «Aprobar» para que otros vean una reseña nueva.")],
    incidentes: [tx("Aquí queda escrito lo que pasó en un paseo: una lesión, una pelea o una pérdida."), tx("Toca «Reportar» para contar algo nuevo."), tx("Toca un incidente de la lista para leerlo.")],
    reportes: [tx("Aquí ves el dinero del mes: lo que ya te pagaron y lo que falta."), tx("Toca un cliente para abrir su cuenta y cobrarle."), tx("Toca «Excel» para guardar las cuentas en tu dispositivo.")],
    perfil: [tx("Aquí están tus datos y las opciones de tu cuenta."), tx("Toca «Cambiar foto» para poner tu foto. Si no quieres, se queda tu letra."), duenio(tx("Escribe los datos legales del negocio y toca «Guardar». Sin ellos tus clientes no pueden reservar.")), duenio(tx("Toca «Publicar mi página» para que te conozcan clientes nuevos.")), tx("Toca «Idioma y letra» para cambiar el idioma o agrandar las letras."), tx("Toca «Cerrar sesión» para salir de tu cuenta.")],
  },
  cliente: {
    dashboard: [tx("Aquí ves cuándo sale tu perro y cómo le fue."), tx("Toca «Ver en la agenda» para ver ese paseo completo."), tx("Toca una foto para ver el paseo en que la tomaron."), tx("Toca la campana para leer los avisos del negocio.")],
    perros: [tx("Aquí están tus perros."), tx("Toca «Registrar» para agregar un perro."), tx("Toca «Editar» para cambiar los datos de tu perro."), tx("Toca «Estado de cuenta» para ver lo que has pagado y lo que debes.")],
    reservar: [tx("Aquí pides un paseo u otro servicio para tu perro."), tx("Toca una salida de la lista y luego «Reservar»."), tx("En «Servicios» están los demás, como el baño o la guardería.")],
    tienda: [tx("Aquí ves los productos que vende el negocio."), tx("Toca «Comprar» para pedir uno para tu perro.")],
    agenda: [tx("Aquí están todos los paseos de tus perros."), tx("«Próximos» son los que vienen; «Anteriores», los que ya pasaron."), tx("Toca un paseo para verlo, cambiar su fecha o cancelarlo.")],
    perfil: [tx("Aquí están tus datos y las opciones de tu cuenta."), tx("Toca «Cambiar foto» para poner tu foto. Si no quieres, se queda tu letra."), tx("Toca «Escribir por WhatsApp» para hablar con el negocio."), tx("Toca «Explorar negocios» para conocer otros."), tx("Toca «Idioma y letra» para cambiar el idioma o agrandar las letras."), tx("Toca «Cerrar sesión» para salir de tu cuenta.")],
  },
};

const PORTAL = { "/app": "app", "/empresa": "empresa", "/cliente": "cliente" };
export const ayudaDe = (seccion, esDuenio, ruta = location.pathname) => (AYUDAS[PORTAL[ruta]]?.[seccion] ?? []).filter((x) => typeof x === "string" || x.d === esDuenio).map((x) => x.t ?? x);

// ---- The voice of the device. One that lives in it is preferred: the others send the text to their maker. ----
const boca = () => (typeof speechSynthesis === "undefined" ? null : speechSynthesis);
function voz() {
  const suyas = (boca()?.getVoices() ?? []).filter((v) => v.lang.toLowerCase().startsWith(lang));
  return suyas.find((v) => v.localService) ?? suyas[0];
}
boca()?.getVoices(); // asked early: the browser brings them after the first call
export const hayVoz = () => !!voz();
export function callar() { boca()?.cancel(); }
export function leer(frases) {
  callar();
  const v = voz();
  frases.forEach((f, i) => {
    const u = new SpeechSynthesisUtterance(f.replace(/[«»„“”「」]/g, ""));
    u.voice = v;
    u.lang = v.lang;
    u.rate = 0.9; // a little slower than usual
    if (i === frases.length - 1) u.onend = () => document.querySelector(".dd-ayuda")?.dispatchEvent(new Event("callada"));
    boca().speak(u);
  });
}
