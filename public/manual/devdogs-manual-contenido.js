/*!
 * Contenido del manual de DevDogs.
 * Se edita aquí, sin tocar el componente. Cada página tiene bloques simples:
 *   p (párrafo), lead (entrada), pasos, filas, nota, iconos, byte (Byte en vivo), clausulas (texto legal).
 * rol: 'todos' | 'paseador' | 'dueno'  → con <devdogs-manual rol="dueno"> solo se ven las páginas de ese rol y las de todos.
 * badge: etiqueta pequeña en la página (p. ej. 'Próximamente' o 'Borrador').
 * Los textos legales son un BORRADOR: deben revisarse con un abogado antes de publicar la app.
 */
(function () {
  // las imágenes de las tapas van junto a este archivo, así se encuentran en web, Capacitor y Tauri
  var base = (document.currentScript && document.currentScript.src || '').replace(/[^/]*$/, '');
  var C = {
    titulo: 'DevDogs · Manual de uso',
    pie: 'DevDogs · Manual de uso',
    version: 'Versión 1.0 · noviembre de 2026',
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
      { tipo: 'byte-portada', bloques: [ { tipo: 'byte', mode: 'completo', ancho: 300 }, { tipo: 'p', texto: 'Hola, soy Byte. Te acompaño en la app.', centro: true, suave: true } ] },

      { tipo: 'indice', titulo: 'Contenido' },
      { seccion: 'empezar', rol: 'todos', kicker: 'Antes de empezar', marca: '1', titulo: 'Qué es DevDogs.', bloques: [
        { tipo: 'lead', texto: 'DevDogs reemplaza el WhatsApp, el Excel y las libretas con los que hoy se organizan los paseos.' },
        { tipo: 'filas', items: [
          { t: 'Para paseadores y empresas', d: 'Tu agenda del día, la ficha de cada perro, tus clientes y sus cuentas.' },
          { t: 'Para dueños', d: 'Agenda paseos y mira cómo va el de tu perro, sin escribirle a nadie.' },
          { t: 'No es un marketplace', d: 'DevDogs no te asigna paseadores desconocidos: conecta a tu paseador de siempre con sus clientes.' } ] } ] },

      { seccion: 'empezar', rol: 'todos', kicker: 'Antes de empezar', titulo: 'Tres cosas y listo.', bloques: [
        { tipo: 'iconos', items: [
          { icono: 'telefono', t: 'Tu teléfono', d: 'o tu computador' },
          { icono: 'wifi', t: 'Internet', d: 'la primera vez' },
          { icono: 'perro', t: 'Tus perros', d: 'o tus clientes' } ] },
        { tipo: 'p', texto: 'Puedes descargar la app o entrar desde la web. Es la misma cuenta en los dos.', suave: true },
        { tipo: 'filas', items: [
          { t: 'Necesitan internet', d: 'Crear la cuenta, agendar y ver el paseo en vivo.' },
          { t: 'Funcionan sin internet', d: 'Tu agenda, las fichas y los registros: se guardan y se sincronizan al volver la conexión.' } ] } ] },

      { seccion: 'cuenta', rol: 'todos', kicker: '1 · Crear tu cuenta', marca: '2', titulo: 'Elige. Completa. Listo.', bloques: [
        { tipo: 'pasos', items: [
          { t: 'Elige quién eres', d: 'Paseador, empresa de paseos o dueño de perro. Cambia lo que verás en la app.' },
          { t: 'Cuéntanos de ti', d: 'Tu nombre, una foto y tu teléfono, para que te reconozcan.' } ] } ] },
      { seccion: 'cuenta', rol: 'todos', kicker: '1 · Crear tu cuenta', titulo: 'Un último paso.', bloques: [
        { tipo: 'pasos', desde: 3, items: [
          { t: 'Tu zona', d: 'La ciudad y el barrio donde paseas o vives. Si tienes negocio, su nombre.' },
          { t: 'Datos de cobro', d: 'Solo paseadores y empresas: tipo y número de documento o NIT, para que tus clientes te paguen.' } ] },
        { tipo: 'nota', t: 'Un detalle importante', d: 'Los dueños no necesitan datos de cobro: pagan directamente a su paseador.' } ] },

      { seccion: 'byte', rol: 'todos', kicker: '2 · Conoce a Byte', marca: '3', titulo: 'Tu asistente, Byte.', bloques: [
        { tipo: 'byte', mode: 'completo', ancho: 200 },
        { tipo: 'filas', items: [
          { t: 'Te mira', d: 'Sigue el movimiento de tu dedo o del mouse.' },
          { t: 'Te explica', d: 'Toca el signo ? de cualquier sección y Byte te muestra cómo usarla.' },
          { t: 'Descansa', d: 'Si no usas la app un rato, cierra los ojos y se duerme.' } ] } ] },
      { seccion: 'byte', rol: 'todos', kicker: '2 · Conoce a Byte', titulo: 'La isla.', bloques: [
        { tipo: 'p', texto: 'Con la app instalada, Byte vive en una isla pequeña arriba de la pantalla, aunque estés en otra aplicación.' },
        { tipo: 'byte', mode: 'isla', ancho: 270 },
        { tipo: 'filas', items: [
          { t: 'Tócala', d: 'Se abre y te muestra la ruta, la distancia, el tiempo y cuánto falta del paseo.' },
          { t: 'Ciérrala', d: 'Con la flecha de arriba. Para todo lo demás, toca «Abrir app».' } ] } ] },

      { seccion: 'dueno', rol: 'dueno', kicker: '3 · Para dueños', marca: '4', titulo: 'Agenda un paseo.', bloques: [
        { tipo: 'pasos', items: [
          { t: 'Elige a tu perro', d: 'Si tienes varios, puedes agendar a más de uno.' },
          { t: 'Escoge día y hora', d: 'Verás los horarios que tu paseador tiene libres.' },
          { t: 'Envía la solicitud', d: 'Tu paseador la recibe y la confirma.' } ] },
        { tipo: 'nota', t: 'Confirmación', d: 'El paseo queda agendado cuando tu paseador lo confirma. Te avisamos en la app.' } ] },
      { seccion: 'dueno', rol: 'dueno', kicker: '3 · Para dueños', titulo: 'Sigue el paseo.', bloques: [
        { tipo: 'byte', mode: 'isla-abierta', ancho: 640, zoom: 0.62 },
        { tipo: 'filas', items: [
          { t: 'Estimado', d: 'Durante el paseo, la barra avanza según la hora de inicio y la duración planeada.' },
          { t: 'En vivo', d: 'Cuando falten unos 10 minutos para la entrega, verás dónde va tu perro en tiempo real.' } ] } ] },

      { seccion: 'paseador', rol: 'paseador', kicker: '4 · Para paseadores', marca: '5', titulo: 'Tu día, a la vista.', bloques: [
        { tipo: 'filas', items: [
          { t: 'Agenda del día', d: 'Todos tus paseos en orden, con la hora y la dirección de cada perro.' },
          { t: 'Solicitudes', d: 'Las que te envían tus clientes: confírmalas o propón otro horario.' },
          { t: 'Grupos', d: 'Si paseas a varios perros juntos, quedan en el mismo turno.' } ] },
        { tipo: 'nota', t: 'Byte te lo recuerda', d: 'Te avisa cuántos paseos te quedan hoy.' } ] },
      { seccion: 'paseador', rol: 'paseador', kicker: '4 · Para paseadores', titulo: 'Entrada y salida.', bloques: [
        { tipo: 'pasos', items: [
          { t: 'Recoge al perro', d: 'Toca «Iniciar paseo»: el dueño ve que empezó.' },
          { t: 'Pasea tranquilo', d: 'No tienes que hacer nada más: el avance se calcula solo.' },
          { t: 'Entrégalo', d: 'Toca «Terminar paseo». Queda registrado con la hora.' } ] },
        { tipo: 'nota', t: 'Últimos 10 minutos', d: 'Al acercarte a la entrega, la app comparte tu ubicación para que el dueño baje a tiempo. Solo mientras dura el paseo.' } ] },
      { seccion: 'paseador', rol: 'paseador', kicker: '4 · Para paseadores', titulo: 'Fichas y cuentas.', bloques: [
        { tipo: 'filas', items: [
          { t: 'Ficha del perro', d: 'Nombre, raza, edad, cuidados, medicación y cómo se porta en la calle.' },
          { t: 'Datos del cliente', d: 'Dirección, teléfono y con quién dejar al perro.' },
          { t: 'Cuentas por cliente', d: 'Cuántos paseos lleva, cuánto va y qué ya pagó.' },
          { t: 'Exportar', d: 'Lleva tus datos a Notion, CSV o Excel cuando quieras.' } ] } ] },

      { seccion: 'pagos', rol: 'todos', kicker: '5 · Pagos', marca: '6', titulo: 'Pagas directo a tu paseador.', bloques: [
        { tipo: 'lead', texto: 'DevDogs no cobra los paseos ni guarda datos de tarjetas.' },
        { tipo: 'filas', items: [
          { t: 'Cómo pagar', d: 'Con el QR, la llave o la cuenta que tu paseador tiene en su perfil.' },
          { t: 'Lo que lleva la app', d: 'El registro de paseos y de lo pagado, para que las cuentas siempre cuadren.' },
          { t: 'Precios', d: 'Los acuerdas con tu paseador. DevDogs no fija tarifas.' } ] } ] },

      { seccion: 'conexion', rol: 'todos', kicker: '6 · Avisos y sin conexión', marca: '7', badge: 'Próximamente', titulo: 'Byte te avisa.', bloques: [
        { tipo: 'filas', items: [
          { t: 'Paseo en 15 minutos', d: 'Para que tengas al perro listo.' },
          { t: 'Tu paseador está cerca', d: 'Para que bajes a tiempo.' },
          { t: 'Medicación', d: 'A la hora que la tenga indicada tu perro.' },
          { t: 'Por WhatsApp', d: 'Para quien solo usa la web. Lo estamos preparando.' } ] } ] },
      { seccion: 'conexion', rol: 'todos', kicker: '6 · Avisos y sin conexión', titulo: 'Sin internet, también.', bloques: [
        { tipo: 'p', texto: 'DevDogs sigue funcionando aunque te quedes sin señal en la calle.' },
        { tipo: 'pasos', items: [
          { t: 'Sigue usando la app', d: 'Agenda, fichas, entradas y salidas se guardan en tu teléfono.' },
          { t: 'Vuelve la conexión', d: 'Todo se sincroniza solo, sin que tengas que hacer nada.' } ] },
        { tipo: 'nota', t: 'Lo único que espera', d: 'El paseo en vivo y las solicitudes nuevas necesitan internet.' } ] },

      { seccion: 'ayuda', rol: 'todos', kicker: '7 · Ayuda', marca: '8', titulo: 'Si algo no sale.', bloques: [
        { tipo: 'filas', items: [
          { t: 'No veo a mi paseador', d: 'Pídele el enlace de invitación: así quedan conectados.' },
          { t: 'El paseo no avanza', d: 'Revisa tu conexión. El avance estimado sigue aunque estés sin señal.' },
          { t: 'Quiero cambiar mi rol', d: 'Desde tu perfil, en Ajustes.' },
          { t: 'Hablar con nosotros', d: 'Desde Ajustes → Ayuda, dentro de la app.' } ] } ] },

      { seccion: 'terminos', rol: 'todos', kicker: 'Legal', badge: 'Borrador', titulo: 'Términos y condiciones.', legal: true, bloques: [
        { tipo: 'p', texto: 'Al crear una cuenta o usar DevDogs aceptas estos términos. Léelos con calma.', suave: true },
        { tipo: 'clausulas', items: [
          { n: '1', t: 'Quiénes somos', d: 'DevDogs es una herramienta digital para organizar paseos de perros, operada desde Medellín, Colombia. Los datos de la empresa responsable (razón social, NIT, domicilio y correo de contacto) se publicarán aquí antes del lanzamiento.' },
          { n: '2', t: 'Qué hace DevDogs', d: 'DevDogs ofrece agenda, fichas, registros, seguimiento estimado y avisos. No presta el servicio de paseo, no contrata ni emplea a los paseadores y no es un intermediario que asigne paseadores.' },
          { n: '3', t: 'Tu cuenta', d: 'Debes dar datos verdaderos y mantener tu contraseña en reserva. Eres responsable de lo que se haga con tu cuenta. Si eres menor de edad, no puedes crear una cuenta.' },
          { n: '4', t: 'El paseo es un acuerdo entre dueño y paseador', d: 'Precio, horarios, cuidados y condiciones los acuerdan directamente el dueño y el paseador. El paseador responde por la prestación del paseo.' } ] } ] },
      { seccion: 'terminos', rol: 'todos', kicker: 'Legal', badge: 'Borrador', titulo: 'Términos y condiciones.', legal: true, bloques: [
        { tipo: 'clausulas', items: [
          { n: '5', t: 'Pagos', d: 'DevDogs no recibe, procesa ni retiene pagos. Los pagos se hacen fuera de la app, por los medios que indique el paseador. DevDogs no responde por esos pagos.' },
          { n: '6', t: 'Ubicación y seguimiento', d: 'El avance del paseo se muestra como una estimación. La ubicación real solo se comparte en los últimos minutos antes de la entrega y únicamente mientras dura el paseo.' },
          { n: '7', t: 'Uso adecuado', d: 'No puedes usar DevDogs para fines ilegales, para suplantar a otra persona ni para afectar el funcionamiento de la app o la información de otros usuarios.' },
          { n: '8', t: 'Disponibilidad', d: 'Trabajamos para que DevDogs funcione siempre, incluso sin conexión, pero puede tener interrupciones por mantenimiento o fallas ajenas a nosotros.' },
          { n: '9', t: 'Propiedad intelectual', d: 'La marca DevDogs, Byte, el diseño y el software pertenecen a sus titulares. Tus datos y los de tus perros son tuyos.' } ] } ] },
      { seccion: 'terminos', rol: 'todos', kicker: 'Legal', badge: 'Borrador', titulo: 'Términos y condiciones.', legal: true, bloques: [
        { tipo: 'clausulas', items: [
          { n: '10', t: 'Responsabilidad', d: 'En la medida que lo permita la ley, DevDogs no responde por lo que ocurra durante los paseos ni por los acuerdos entre dueños y paseadores. Esto no limita los derechos que te da el Estatuto del Consumidor (Ley 1480 de 2011 y sus modificaciones).' },
          { n: '11', t: 'Suspensión y cierre', d: 'Puedes cerrar tu cuenta cuando quieras desde Ajustes. Podemos suspender cuentas que incumplan estos términos, avisándote el motivo.' },
          { n: '12', t: 'Cambios', d: 'Si cambiamos estos términos te avisaremos en la app antes de que empiecen a regir.' },
          { n: '13', t: 'Ley aplicable', d: 'Estos términos se rigen por las leyes de Colombia. Como consumidor, también puedes acudir a la Superintendencia de Industria y Comercio.' } ] },
        { tipo: 'nota', t: 'Borrador', d: 'Este texto es un punto de partida y debe revisarlo un abogado antes de publicar la app.' } ] },

      { seccion: 'privacidad', rol: 'todos', kicker: 'Legal', badge: 'Borrador', titulo: 'Tratamiento de datos.', legal: true, bloques: [
        { tipo: 'p', texto: 'Cómo cuidamos tu información, según la Ley 1581 de 2012 y sus decretos reglamentarios.', suave: true },
        { tipo: 'clausulas', items: [
          { n: '1', t: 'Responsable', d: 'DevDogs, con los datos de contacto que se publicarán en esta sección antes del lanzamiento.' },
          { n: '2', t: 'Qué datos tratamos', d: 'Nombre, foto, teléfono, ciudad y zona; datos de tus perros; registros de paseos; ubicación del paseador solo en los últimos minutos de cada paseo; y, para paseadores, tipo y número de documento o NIT.' },
          { n: '3', t: 'Para qué', d: 'Crear y mantener tu cuenta, organizar los paseos, mostrar su avance, enviar avisos, sincronizar la información y dar soporte. No vendemos tus datos.' },
          { n: '4', t: 'Con quién los compartimos', d: 'Con el dueño o el paseador con quien te conectas, y con proveedores tecnológicos que alojan la app, que pueden estar fuera de Colombia y deben protegerlos.' } ] } ] },
      { seccion: 'privacidad', rol: 'todos', kicker: 'Legal', badge: 'Borrador', titulo: 'Tratamiento de datos.', legal: true, bloques: [
        { tipo: 'clausulas', items: [
          { n: '5', t: 'Tus derechos', d: 'Conocer, actualizar y rectificar tus datos; pedir prueba de tu autorización; saber cómo se usan; revocar la autorización o pedir que se borren; acceder a ellos gratis; y presentar quejas ante la Superintendencia de Industria y Comercio.' },
          { n: '6', t: 'Cómo ejercerlos', d: 'Desde Ajustes → Privacidad o por el canal de contacto. Respondemos las consultas en máximo 10 días hábiles y los reclamos en máximo 15 días hábiles.' },
          { n: '7', t: 'Autorización', d: 'Al crear tu cuenta nos autorizas a tratar tus datos para estas finalidades. Puedes revocarla en cualquier momento.' },
          { n: '8', t: 'Vigencia', d: 'Esta política rige desde su publicación. Conservamos tus datos mientras tengas tu cuenta activa o lo exija la ley.' } ] },
        { tipo: 'nota', t: 'Borrador', d: 'Antes del lanzamiento hay que completar los datos del responsable y revisar el texto con un abogado.' } ] },

      { tipo: 'contra', titulo: 'Gracias por pasear con nosotros.', bloques: [ { tipo: 'byte', mode: 'ventana', ancho: 260 } ] }
    ]
  };
  if (typeof window !== 'undefined') window.DevDogsManualContenido = C;
  if (typeof module !== 'undefined' && module.exports) module.exports = C;
})();
