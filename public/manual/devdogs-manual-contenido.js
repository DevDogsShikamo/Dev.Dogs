/*!
 * Contenido del manual de DevDogs.
 * Se edita aquí, sin tocar el componente. Cada página tiene bloques simples:
 *   p (párrafo), lead (entrada), pasos, filas, nota, iconos, byte (Byte en vivo), clausulas (texto legal), enlace.
 * rol: 'todos' | 'paseador' | 'dueno'  → con <devdogs-manual rol="dueno"> solo se ven las páginas de ese rol y las de todos.
 * badge: etiqueta pequeña en la página. 'Próximamente' es la única forma de anunciar algo que la app todavía no hace.
 * Lo que va entre «» es el nombre exacto de un botón o sección de la app (lo revisa tests/client/honest-copy.test.mjs).
 * Las páginas legales resumen y enlazan: el texto que vale es el de /politicas y /privacidad.
 */
(function () {
  // las imágenes de las tapas van junto a este archivo, así se encuentran en web, Capacitor y Tauri
  var base = (document.currentScript && document.currentScript.src || '').replace(/[^/]*$/, '');
  var C = {
    titulo: 'DevDogs · Manual de uso',
    pie: 'DevDogs · Manual de uso',
    version: 'Versión 1.1 · diciembre de 2026',
    // tapas del libro (oscuras): el manual empieza cerrado y se cierra al final
    // ilustración propia de DevDogs (emblema de los dos perros); sin imagen, se usa el medallón dibujado con Byte
    tapa: { titulo: 'DevDogs', subtitulo: 'Manual de uso', imagen: base + 'tapa.jpg', lema: 'Para dueños y paseadores de perros', pie: 'Medellín' },
    contratapa: { imagen: base + 'contratapa.jpg' },
    secciones: [
      { id: 'empezar', titulo: 'Antes de empezar' },
      { id: 'cuenta', titulo: 'Crear tu cuenta' },
      { id: 'byte', titulo: 'Conoce a Byte' },
      { id: 'dueno', titulo: 'Para dueños' },
      { id: 'paseador', titulo: 'Para paseadores' },
      { id: 'pagos', titulo: 'Pagos' },
      { id: 'conexion', titulo: 'Avisos y sin conexión' },
      { id: 'ayuda', titulo: 'Ayuda' },
      { id: 'terminos', titulo: 'Términos y condiciones' },
      { id: 'privacidad', titulo: 'Tratamiento de datos' }
    ],
    paginas: [
      { tipo: 'portada', titulo: 'DevDogs.\nManual de uso.', bloques: [
        { tipo: 'lead', texto: 'Todo lo que necesitas para organizar los paseos de tus perros —o los de tus clientes— en un solo lugar.' },
        { tipo: 'p', texto: 'Hecho en Medellín.', suave: true } ] },
      { tipo: 'byte-portada', bloques: [ { tipo: 'byte', mode: 'completo', ancho: 300 }, { tipo: 'p', texto: 'Hola, soy Byte. Te acompaño en este manual.', centro: true, suave: true } ] },

      { tipo: 'indice', titulo: 'Contenido' },
      { seccion: 'empezar', rol: 'todos', kicker: 'Antes de empezar', marca: '1', titulo: 'Qué es DevDogs.', bloques: [
        { tipo: 'lead', texto: 'DevDogs reemplaza el Excel y las libretas con los que hoy se organizan los paseos.' },
        { tipo: 'filas', items: [
          { t: 'Para paseadores y empresas', d: 'Las salidas del día, la ficha de cada perro, tus clientes y sus cuentas.' },
          { t: 'Para dueños', d: 'Reserva paseos y otros servicios, y mira cómo van sin escribirle a nadie.' },
          { t: 'No es un marketplace', d: 'DevDogs no te asigna paseadores desconocidos: conecta a tu paseador de siempre con sus clientes.' } ] } ] },

      { seccion: 'empezar', rol: 'todos', kicker: 'Antes de empezar', titulo: 'Tres cosas y listo.', bloques: [
        { tipo: 'iconos', items: [
          { icono: 'telefono', t: 'Tu teléfono', d: 'o tu computador' },
          { icono: 'wifi', t: 'Internet', d: 'la primera vez' },
          { icono: 'perro', t: 'Tus perros', d: 'o tus clientes' } ] },
        { tipo: 'p', texto: 'DevDogs se abre desde el navegador. Si la agregas a la pantalla de inicio de tu teléfono, se abre como cualquier app.', suave: true },
        { tipo: 'filas', items: [
          { t: 'Necesitan internet', d: 'Crear la cuenta, reservar, ver tu agenda y subir fotos.' },
          { t: 'Si eres paseador', d: 'Sin internet también ves las salidas de hoy y marcas tus paseos: se envían al volver la conexión.' } ] } ] },

      { seccion: 'cuenta', rol: 'todos', kicker: '1 · Crear tu cuenta', marca: '2', titulo: 'Elige. Completa. Listo.', bloques: [
        { tipo: 'pasos', items: [
          { t: 'Elige cómo entras', d: 'Los paseadores independientes y las empresas crean su cuenta. Los dueños de perros y los equipos entran con la invitación que les envían.' },
          { t: 'Cuéntanos de ti', d: 'Tu nombre, tu correo y una contraseña. Si tienes un negocio, también tu teléfono y su nombre.' } ] } ] },
      { seccion: 'cuenta', rol: 'todos', kicker: '1 · Crear tu cuenta', titulo: 'Un último paso.', bloques: [
        { tipo: 'pasos', desde: 3, items: [
          { t: 'Tu documento', d: 'El tipo y el número, para todos. Así sabemos quién acepta los términos y evitamos que alguien se haga pasar por ti. Se guarda cifrado.' },
          { t: 'Verifica tu identidad', d: 'Didit, el proveedor que revisa los documentos, te pide una foto del tuyo. La prueba con tu rostro es opcional.' } ] },
        { tipo: 'nota', t: 'Las fotos no quedan en DevDogs', d: 'Didit las recibe para verificarte. DevDogs no guarda fotos de tu documento ni de tu rostro.' } ] },

      { seccion: 'byte', rol: 'todos', kicker: '2 · Conoce a Byte', marca: '3', titulo: 'Tu mascota, Byte.', bloques: [
        { tipo: 'byte', mode: 'completo', ancho: 200 },
        { tipo: 'filas', items: [
          { t: 'Es la mascota de DevDogs', d: 'Un perrito redondo hecho de luz.' },
          { t: 'Te mira', d: 'Sigue el movimiento de tu dedo o del mouse. Pruébalo aquí.' } ] } ] },
      { seccion: 'byte', rol: 'todos', kicker: '2 · Conoce a Byte', titulo: 'La isla.', bloques: [
        { tipo: 'p', texto: 'En «Inicio», Byte te dice cuál es el próximo paseo.' },
        { tipo: 'byte', mode: 'isla', ancho: 270 },
        { tipo: 'filas', items: [
          { t: 'Te avisa 15 minutos antes', d: 'La isla se pone oscura y cuenta los minutos que faltan.' },
          { t: 'Se queda a la vista', d: 'En el programa para computador, elige en «Inicio» si lo quieres arriba de la pantalla o no. A la vista, pásale el mouse y se abre. En la app del celular, toca «Mantener a la vista» para poner su widget en la pantalla de inicio.' } ] },
        { tipo: 'nota', t: 'Con DevDogs abierto', d: 'En la web, si cierras la pestaña o el navegador, Byte no puede avisarte.' } ] },

      { seccion: 'dueno', rol: 'dueno', kicker: '3 · Para dueños', marca: '4', titulo: 'Reserva un paseo.', bloques: [
        { tipo: 'pasos', items: [
          { t: 'Elige la salida', d: 'En «Reservar» están las salidas de tu paseador, con su hora y su zona. En «Servicios», el baño, la guardería y lo demás que ofrezca.' },
          { t: 'Elige a tu perro y la fecha', d: 'Si tienes varios perros, reservas uno por uno.' },
          { t: 'Toca «Confirmar reserva»', d: 'Queda en tu «Agenda». Desde ahí puedes «Reprogramar» o «Cancelar», según las condiciones de tu paseador.' } ] },
        { tipo: 'nota', t: 'Tu paseador también puede proponerte', d: 'La propuesta aparece en «Inicio» y no cambia nada hasta que toques «Aprobar».' } ] },
      { seccion: 'dueno', rol: 'dueno', kicker: '3 · Para dueños', titulo: 'Sigue el paseo.', bloques: [
        { tipo: 'filas', items: [
          { t: 'El estado', d: 'En «Agenda» ves si está programado, en curso o finalizado, y a qué hora recogieron y entregaron a tu perro. Si tu paseador iba sin señal, queda la hora en que le volvió.' },
          { t: 'Las fotos', d: 'Te avisamos en «Novedades» cuando hay fotos del paseo. Se borran a los 30 días, salvo las de un incidente.' },
          { t: 'Si algo pasó', d: 'Los incidentes que reporte tu paseador también llegan a «Novedades».' },
          { t: 'Tu cuenta', d: 'En «Inicio» ves tu «Saldo pendiente». En «Mis perros», el «Estado de cuenta» trae los servicios de cada perro y se descarga en CSV o Excel.' } ] } ] },

      { seccion: 'paseador', rol: 'paseador', kicker: '4 · Para paseadores', marca: '5', titulo: 'Tu día, a la vista.', bloques: [
        { tipo: 'filas', items: [
          { t: 'Las salidas de hoy', d: 'La próxima está en «Inicio». Todas las del día, con su hora y sus perros, en «Grupos».' },
          { t: 'El mapa', d: 'En «Ver mapa» están los puntos de recogida y cómo llegar a cada uno. Con «Preparar mapa sin conexión» lo llevas listo.' },
          { t: 'Los cambios con un cliente', d: 'Si el negocio es tuyo, agendarle un paseo, cambiarle la fecha o pasar a su perro a otra salida es una propuesta: él decide. La hora y los días de una salida sí cambian de una vez.' } ] },
        { tipo: 'nota', t: 'Máximo 8 perros', d: 'Es el tope por paseador en cada salida, según la Ley 2480 de 2025.' } ] },
      { seccion: 'paseador', rol: 'paseador', kicker: '4 · Para paseadores', titulo: 'Entrada y salida.', bloques: [
        { tipo: 'pasos', items: [
          { t: 'Toca «Iniciar paseo»', d: 'Los dueños ven que empezó.' },
          { t: 'Marca lo que pase', d: '«No salió» si un perro se queda, «Incidente» si algo ocurre, y las fotos del paseo.' },
          { t: 'Toca «Finalizar paseo»', d: 'Queda registrado con la hora y pasa a las cuentas.' } ] },
        { tipo: 'nota', t: 'Tu ubicación no sale de tu teléfono', d: 'El mapa la usa para orientarte. DevDogs no la envía ni la guarda.' } ] },
      { seccion: 'paseador', rol: 'paseador', kicker: '4 · Para paseadores', titulo: 'Fichas y cuentas.', bloques: [
        { tipo: 'filas', items: [
          { t: 'Ficha del perro', d: 'La raza, el tamaño, cómo se porta y las notas de su dueño.' },
          { t: 'Tus cuentas', d: 'Si el negocio es tuyo, en «Reportes y cobros» ves cada mes los paseos hechos, lo que falta por cobrar y lo que ya te pagaron.' },
          { t: 'La cuenta de cada cliente', d: 'En «Clientes», busca por el nombre de la persona o del perro: ves lo que debe, sus paseos y sus pagos. Ahí marcas lo cobrado.' },
          { t: 'Exportar', d: 'Descarga el mes, o la cuenta de un cliente, en CSV o Excel.' },
          { t: 'Si trabajas para una empresa', d: 'No ves los teléfonos ni los cobros de los clientes: eso queda con el dueño del negocio.' } ] } ] },

      { seccion: 'pagos', rol: 'todos', kicker: '5 · Pagos', marca: '6', titulo: 'Pagas directo a tu paseador.', bloques: [
        { tipo: 'lead', texto: 'DevDogs no cobra los paseos ni guarda datos de tarjetas.' },
        { tipo: 'filas', items: [
          { t: 'Cómo pagar', d: 'Como lo acuerdes con tu paseador o empresa: transferencia, efectivo u otro medio.' },
          { t: 'Lo que lleva la app', d: 'El registro de paseos y de lo pagado, para que las cuentas siempre cuadren.' },
          { t: 'Precios', d: 'Los pone cada paseador o empresa en su catálogo. DevDogs no fija tarifas.' } ] } ] },

      { seccion: 'conexion', rol: 'todos', kicker: '6 · Avisos y sin conexión', marca: '7', titulo: 'Tus avisos.', bloques: [
        { tipo: 'p', texto: 'Están en la campana de «Inicio», cada vez que abres DevDogs.' },
        { tipo: 'filas', items: [
          { t: 'Para dueños', d: 'El paseo de hoy, las fotos nuevas y los incidentes.' },
          { t: 'Para negocios', d: 'Lo que hacen tus clientes: reservas, cambios y cancelaciones.' },
          { t: 'Para paseadores de una empresa', d: 'No hay campana: tus salidas están en «Grupos» y en «Agenda».' } ] } ] },
      { seccion: 'conexion', rol: 'paseador', kicker: '6 · Avisos y sin conexión', titulo: 'Sin internet, también.', bloques: [
        { tipo: 'p', texto: 'Si te quedas sin señal en la calle, sigues viendo las salidas de hoy y sus puntos de recogida, tal como los abriste con internet.' },
        { tipo: 'pasos', items: [
          { t: 'Sigue con tu paseo', d: 'Iniciar, finalizar, «No salió» y los incidentes se guardan en tu teléfono.' },
          { t: 'Vuelve la conexión', d: 'Se envían solos y quedan con la hora de ese momento. Mientras tanto, la app te dice cuántos faltan.' } ] },
        { tipo: 'nota', t: 'Lo que sí espera', d: 'Reservar, crear perros y subir fotos necesitan internet.' } ] },

      { seccion: 'ayuda', rol: 'todos', kicker: '7 · Ayuda', marca: '8', titulo: 'Si algo no sale.', bloques: [
        { tipo: 'filas', items: [
          { t: 'No veo a mi paseador', d: 'Pídele una invitación y entra con el mismo correo al que te invitó.' },
          { t: 'No pude verificar mi documento', d: 'Repite la foto con buena luz. Si aparece en uso en otra cuenta, pide la revisión en «Mis datos».' },
          { t: 'Tengo una duda de un paseo', d: 'Escríbele a tu paseador o empresa: sus datos están en «Perfil».' },
          { t: 'Quiero irme', d: 'En «Perfil» está «Salir del negocio» y en «Mis datos» puedes eliminar tu cuenta. Si el negocio es tuyo, pide el cierre en «Mis datos»: lo hace soporte.' } ] } ] },

      { seccion: 'terminos', rol: 'todos', kicker: 'Legal', titulo: 'Términos y condiciones.', legal: true, bloques: [
        { tipo: 'p', texto: 'Los aceptas al crear tu cuenta. Esto es un resumen: el texto que vale es el completo.', suave: true },
        { tipo: 'filas', items: [
          { t: 'DevDogs es la herramienta', d: 'El paseo lo presta tu paseador o empresa, que responde por su servicio.' },
          { t: 'Los pagos van directo', d: 'DevDogs no recibe ni procesa pagos.' },
          { t: 'Si algo cambia', d: 'Te lo mostramos en la app para que lo revises.' } ] },
        { tipo: 'enlace', texto: 'Leer los términos completos', a: '/politicas' } ] },
      { seccion: 'privacidad', rol: 'todos', kicker: 'Legal', titulo: 'Tratamiento de datos.', legal: true, bloques: [
        { tipo: 'p', texto: 'Cómo cuidamos tu información, según la Ley 1581 de 2012. También es un resumen.', suave: true },
        { tipo: 'filas', items: [
          { t: 'Para qué usamos tus datos', d: 'Para tu cuenta, tus paseos y saber quién acepta los términos. No los vendemos.' },
          { t: 'Tu ubicación', d: 'No rastreamos a nadie. El punto donde recogen a tu perro solo se guarda si alguien lo registra.' },
          { t: 'Tus derechos', d: 'En «Mis datos» puedes consultar, corregir y descargar tu información, y eliminar tu cuenta o pedir su cierre si tienes un negocio.' } ] },
        { tipo: 'enlace', texto: 'Leer la política de datos completa', a: '/privacidad' } ] },

      { tipo: 'contra', titulo: 'Gracias por pasear con nosotros.', bloques: [ { tipo: 'byte', mode: 'ventana', ancho: 260 } ] }
    ]
  };
  if (typeof window !== 'undefined') window.DevDogsManualContenido = C;
  if (typeof module !== 'undefined' && module.exports) module.exports = C;
})();
