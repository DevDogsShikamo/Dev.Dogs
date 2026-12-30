/*!
 * <byte-buddy> — Byte, la mascota de DevDogs (Web Component, sin dependencias)
 * ------------------------------------------------------------------------
 * Formas de verse (atributo "mode"):
 *   mode="completo" (por defecto): círculo de luz completo con orejas caídas; la cabeza gira en 3D.
 *   mode="ventana": para modo ventana o widgets; ventana luminosa con el resplandor que sube
 *                   desde abajo, las orejas caídas a los lados y los ojos asomándose.
 *   mode="isla": isla cerrada, píldora hundida para la parte superior de la pantalla (ojos asomándose).
 *   mode="isla-abierta": la tarjeta de la isla rectangular: a la izquierda los ojos y el botón Abrir DevDogs;
 *                   a la derecha el texto y la información del paseo (ruta, distancia restante, km y tiempo).
 *                   En las islas los ojos siguen el puntero solo cuando pasa por dentro.
 * En todas: los ojos siguen el puntero (suave, igual a cualquier tamaño), parpadeo y respiración.
 *
 * Uso (cualquier framework, incluido Muten):
 *   import './byte-buddy-face.js';
 *   <byte-buddy style="width:240px"></byte-buddy>
 *   <byte-buddy mode="ventana" style="width:320px"></byte-buddy>
 *
 *   <byte-buddy mode="isla" style="width:240px"></byte-buddy>
 *   <byte-buddy mode="isla-abierta" style="width:760px"></byte-buddy>
 *
 * sin-fondo: en el modo completo quita la ventana blanca; Byte queda sobre el fondo de la página.
 * Islas: tocar mode="isla" la abre (pasa a "isla-abierta"); la abierta se cierra con su botón o Escape.
 *   La isla abierta (rectangular) muestra la ruta que envía la app de DevDogs:
 *     el.ruta = [[lat, lng], ...]  (o atributo ruta="[[6.21,-75.57],...]")
 *     inicio (fecha ISO o ms) + duracion (min): el avance se ESTIMA con el tiempo, como barra de carga.
 *     en-vivo + el.posicion = [lat, lng] (o posicion="lat,lng") + llega-en (min): avance REAL;
 *       la app lo activa unos 10 min antes de llegar al punto de entrega.
 *     mascota, paseador. Muestra distancia restante con barra, km recorridos y tiempo de paseo.
 *     Es solo información general: el botón "Abrir DevDogs" avisa "byte-abrir-app" para abrir la app completa.
 *     titulo, detalle, aviso (y lang="en"): lo que dice la app cuando no hay un paseo en curso; en lugar de la ruta van
 *       los hijos de la etiqueta: <byte-buddy mode="isla-abierta" titulo="El paseo de Max" detalle="Hoy 15:00">…</byte-buddy>
 *   Antes de cambiar emite el evento "byte-isla" (detail.abierta); con preventDefault() se cancela.
 *   toggle="off" desactiva el toque si la app quiere controlarlo ella misma.
 * quieto: sigue el puntero y parpadea, y entre una cosa y otra no dibuja nada: no respira ni mira alrededor
 *   por su cuenta. Es para tenerlo siempre a la vista: la animación continua gasta batería. Si el equipo pide menos
 *   movimiento, mira al frente y tampoco parpadea.
 *
 * El modo se puede cambiar en vivo: el.setAttribute('mode', 'ventana').
 * El tamaño lo controla el CSS (ancho; el alto se ajusta solo). Usa Shadow DOM.
 */
(function () {
  // seguro para SSR / pre-render y para cargas dobles (web, Capacitor y Tauri)
  if (typeof window === 'undefined' || !window.customElements || customElements.get('byte-buddy')) return;
  if (typeof window === 'undefined' || customElements.get('byte-buddy')) return;
  var TEMPLATES = { completo: `<svg part="svg" viewBox="96 70 554 640" role="img" aria-label="Byte: ventana luminosa con un círculo de luz azul completo y dos ojos ovalados">
<defs>
<!-- forma de la ventana: arco arriba, curva suave abajo -->
<path id="win" d="M 110 150 Q 110 118 146 114 Q 373 80 600 114 Q 636 118 636 150 L 636 640 Q 636 654 616 658 Q 373 694 130 658 Q 110 654 110 640 Z"/>
<filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="11"/></filter>
<filter id="edge" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3"/></filter>
<filter id="b2" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2"/></filter>
<filter id="b6" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="6"/></filter>
<filter id="b14" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="14"/></filter>
<mask id="inside" maskUnits="userSpaceOnUse" x="0" y="0" width="735" height="766">
<use href="#win" fill="#fff" filter="url(#edge)"/>
</mask>
<!-- resplandor: elipse centrada en el borde inferior -->
<radialGradient id="dome" gradientUnits="userSpaceOnUse" cx="373" cy="410" r="236" >
<stop offset="0" stop-color="#3aa2ec"/>
<stop offset=".10" stop-color="#44acf3"/>
<stop offset=".25" stop-color="#5fbdff"/>
<stop offset=".38" stop-color="#74c6ff"/>
<stop offset=".50" stop-color="#8bcffe"/>
<stop offset=".60" stop-color="#a1d8fe" stop-opacity=".95"/>
<stop offset=".72" stop-color="#acdcfe" stop-opacity=".72"/>
<stop offset=".84" stop-color="#bde3fe" stop-opacity=".42"/>
<stop offset=".94" stop-color="#d2ecff" stop-opacity=".14"/>
<stop offset="1" stop-color="#e6f4ff" stop-opacity="0"/>
</radialGradient>
<!-- capa baja: más saturación cerca del borde inferior, también circular -->
<radialGradient id="domeLow" gradientUnits="userSpaceOnUse" cx="373" cy="410" r="175">
<stop offset="0" stop-color="#3aa6f2" stop-opacity="1"/>
<stop offset=".45" stop-color="#55b9fd" stop-opacity=".88"/>
<stop offset=".75" stop-color="#7fc9fe" stop-opacity=".68"/>
<stop offset=".92" stop-color="#b4dcff" stop-opacity=".3"/>
<stop offset="1" stop-color="#d4ebff" stop-opacity="0"/>
</radialGradient>
<!-- borde lavanda / rosa del resplandor -->
<radialGradient id="rim" gradientUnits="userSpaceOnUse" cx="373" cy="410" r="236" >
<stop offset=".78" stop-color="#c9c4ff" stop-opacity="0"/>
<stop offset=".88" stop-color="#cfc8ff" stop-opacity=".65"/>
<stop offset=".95" stop-color="#fcdcfb" stop-opacity=".8"/>
<stop offset="1.0" stop-color="#ffe9fd" stop-opacity="0"/>
</radialGradient>
<linearGradient id="rimFade" gradientUnits="userSpaceOnUse" x1="137" y1="0" x2="609" y2="0">
<stop offset="0" stop-color="#fff"/><stop offset=".22" stop-color="#fff"/><stop offset=".4" stop-color="#000"/><stop offset=".6" stop-color="#000"/><stop offset=".78" stop-color="#fff"/><stop offset="1" stop-color="#fff"/>
</linearGradient>
<filter id="b24" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="24"/></filter>
<mask id="lowerOnly" maskUnits="userSpaceOnUse" x="0" y="0" width="735" height="766">
<rect width="735" height="766" fill="#000"/>
<g filter="url(#b24)" fill="#fff">
<polygon points="373,410 60,197 60,623"/>
<polygon points="373,410 686,197 686,623"/>
</g>
</mask>
<!-- línea luminosa del borde inferior: rosa a los lados -->
<linearGradient id="lip" gradientUnits="userSpaceOnUse" x1="130" y1="0" x2="615" y2="0">
<stop offset="0" stop-color="#ffd9fb" stop-opacity="0"/>
<stop offset=".1" stop-color="#ffd2fb" stop-opacity=".9"/>
<stop offset=".25" stop-color="#e9d6ff" stop-opacity=".45"/>
<stop offset=".5" stop-color="#d8ecff" stop-opacity=".2"/>
<stop offset=".75" stop-color="#e9d6ff" stop-opacity=".45"/>
<stop offset=".9" stop-color="#ffd2fb" stop-opacity=".9"/>
<stop offset="1" stop-color="#ffd9fb" stop-opacity="0"/>
</linearGradient>
<!-- nariz (como en "estilos sin render") -->
<radialGradient id="noseG" cx="40%" cy="30%" r="75%"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d8ecfb"/></radialGradient>
<filter id="noseSh" x="-50%" y="-50%" width="200%" height="220%"><feDropShadow dx="0" dy="8" stdDeviation="5" flood-color="#0a46aa" flood-opacity=".3"/></filter>
<!-- orejas: el mismo degradado del resplandor, más intenso en la base -->
<radialGradient id="earG" cx="70%" cy="22%" r="115%">
<stop offset="0" stop-color="#a9dcfe"/>
<stop offset=".3" stop-color="#8fd1fe"/>
<stop offset=".55" stop-color="#6cc2fc"/>
<stop offset=".75" stop-color="#4fb1f6"/>
<stop offset=".9" stop-color="#3fa6f0"/>
<stop offset="1" stop-color="#389eea"/>
</radialGradient>
<radialGradient id="earGR" cx="30%" cy="22%" r="115%">
<stop offset="0" stop-color="#a9dcfe"/>
<stop offset=".3" stop-color="#8fd1fe"/>
<stop offset=".55" stop-color="#6cc2fc"/>
<stop offset=".75" stop-color="#4fb1f6"/>
<stop offset=".9" stop-color="#3fa6f0"/>
<stop offset="1" stop-color="#389eea"/>
</radialGradient>
<filter id="earBlur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="4"/></filter>
<!-- ojos -->
<radialGradient id="eyeL" cx="42%" cy="34%" r="70%"><stop offset="0" stop-color="#fafdff"/><stop offset=".55" stop-color="#f6fbff"/><stop offset=".85" stop-color="#ecf7ff"/><stop offset="1" stop-color="#dcf0ff"/></radialGradient>
<radialGradient id="eyeR" cx="44%" cy="34%" r="70%"><stop offset="0" stop-color="#fafdff"/><stop offset=".55" stop-color="#f6fbff"/><stop offset=".85" stop-color="#ecf8ff"/><stop offset="1" stop-color="#d8f3ff"/></radialGradient>
</defs>

<rect width="735" height="766" fill="#f1f1f1"/>
<!-- ventana blanca con bordes difuminados (se quita con el atributo sin-fondo) -->
<use class="fondo" href="#win" fill="#ffffff" filter="url(#soft)"/>
<use class="fondo" href="#win" fill="#ffffff" filter="url(#b6)" transform="translate(373 383) scale(.97) translate(-373 -383)"/>

<g id="recorte" mask="url(#inside)">
<g id="head">
<g id="glow">
<rect x="100" y="80" width="546" height="620" fill="url(#dome)"/>
<rect x="100" y="80" width="546" height="620" fill="url(#domeLow)" filter="url(#b24)"/>
<!-- media luna: gruesa en el centro y afilada hacia los extremos -->
<g id="facePink" fill="#fbdcfd" opacity=".8" filter="url(#b18)">
<path d="M 216 253 A 222 222 0 0 0 216 567 A 600 600 0 0 1 216 253 Z"/>
<path d="M 530 253 A 222 222 0 0 1 530 567 A 600 600 0 0 0 530 253 Z"/>
</g>
<g id="earL">
<g transform="translate(0 60)" fill="#0b4fb8" opacity=".38" filter="url(#b14)"><path d="M 300.0 192 C 238.0 170 168.0 208 156.0 286 C 148.0 344 166.0 392 200.0 388 C 230.0 384 236.0 342 248.0 304 C 260.0 272 296.0 230 300.0 192 Z"/></g>
<g filter="url(#earBlur)" transform="translate(0 52)"><path d="M 300.0 192 C 238.0 170 168.0 208 156.0 286 C 148.0 344 166.0 392 200.0 388 C 230.0 384 236.0 342 248.0 304 C 260.0 272 296.0 230 300.0 192 Z" fill="url(#earG)"/></g>
<g transform="translate(0 52)" fill="#fbdcfd" opacity="1" filter="url(#b18)"><path d="M 187.0 218 C 159.0 240 147.0 268 147.0 296 C 147.0 324 151.0 344 163.0 364 C 171.0 342 177.0 320 177.0 296 C 177.0 268 181.0 242 187.0 218 Z"/></g>
</g>
<g id="earR">
<g transform="translate(0 60)" fill="#0b4fb8" opacity=".38" filter="url(#b14)"><path d="M 446.0 192 C 508.0 170 578.0 208 590.0 286 C 598.0 344 580.0 392 546.0 388 C 516.0 384 510.0 342 498.0 304 C 486.0 272 450.0 230 446.0 192 Z"/></g>
<g filter="url(#earBlur)" transform="translate(0 52)"><path d="M 446.0 192 C 508.0 170 578.0 208 590.0 286 C 598.0 344 580.0 392 546.0 388 C 516.0 384 510.0 342 498.0 304 C 486.0 272 450.0 230 446.0 192 Z" fill="url(#earGR)"/></g>
<g transform="translate(0 52)" fill="#fbdcfd" opacity="1" filter="url(#b18)"><path d="M 559.0 218 C 587.0 240 599.0 268 599.0 296 C 599.0 324 595.0 344 583.0 364 C 575.0 342 569.0 320 569.0 296 C 569.0 268 565.0 242 559.0 218 Z"/></g>
</g>
<!-- resplandor rosa como en la réplica: manchas suaves a los lados, no un borde -->
<filter id="b18" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="13"/></filter>
</g>
<!-- ojo izquierdo: inclinado, con borde cian por fuera -->
<g id="eyeLg"><g id="eyeLb" transform="rotate(-12 299 410)">
<ellipse cx="293" cy="410" rx="46" ry="72" fill="#4fdfff" opacity=".9" filter="url(#b2)"/>
<ellipse cx="304" cy="410" rx="46" ry="72" fill="#e9b8ff" opacity=".25" filter="url(#b2)"/>
<ellipse cx="299" cy="410" rx="46" ry="72" fill="url(#eyeL)"/>
</g></g>
<!-- ojo derecho -->
<g id="eyeRg"><g id="eyeRb" transform="rotate(12 455 410)">
<ellipse cx="461" cy="410" rx="46" ry="72" fill="#4fe8ff" opacity=".9" filter="url(#b2)"/>
<ellipse cx="450" cy="410" rx="46" ry="72" fill="#e9b8ff" opacity=".25" filter="url(#b2)"/>
<ellipse cx="455" cy="410" rx="46" ry="72" fill="url(#eyeR)"/>
</g></g>
</g>
</g>
</svg>`, ventana: `<svg part="svg" viewBox="96 196 554 390" role="img" aria-label="Byte: ventana luminosa con resplandor azul y dos ojos ovalados que se asoman">
<defs>
<!-- forma de la ventana: arco arriba, curva suave abajo -->
<path id="win" d="M 116 268 Q 116 240 150 236 Q 372 204 596 236 Q 630 240 630 268 L 630 512 Q 630 526 610 530 Q 372 566 134 530 Q 116 526 116 512 Z"/>
<filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="11"/></filter>
<filter id="edge" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3"/></filter>
<filter id="b2" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2"/></filter>
<filter id="b6" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="6"/></filter>
<filter id="b14" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="14"/></filter>
<mask id="inside" maskUnits="userSpaceOnUse" x="0" y="0" width="735" height="766">
<use href="#win" fill="#fff" filter="url(#edge)"/>
</mask>
<!-- resplandor: elipse centrada en el borde inferior -->
<radialGradient id="dome" gradientUnits="userSpaceOnUse" cx="375" cy="556" r="236" >
<stop offset="0" stop-color="#3aa2ec"/>
<stop offset=".10" stop-color="#44acf3"/>
<stop offset=".25" stop-color="#5fbdff"/>
<stop offset=".38" stop-color="#74c6ff"/>
<stop offset=".50" stop-color="#8bcffe"/>
<stop offset=".60" stop-color="#a1d8fe"/>
<stop offset=".72" stop-color="#bfe3fd"/>
<stop offset=".84" stop-color="#def0fe"/>
<stop offset=".94" stop-color="#f5fbff"/>
<stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
</radialGradient>
<!-- capa baja: más saturación cerca del borde inferior, también circular -->
<radialGradient id="domeLow" gradientUnits="userSpaceOnUse" cx="375" cy="556" r="175">
<stop offset="0" stop-color="#3aa6f2" stop-opacity="1"/>
<stop offset=".45" stop-color="#55b9fd" stop-opacity=".88"/>
<stop offset=".75" stop-color="#7fc9fe" stop-opacity=".68"/>
<stop offset=".92" stop-color="#b4dcff" stop-opacity=".3"/>
<stop offset="1" stop-color="#d4ebff" stop-opacity="0"/>
</radialGradient>
<!-- borde lavanda / rosa del resplandor -->
<radialGradient id="rim" gradientUnits="userSpaceOnUse" cx="375" cy="556" r="236" >
<stop offset=".78" stop-color="#c9c4ff" stop-opacity="0"/>
<stop offset=".88" stop-color="#cfc8ff" stop-opacity=".65"/>
<stop offset=".95" stop-color="#fcdcfb" stop-opacity=".8"/>
<stop offset="1.0" stop-color="#ffe9fd" stop-opacity="0"/>
</radialGradient>
<linearGradient id="rimFade" gradientUnits="userSpaceOnUse" x1="0" y1="400" x2="0" y2="505">
<stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#fff"/>
</linearGradient>
<mask id="lowerOnly" maskUnits="userSpaceOnUse" x="0" y="0" width="735" height="766"><rect width="735" height="766" fill="url(#rimFade)"/></mask>
<!-- línea luminosa del borde inferior: rosa a los lados -->
<linearGradient id="lip" gradientUnits="userSpaceOnUse" x1="130" y1="0" x2="615" y2="0">
<stop offset="0" stop-color="#ffd9fb" stop-opacity="0"/>
<stop offset=".1" stop-color="#ffd2fb" stop-opacity=".9"/>
<stop offset=".25" stop-color="#e9d6ff" stop-opacity=".45"/>
<stop offset=".5" stop-color="#d8ecff" stop-opacity=".2"/>
<stop offset=".75" stop-color="#e9d6ff" stop-opacity=".45"/>
<stop offset=".9" stop-color="#ffd2fb" stop-opacity=".9"/>
<stop offset="1" stop-color="#ffd9fb" stop-opacity="0"/>
</linearGradient>
<!-- ojos -->
<radialGradient id="eyeL" cx="42%" cy="34%" r="70%"><stop offset="0" stop-color="#fafdff"/><stop offset=".55" stop-color="#f6fbff"/><stop offset=".85" stop-color="#ecf7ff"/><stop offset="1" stop-color="#dcf0ff"/></radialGradient>
<radialGradient id="eyeR" cx="44%" cy="34%" r="70%"><stop offset="0" stop-color="#fafdff"/><stop offset=".55" stop-color="#f6fbff"/><stop offset=".85" stop-color="#ecf8ff"/><stop offset="1" stop-color="#d8f3ff"/></radialGradient>
<radialGradient id="earGR" cx="30%" cy="22%" r="115%">
<stop offset="0" stop-color="#a9dcfe"/>
<stop offset=".3" stop-color="#8fd1fe"/>
<stop offset=".55" stop-color="#6cc2fc"/>
<stop offset=".75" stop-color="#4fb1f6"/>
<stop offset=".9" stop-color="#3fa6f0"/>
<stop offset="1" stop-color="#389eea"/>
</radialGradient>
<filter id="earBlur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="4"/></filter>
<filter id="b18" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="13"/></filter>
<radialGradient id="earG" cx="70%" cy="22%" r="115%">
<stop offset="0" stop-color="#a9dcfe"/>
<stop offset=".3" stop-color="#8fd1fe"/>
<stop offset=".55" stop-color="#6cc2fc"/>
<stop offset=".75" stop-color="#4fb1f6"/>
<stop offset=".9" stop-color="#3fa6f0"/>
<stop offset="1" stop-color="#389eea"/>
</radialGradient>
</defs>

<rect width="735" height="766" fill="#f1f1f1"/>
<!-- ventana blanca con bordes difuminados -->
<use href="#win" fill="#ffffff" filter="url(#soft)"/>
<use href="#win" fill="#ffffff" filter="url(#b6)" transform="translate(373 383) scale(.97) translate(-373 -383)"/>

<g mask="url(#inside)">
<g id="glow">
<rect x="100" y="200" width="540" height="380" fill="url(#dome)"/>
<rect x="100" y="200" width="540" height="380" fill="url(#domeLow)"/>
<rect x="100" y="200" width="540" height="380" fill="url(#rim)" mask="url(#lowerOnly)"/>
<!-- orejas caídas al frente, igual que en el modo completo -->
<g id="earsWin">
<g id="earL" transform="translate(-6 134) translate(300 244) scale(.9) translate(-300 -244)">
<g transform="translate(0 60)" fill="#0b4fb8" opacity=".38" filter="url(#b14)"><path d="M 300.0 192 C 238.0 170 168.0 208 156.0 286 C 148.0 344 166.0 392 200.0 388 C 230.0 384 236.0 342 248.0 304 C 260.0 272 296.0 230 300.0 192 Z"/></g>
<g filter="url(#earBlur)" transform="translate(0 52)"><path d="M 300.0 192 C 238.0 170 168.0 208 156.0 286 C 148.0 344 166.0 392 200.0 388 C 230.0 384 236.0 342 248.0 304 C 260.0 272 296.0 230 300.0 192 Z" fill="url(#earG)"/></g>
<g transform="translate(0 52)" fill="#fbdcfd" opacity="1" filter="url(#b18)"><path d="M 187.0 218 C 159.0 240 147.0 268 147.0 296 C 147.0 324 151.0 344 163.0 364 C 171.0 342 177.0 320 177.0 296 C 177.0 268 181.0 242 187.0 218 Z"/></g>
</g>
<g id="earR" transform="translate(40 134) translate(446 244) scale(.9) translate(-446 -244)">
<g transform="translate(0 60)" fill="#0b4fb8" opacity=".38" filter="url(#b14)"><path d="M 446.0 192 C 508.0 170 578.0 208 590.0 286 C 598.0 344 580.0 392 546.0 388 C 516.0 384 510.0 342 498.0 304 C 486.0 272 450.0 230 446.0 192 Z"/></g>
<g filter="url(#earBlur)" transform="translate(0 52)"><path d="M 446.0 192 C 508.0 170 578.0 208 590.0 286 C 598.0 344 580.0 392 546.0 388 C 516.0 384 510.0 342 498.0 304 C 486.0 272 450.0 230 446.0 192 Z" fill="url(#earGR)"/></g>
<g transform="translate(0 52)" fill="#fbdcfd" opacity="1" filter="url(#b18)"><path d="M 559.0 218 C 587.0 240 599.0 268 599.0 296 C 599.0 324 595.0 344 583.0 364 C 575.0 342 569.0 320 569.0 296 C 569.0 268 565.0 242 559.0 218 Z"/></g>
</g>
</g>
</g>
<path d="M 134 530 Q 372 566 610 530" fill="none" stroke="url(#lip)" stroke-width="16" filter="url(#b6)"/>
<g id="sidePinkWin"><ellipse cx="168" cy="515" rx="34" ry="44" fill="#fbdcfd" opacity=".7" filter="url(#b14)"/>
<ellipse cx="580" cy="515" rx="34" ry="44" fill="#fbdcfd" opacity=".7" filter="url(#b14)"/></g>
<!-- ojo izquierdo: inclinado, con borde cian por fuera -->
<g id="eyeLg"><g id="eyeLb" transform="rotate(-12 328 500)">
<ellipse cx="322" cy="500" rx="42" ry="65" fill="#4fdfff" opacity=".9" filter="url(#b2)"/>
<ellipse cx="333" cy="500" rx="42" ry="65" fill="#e9b8ff" opacity=".25" filter="url(#b2)"/>
<ellipse cx="328" cy="500" rx="42" ry="65" fill="url(#eyeL)"/>
</g></g>
<!-- ojo derecho -->
<g id="eyeRg"><g id="eyeRb" transform="rotate(12 471 498)">
<ellipse cx="477" cy="498" rx="42" ry="65" fill="#4fe8ff" opacity=".9" filter="url(#b2)"/>
<ellipse cx="466" cy="498" rx="42" ry="65" fill="#e9b8ff" opacity=".25" filter="url(#b2)"/>
<ellipse cx="471" cy="498" rx="42" ry="65" fill="url(#eyeR)"/>
</g></g>
</g>
</svg>` };
  // ---------- Isla (copiada exacta de la tarjeta "4 · Isla" de "Byte · estilos sin render") ----------
  var ISLA_BASE = ''
    + '.surface{position:relative;background:#fbfbfc;overflow:hidden;box-shadow:inset 0 16px 26px rgba(20,30,60,.13),inset 0 3px 6px rgba(20,30,60,.10),inset 0 -14px 22px rgba(255,255,255,.95),0 1px 0 rgba(255,255,255,1),0 -1px 0 rgba(0,0,0,.05)}'
    + '.surface::before{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 18px 6px rgba(255,255,255,.9);z-index:3;pointer-events:none}'
    + '.dome{position:absolute;left:50%;border-radius:50%;background:radial-gradient(circle at 50% 50%,#2a8ff0 0%,#3196f1 8%,#3c9ef3 15%,#4ea9f4 22%,#66b5f6 28%,#83c3f8 35%,#a0d1f9 42%,rgba(184,222,251,.85) 48%,rgba(204,232,253,.6) 54%,rgba(222,241,254,.35) 59%,rgba(238,248,255,.15) 64%,rgba(255,255,255,0) 69%);animation:dome 5s ease-in-out infinite}'
    + '.dome::after{content:"";position:absolute;inset:9%;border-radius:50%;background:conic-gradient(from 0deg,#cdeeff 0deg,rgba(205,238,255,0) 34deg,rgba(255,182,230,.9) 70deg,#ffc2ea 90deg,rgba(255,182,230,.9) 112deg,rgba(255,182,230,0) 150deg,rgba(255,182,230,0) 210deg,rgba(255,182,230,.9) 248deg,#ffc2ea 270deg,rgba(255,182,230,.9) 292deg,rgba(205,238,255,0) 326deg,#cdeeff 360deg);-webkit-mask:radial-gradient(circle,transparent 51%,#000 58%,#000 62%,transparent 69%);mask:radial-gradient(circle,transparent 51%,#000 58%,#000 62%,transparent 69%);filter:blur(9px);opacity:.8}'
    + '@keyframes dome{0%,100%{transform:scale(1)}50%{transform:scale(1.035)}}'
    + '.lip{position:absolute;left:12%;right:12%;bottom:0;height:3px;background:linear-gradient(90deg,rgba(255,170,225,0),#ffc2ea 22%,#cdeeff 50%,#ffc2ea 78%,rgba(255,170,225,0));filter:blur(1.5px);z-index:2}'
    + '.chroma{filter:drop-shadow(-1px 0 0 rgba(255,150,215,.22)) drop-shadow(1px 0 0 rgba(255,150,215,.22))}'
    + '.eye{position:absolute;width:var(--ew);height:var(--eh);border-radius:50%;z-index:2;background:radial-gradient(ellipse at 34% 28%,#fff 0 40%,#eef7ff 62%,#cfe4f7 100%);box-shadow:inset 5px 0 6px -2px rgba(70,212,255,.6),inset -5px 0 6px -2px rgba(70,212,255,.6),inset 0 -6px 9px rgba(110,160,220,.3),inset 2px 3px 4px rgba(255,255,255,.9);transform:translate(var(--lx,0),var(--ly,0)) rotate(var(--r,0deg)) scaleY(var(--blink,1));filter:drop-shadow(-1.5px 0 0 rgba(60,212,255,.6)) drop-shadow(1.5px 0 0 rgba(60,212,255,.6)) drop-shadow(0 6px 7px rgba(10,70,170,.28))}'
    + '.eye::after{content:"";position:absolute;left:24%;top:16%;width:26%;height:18%;border-radius:50%;background:rgba(255,255,255,.95);filter:blur(1px)}'
    + '.dome .core{position:absolute;left:24%;top:24%;width:52%;height:52%;border-radius:50%;background:radial-gradient(circle,rgba(14,96,226,.85) 0%,rgba(24,112,238,.45) 30%,rgba(30,120,240,.18) 55%,rgba(30,120,240,0) 80%);filter:blur(20px);opacity:.75;transform:translate(calc(var(--lx,0px) * .6),calc(var(--ly,0px) * .4))}'
    + '.dome .band{position:absolute;inset:16%;border-radius:50%;background:radial-gradient(circle,transparent 50%,rgba(90,225,240,.45) 63%,transparent 76%);filter:blur(10px)}'
    + '.haze{position:absolute;left:0;right:0;top:0;height:62%;background:linear-gradient(180deg,rgba(255,255,255,0) 0%,rgba(255,255,255,.4) 35%,rgba(255,255,255,0) 100%);z-index:1;pointer-events:none}'
    + '.bounce{position:absolute;left:18%;right:18%;bottom:-12%;height:34%;border-radius:50%;background:radial-gradient(ellipse at 50% 70%,rgba(215,245,255,.75),rgba(215,245,255,0) 70%);filter:blur(4px);z-index:1;pointer-events:none}'
    + '.surface.bloom{box-shadow:inset 0 16px 26px rgba(20,30,60,.13),inset 0 3px 6px rgba(20,30,60,.10),inset 0 -14px 22px rgba(255,255,255,.95),0 1px 0 rgba(255,255,255,1),0 -1px 0 rgba(0,0,0,.05),0 0 28px rgba(110,200,255,.16),0 0 60px rgba(170,150,255,.09)}'
    + '@media (prefers-reduced-motion: reduce){.dome{animation:none!important}}'
    + '.z{position:relative}';
  var LAYERS = '<div class="dome"><div class="band"></div><div class="core"></div></div><div class="haze"></div><div class="bounce"></div>';
  // la mascota del modo ventana, recortada a la franja de abajo (orejas, resplandor y ojos cortados por el borde)
  TEMPLATES.isla = '<div class="z" style="width:270px;height:70px"><div class="bar" part="bar"></div><div class="chroma"><div class="surface island bloom">'
    + TEMPLATES.ventana.replace('viewBox="96 196 554 390"', 'viewBox="40 318 666 222" preserveAspectRatio="xMidYMax slice"')
      // sin la forma de la ventana: el blanco es la píldora entera
      .replace(/<rect width="735" height="766" fill="#f1f1f1"\/>/, '')
      .replace(/<use href="#win" fill="#ffffff"[^>]*\/>/g, '')
      .replace('<g mask="url(#inside)">', '<g>')
    + '<div class="lip"></div></div></div></div>';
  // isla abierta: la misma tarjeta de la referencia (superficie hundida, ojos con volumen), en proporción rectangular.
  // Izquierda: los ojos de Byte y el botón para abrir la app completa. Derecha: el texto y la información del paseo (ruta, avance, botones).
  TEMPLATES['isla-abierta'] = '<div class="chroma"><div class="surface open bloom panel" part="panel">'
    + '<div class="haze"></div>'
    + '<aside class="side"><div class="eyes" aria-hidden="true"><div class="eye l"></div><div class="eye r"></div></div>'
    + '<button class="abrir" data-abrir aria-label="Abrir la app de DevDogs" title="Abrir la app de DevDogs"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 16L16 8M9 8h7v7"/></svg><span data-f="abrir">Abrir app</span></button>'
    + '</aside>'
    + '<section class="info"><header><div class="ttl"><h2 data-f="titulo"></h2><p data-f="sub"></p></div>'
    + '<span class="tag" data-f="modo"></span><button class="x" data-close aria-label="Cerrar la isla"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 14l6-6 6 6"/></svg></button></header>'
    + '<div class="map" role="img" aria-label="Ruta del paseo"><svg preserveAspectRatio="xMidYMid meet">'
    + '<path class="todo"/><path class="done"/>'
    + '<circle class="start" r="6"/><g class="goal"><circle r="9"/><circle r="3.5" fill="#fff"/></g>'
    + '<g class="dog"><circle class="halo" r="17"/><circle class="pulse" r="9"/><circle class="dot" r="7"/></g>'
    + '</svg>'
    + '<div class="left"><div class="bar" role="progressbar" aria-label="Avance del paseo" aria-valuemin="0" aria-valuemax="100"><i></i></div>'
    + '<div class="hud"><div><span class="lab">Distancia, km</span><b data-f="km"></b></div><div><span class="lab">Tiempo</span><b data-f="tiempo"></b></div><div><span class="lab">Faltan, km</span><b data-f="rest"></b></div></div></div>'
    + '</div><slot></slot>'
    + '</section></div></div>';
  var ISLA_CSS = {
    isla: ':host{display:inline-block;width:270px;line-height:0}:host(:not([toggle=off])) .surface{cursor:pointer}:host(:focus-visible){outline:2px solid #7fc6ff;outline-offset:4px;border-radius:36px}:host(:focus){outline:none}:host(:focus-visible){outline:2px solid #7fc6ff}' + ISLA_BASE
      // rectángulo detrás de la píldora, igual a la referencia (barra superior de la pantalla)
      + '.chroma{position:absolute;inset:0}'
      + '.island{position:absolute!important;top:0;left:30px;width:210px;height:70px;border-radius:35px}'
      + '.island svg{position:absolute;inset:0;width:100%;height:100%;display:block}'
      + '.island .dome{bottom:-110px;width:220px;height:220px;margin-left:-110px}'
      + '.eye{--ew:22px;--eh:32px;bottom:-8px}.eye.l{left:78px;--r:-14deg}.eye.r{right:78px;--r:12deg}',
    'isla-abierta': ':host{display:block;width:760px;max-width:100%;container-type:inline-size;container-name:isla;font:14px/1.4 Inter,system-ui,-apple-system,sans-serif;color:#1b2430}' + ISLA_BASE
      + '.chroma{border-radius:30px}'
      + '.panel{display:grid;grid-template-columns:28% minmax(0,1fr);gap:26px;aspect-ratio:875/370;min-height:330px;border-radius:30px;padding:22px 28px 20px;transform-origin:50% 0;animation:grow .5s cubic-bezier(.2,.9,.25,1)}'
      + '@keyframes grow{from{transform:scale(.32,.16);opacity:0}to{transform:none;opacity:1}}'
      + '.panel>*:not(.haze){position:relative;z-index:4}'
      + '.side{display:flex;flex-direction:column;gap:14px;min-width:0}'
      + '.eyes{position:relative;flex:1;min-height:110px}'
      + '.eye{--ew:64px;--eh:92px;top:calc(50% - 46px)}.eye.l{left:calc(50% - 78px);--r:-14deg}.eye.r{left:calc(50% + 14px);--r:12deg}'
      + 'button{font:inherit;color:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}button:focus-visible{outline:3px solid #7fc6ff;outline-offset:2px}'
      // botón sutil: blanco, borde fino y difuminado, texto azul suave
      + '.abrir{align-self:center;display:inline-flex;align-items:center;justify-content:center;gap:6px;max-width:100%;min-width:44px;min-height:40px;padding:0 14px;border:0;border-radius:20px;background:#fff;color:#3e78b8;font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;box-shadow:0 0 0 1px rgba(42,143,240,.14),0 0 10px rgba(42,143,240,.12),0 4px 14px rgba(20,40,80,.05);transition:box-shadow .2s,color .2s}.abrir:hover{color:#2a8ff0;box-shadow:0 0 0 1px rgba(42,143,240,.26),0 0 14px rgba(42,143,240,.2),0 4px 14px rgba(20,40,80,.06)}'
      + '.abrir span{overflow:hidden;text-overflow:ellipsis}.abrir svg{flex:none}'
      // si la columna es muy angosta, solo el ícono en un botón redondo
      + '.side{container-type:inline-size;container-name:lado}@container lado (max-width: 130px){.abrir{padding:0;width:44px;height:44px;border-radius:50%}.abrir span{display:none}}@container isla (max-width: 360px){.abrir{padding:0;width:44px;height:44px;border-radius:50%}.abrir span{display:none}}'
      + '.info{display:grid;grid-template-rows:auto minmax(0,1fr);gap:12px;min-width:0}'
      + 'header{display:grid;grid-template-columns:minmax(0,1fr) auto 38px;gap:10px;align-items:center}'
      + 'h2{margin:0;font-size:19px;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ttl p{margin:1px 0 0;font-size:13px;color:#6b7686}'
      + '.tag{padding:5px 10px;border-radius:20px;background:rgba(40,110,200,.12);color:#3e6ea8;font-size:12px;font-weight:700;white-space:nowrap}'
      + ':host(:is([en-vivo],[aviso])) .tag{background:#2a8ff0;color:#fff}.tag:empty{visibility:hidden}'
      + ':host([titulo]) .map,:host(:not([titulo])) slot{display:none}:host([titulo]) h2{white-space:normal}'
      + '.x{width:38px;height:38px;border-radius:12px;border:0;background:rgba(40,110,200,.08);display:grid;place-items:center;color:#4a5466}.x:hover{background:rgba(40,110,200,.15)}'
      + '.map{position:relative;min-height:0}'
      // línea fina con brillo suave, como un trazado de GPS
      + '.todo,.done{fill:none;stroke-width:2.5;stroke-linecap:round;stroke-linejoin:round}.todo{stroke:rgba(42,143,240,.35)}.done{stroke:#2a8ff0;filter:drop-shadow(0 0 3px rgba(42,143,240,.7)) drop-shadow(0 0 10px rgba(42,143,240,.4))}'
      + '.start{fill:none;stroke:#2a8ff0;stroke-width:2}.goal{fill:rgba(42,143,240,.45)}'
      + '.dog .dot{fill:#2a8ff0;stroke:#fff;stroke-width:2;filter:drop-shadow(0 0 4px rgba(42,143,240,.9)) drop-shadow(0 0 10px rgba(42,143,240,.5))}.dog .halo{fill:rgba(42,143,240,.16);filter:blur(2px)}.dog .pulse{fill:#2a8ff0;opacity:0;transform-box:fill-box;transform-origin:center}'
      + '.hud{display:flex;flex-wrap:wrap;column-gap:clamp(14px,4cqw,28px);row-gap:6px;color:#2a8ff0}.hud .lab{white-space:nowrap}'
      + '.hud div{display:flex;flex-direction:column}.hud .lab{font-size:12px;font-weight:600;color:#6b8fb8}'
      + '.hud b{font-size:clamp(19px,3.4cqw,28px);line-height:1.05;font-weight:800;letter-spacing:-.5px;font-variant-numeric:tabular-nums;white-space:nowrap}'
      // abajo: la barra y, debajo de ella, todos los datos del paseo
      + '.left{position:absolute;left:2px;right:2px;bottom:0;display:flex;flex-direction:column;gap:10px}'
      + '.bar{align-self:stretch;height:12px;border-radius:7px;background:rgba(42,143,240,.16);overflow:hidden}.bar i{display:block;height:100%;width:0;border-radius:7px;background:#2a8ff0}'
      + '.map svg{position:absolute;top:0;left:0;width:100%;height:calc(100% - 84px);overflow:visible}'
      + ':host([en-vivo]) .dog .pulse{animation:pulse 1.8s ease-out infinite}@keyframes pulse{from{transform:scale(1);opacity:.4}to{transform:scale(2.6);opacity:0}}'
      + '@container isla (max-width: 560px){.panel{grid-template-columns:minmax(0,1fr);aspect-ratio:auto}.side{flex-direction:row;align-items:center;justify-content:space-between;gap:8px}.eyes{flex:none;width:130px;min-height:0;height:92px}.eye{--ew:50px;--eh:72px;top:10px}.eye.l{left:8px}.eye.r{left:72px}.map{height:250px}.hud b{font-size:clamp(18px,6.4cqw,24px)}.hud .lab{font-size:11px}.map svg{top:0;height:calc(100% - 76px)}header{grid-template-columns:minmax(0,1fr) 38px}.tag{grid-row:2;grid-column:1 / -1;justify-self:start}}'
      + '@media (prefers-reduced-motion: reduce){.panel,:host([en-vivo]) .dog .pulse{animation:none}}'
  };
  // movimiento: siguen el puntero solo dentro de la isla, terminan el giro si sale, parpadeo
  function startIsla(root, W) {
    var host = root.host, z = root.querySelector('.z'), area = root.querySelector('.surface');
    // escala: el diseño es en px fijos (igual a la referencia) y se ajusta al ancho del componente
    var fit = function () { var w = host.offsetWidth || W; z.style.zoom = (w / W).toFixed(4); };
    var ro = window.ResizeObserver ? new ResizeObserver(fit) : null; if (ro) ro.observe(host); fit();
    var p = null, last = -1e9, look = { x: 0, y: 0 }, gaze = { x: 0, y: 0 }, nextGaze = 0, nextBlink = 2.5, blinkUntil = 0;
    var onMove = function (e) { p = e; last = performance.now() / 1000; };
    window.addEventListener('pointermove', onMove, { passive: true });
    var raf = 0, alive = true;
    function frame(ms) {
      var t = ms / 1000, tx, ty, dt = Math.min(0.05, Math.max(0, t - (frame.lt || t))); frame.lt = t;
      var r = area.getBoundingClientRect();
      var inside = p && t - last < 3 && p.clientX >= r.left && p.clientX <= r.right && p.clientY >= r.top && p.clientY <= r.bottom;
      if (inside) {
        tx = Math.max(-1, Math.min(1, (p.clientX - (r.left + r.width / 2)) / (r.width * .6)));
        ty = Math.max(-1, Math.min(1, (p.clientY - (r.top + r.height / 2)) / (r.width * .6)));
        gaze = { x: tx, y: ty }; nextGaze = t + 3 + Math.random() * 3;
      } else {
        if (t > nextGaze) { nextGaze = t + 3 + Math.random() * 4; gaze = Math.random() < .5 ? { x: 0, y: 0 } : { x: (Math.random() - .5) * 1.2, y: (Math.random() - .5) * .8 }; }
        tx = gaze.x; ty = gaze.y;
      }
      var k = 1 - Math.exp(-dt * 2.4), maxStep = 1.3 * dt;
      look.x += Math.max(-maxStep, Math.min(maxStep, (tx - look.x) * k)); look.y += Math.max(-maxStep, Math.min(maxStep, (ty - look.y) * k));
      if (t > nextBlink) { blinkUntil = t + .16; nextBlink = t + 2.6 + Math.random() * 3.6; }
      z.style.setProperty('--lx', (look.x * 8).toFixed(2) + 'px');
      z.style.setProperty('--ly', (look.y * 5).toFixed(2) + 'px');
      z.style.setProperty('--blink', t < blinkUntil ? .12 : 1);
      if (alive) raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    return function stop() { alive = false; cancelAnimationFrame(raf); window.removeEventListener('pointermove', onMove); if (ro) ro.disconnect(); };
  }
  function startIslaCerrada(root) {
    // mismo movimiento del modo ventana; solo cambia la zona donde sigue el puntero (la píldora)
    var host = root.host, z = root.querySelector('.z');
    var fit = function () { var w = host.offsetWidth || 270; z.style.zoom = (w / 270).toFixed(4); };
    var ro = window.ResizeObserver ? new ResizeObserver(fit) : null; if (ro) ro.observe(host); fit();
    // isla: sigue el mouse en toda la pantalla, de forma sutil y suave, con la cabeza centrada
    var stop = startVentana(root, { zone: 'all', bias: 0, amp: 0.6, k: 1.8, max: 0.9 });
    return function () { stop(); if (ro) ro.disconnect(); };
  }
  // ---- ruta del paseo (la envía la app de DevDogs) ----
  // Ruta de muestra en Medellín, solo para ver el panel sin datos.
  var RUTA_DEMO = [[6.2101,-75.5712],[6.2093,-75.5706],[6.2081,-75.5703],[6.2072,-75.5697],[6.2061,-75.5689],[6.2049,-75.5676],[6.2037,-75.5664],[6.2026,-75.5655],[6.2018,-75.5649],[6.2014,-75.5638],[6.2021,-75.5629],[6.2033,-75.5631],[6.2046,-75.5640],[6.2058,-75.5651],[6.2069,-75.5662],[6.2080,-75.5674],[6.2090,-75.5689],[6.2098,-75.5701]];
  function leerRuta(host) {
    var r = host._ruta || host.getAttribute('ruta');
    if (typeof r === 'string') { try { r = JSON.parse(r); } catch (e) { r = null; } }
    if (!Array.isArray(r) || r.length < 2) return RUTA_DEMO;
    return r.map(function (p) { return Array.isArray(p) ? [+p[0], +p[1]] : [+(p.lat), +(p.lng != null ? p.lng : p.lon)]; }).filter(function (p) { return isFinite(p[0]) && isFinite(p[1]); });
  }
  function km(a, b) {
    var R = 6371, t = Math.PI / 180, dLa = (b[0] - a[0]) * t, dLo = (b[1] - a[1]) * t;
    var h = Math.sin(dLa / 2) * Math.sin(dLa / 2) + Math.cos(a[0] * t) * Math.cos(b[0] * t) * Math.sin(dLo / 2) * Math.sin(dLo / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function horaMs(v) { if (v == null || v === '') return NaN; var n = +v; return isFinite(n) ? n : Date.parse(v); }
  function fmtKm(x) { return x.toFixed(2).replace('.', ','); }
  function startIslaAbierta(root) {
    var host = root.host, ava = root.querySelector('.eyes'), svg = root.querySelector('.map svg');
    var todo = root.querySelector('.todo'), done = root.querySelector('.done'), dog = root.querySelector('.dog');
    var startC = root.querySelector('.start'), goal = root.querySelector('.goal'), barI = root.querySelector('.bar i'), bar = root.querySelector('.bar');
    var reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var A = function (n, d) { var v = host.getAttribute(n); return v == null || v === '' ? d : v; };
    var set = function (k, v) { var el = root.querySelector('[data-f="' + k + '"]'); if (el) el.textContent = v; };
    var pts = [], cum = [], totalKm = 0, P = [], L = 1, shown = 0, alive = true, raf = 0, opened = performance.now();
    var demoStart = Date.now() - 14 * 60000;
    function geom() {
      var ruta = leerRuta(host);
      cum = [0]; totalKm = 0;
      for (var i = 1; i < ruta.length; i++) { totalKm += km(ruta[i - 1], ruta[i]); cum.push(totalKm); }
      var t = Math.PI / 180, lat0 = ruta[0][0] * t, xs = ruta.map(function (p) { return p[1] * Math.cos(lat0); }), ys = ruta.map(function (p) { return -p[0]; });
      var x0 = Math.min.apply(0, xs), x1 = Math.max.apply(0, xs), y0 = Math.min.apply(0, ys), y1 = Math.max.apply(0, ys);
      var w = Math.max(x1 - x0, 1e-6), h = Math.max(y1 - y0, 1e-6), S = 1000 / Math.max(w, h), pad = 70, padT = pad, padB = pad;
      P = ruta.map(function (p, i) { return [pad + (xs[i] - x0) * S, padT + (ys[i] - y0) * S]; });
      svg.setAttribute('viewBox', '0 0 ' + (w * S + pad * 2).toFixed(1) + ' ' + (h * S + padT + padB).toFixed(1));
      // curva suave que pasa por todos los puntos (Catmull-Rom)
      var d = 'M' + P[0][0].toFixed(1) + ' ' + P[0][1].toFixed(1);
      for (var k = 0; k < P.length - 1; k++) {
        var p0 = P[k - 1] || P[k], p1 = P[k], p2 = P[k + 1], p3 = P[k + 2] || p2;
        d += ' C' + (p1[0] + (p2[0] - p0[0]) / 6).toFixed(1) + ' ' + (p1[1] + (p2[1] - p0[1]) / 6).toFixed(1) + ' ' + (p2[0] - (p3[0] - p1[0]) / 6).toFixed(1) + ' ' + (p2[1] - (p3[1] - p1[1]) / 6).toFixed(1) + ' ' + p2[0].toFixed(1) + ' ' + p2[1].toFixed(1);
      }
      todo.setAttribute('d', d); done.setAttribute('d', d);
      var sw = (Math.max(w * S, h * S) + pad * 2) / 55;  // grosor proporcional al tamaño del mapa
      [todo, done].forEach(function (el) { el.style.strokeWidth = (sw * .5).toFixed(2); });
      startC.setAttribute('r', (sw * .85).toFixed(1)); startC.style.strokeWidth = (sw * .38).toFixed(2);
      startC.setAttribute('cx', P[0][0]); startC.setAttribute('cy', P[0][1]);
      var g = P[P.length - 1]; goal.setAttribute('transform', 'translate(' + g[0].toFixed(1) + ' ' + g[1].toFixed(1) + ') scale(' + (sw / 11).toFixed(3) + ')');
      dog.dataset.s = (sw / 6.5).toFixed(3);
      L = done.getTotalLength() || 1; pts = ruta;
    }
    // avance real: punto de la ruta más cercano a la posición enviada
    function avanceDe(pos) {
      var best = 1e18, at = 0, t = Math.PI / 180, c = Math.cos(pts[0][0] * t);
      for (var i = 1; i < pts.length; i++) {
        var ax = pts[i - 1][1] * c, ay = pts[i - 1][0], bx = pts[i][1] * c, by = pts[i][0], px = pos[1] * c, py = pos[0];
        var vx = bx - ax, vy = by - ay, u = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy || 1)));
        var dx = ax + vx * u - px, dy = ay + vy * u - py, dd = dx * dx + dy * dy;
        if (dd < best) { best = dd; at = cum[i - 1] + (cum[i] - cum[i - 1]) * u; }
      }
      return totalKm ? at / totalKm : 0;
    }
    function objetivo() {
      if (host.hasAttribute('en-vivo')) {
        var pos = host._posicion || A('posicion', '').split(',').map(Number);
        if (pos && pos.length === 2 && isFinite(pos[0]) && isFinite(pos[1])) return avanceDe(pos);
      }
      var ini = horaMs(A('inicio', '')), dur = parseFloat(A('duracion', '40'));
      if (!isFinite(ini)) ini = demoStart;
      return Math.max(0, Math.min(1, (Date.now() - ini) / (Math.max(1, dur) * 60000)));
    }
    function hms(ms) { var t = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, x = t % 60; return h + ':' + (m < 10 ? '0' : '') + m + ':' + (x < 10 ? '0' : '') + x; }
    function textos(p) {
      var vivo = host.hasAttribute('en-vivo'), falta = A('llega-en', '');
      set('titulo', 'Paseo de ' + A('mascota', 'Max')); set('sub', 'Con ' + A('paseador', 'Laura'));
      set('modo', vivo ? (falta ? 'En vivo · llega en ' + falta + ' min' : 'En vivo') : 'Estimado');
      set('rest', fmtKm(totalKm * (1 - p))); set('km', fmtKm(totalKm * p));
      var ini = horaMs(A('inicio', '')); set('tiempo', hms(Date.now() - (isFinite(ini) ? ini : demoStart)));
      bar.setAttribute('aria-valuenow', Math.round(p * 100));
    }
    function draw(p) {
      done.style.strokeDasharray = (L * p).toFixed(1) + ' ' + (L + 1).toFixed(1);
      var q = done.getPointAtLength(L * p); dog.setAttribute('transform', 'translate(' + q.x.toFixed(1) + ' ' + q.y.toFixed(1) + ') scale(' + dog.dataset.s + ')');
      barI.style.width = (p * 100).toFixed(2) + '%';
    }
    // lo que dice la app: sin ruta que dibujar
    function dice() {
      var L = { en: ['Open app', 'Open the DevDogs app', 'Close the island'], pt: ['Abrir app', 'Abrir o app do DevDogs', 'Fechar a ilha'], fr: ['Ouvrir l’app', 'Ouvrir l’application DevDogs', 'Fermer l’île'], de: ['App öffnen', 'DevDogs-App öffnen', 'Insel schließen'], ja: ['アプリを開く', 'DevDogsアプリを開く', 'アイランドを閉じる'], ko: ['앱 열기', 'DevDogs 앱 열기', '아일랜드 닫기'] }[host.lang] || ['Abrir app', 'Abrir la app de DevDogs', 'Cerrar la isla'];
      var abrir = root.querySelector('.abrir'), x = root.querySelector('.x');
      set('titulo', A('titulo', '')); set('sub', A('detalle', '')); set('modo', A('aviso', ''));
      set('abrir', L[0]); abrir.title = L[1];
      abrir.setAttribute('aria-label', abrir.title); x.setAttribute('aria-label', L[2]);
    }
    var dicho = host.hasAttribute('titulo');
    host._upd = dicho ? dice : geom;
    host._upd();
    // cada cuadro: el avance estimado crece con el tiempo, como una barra de carga; al abrir, se dibuja desde cero
    function frame(now) {
      var to = objetivo(), intro = reduced ? 1 : Math.min(1, (now - opened) / 1100), e = 1 - Math.pow(1 - intro, 3);
      shown = intro < 1 ? to * e : shown + (to - shown) * 0.08;
      draw(shown); textos(shown);
      if (alive) raf = requestAnimationFrame(frame);
    }
    if (!dicho) raf = requestAnimationFrame(frame);
    var onClick = function (e) {
      // la isla es solo para información general; para todo lo demás, la app completa
      if (e.target.closest('[data-abrir]')) host.dispatchEvent(new CustomEvent('byte-abrir-app', { bubbles: true, composed: true }));
    };
    root.addEventListener('click', onClick);
    // ojos de Byte: siguen el puntero de forma sutil y parpadean
    var pp = null, look = { x: 0, y: 0 }, nextBlink = 2.5, blinkUntil = 0, lt = 0;
    var onMove = function (e) { pp = e; };
    window.addEventListener('pointermove', onMove, { passive: true });
    function eyes(ms) {
      var t = ms / 1000, dt = Math.min(.05, Math.max(0, t - (lt || t))); lt = t;
      var tx = 0, ty = 0;
      if (pp) { var r = ava.getBoundingClientRect(); tx = Math.max(-1, Math.min(1, (pp.clientX - r.left - r.width / 2) / 420)); ty = Math.max(-1, Math.min(1, (pp.clientY - r.top - r.height / 2) / 420)); }
      var k = 1 - Math.exp(-dt * 2.4); look.x += (tx - look.x) * k; look.y += (ty - look.y) * k;
      if (t > nextBlink) { blinkUntil = t + .16; nextBlink = t + 2.6 + Math.random() * 3.6; }
      ava.style.setProperty('--lx', (look.x * 9).toFixed(2) + 'px'); ava.style.setProperty('--ly', (look.y * 6).toFixed(2) + 'px');
      ava.style.setProperty('--blink', t < blinkUntil ? .12 : 1);
      if (alive) requestAnimationFrame(eyes);
    }
    requestAnimationFrame(eyes);
    return function stop() { alive = false; cancelAnimationFrame(raf); window.removeEventListener('pointermove', onMove); root.removeEventListener('click', onClick); host._upd = null; };
  }
  var STARTS = { completo: startCompleto, ventana: startVentana, isla: startIslaCerrada, 'isla-abierta': startIslaAbierta };
  class ByteBuddy extends HTMLElement {
    static get observedAttributes() { return ['mode', 'sin-fondo', 'mascota', 'paseador', 'ruta', 'inicio', 'duracion', 'en-vivo', 'posicion', 'llega-en', 'titulo', 'detalle', 'aviso']; }
    connectedCallback() {
      if (!this._wired) {
        this._wired = true;
        // islas: tocar la isla cerrada la abre; la abierta se cierra con su botón (o Escape).
        // toggle="off" lo desactiva para que la app lo controle.
        var self = this;
        var toggle = function (abrir) {
          var ev = new CustomEvent('byte-isla', { detail: { abierta: abrir }, bubbles: true, composed: true, cancelable: true });
          if (!self.dispatchEvent(ev)) return;
          self.setAttribute('mode', abrir ? 'isla-abierta' : 'isla');
          if (!abrir) self.focus && self.focus();
        };
        this.addEventListener('click', function (e) {
          var m = self.getAttribute('mode'); if (self.getAttribute('toggle') === 'off') return;
          if (m === 'isla') toggle(true);
          else if (m === 'isla-abierta') {
            var path = e.composedPath ? e.composedPath() : [];
            for (var i = 0; i < path.length && path[i] !== self; i++) if (path[i].hasAttribute && path[i].hasAttribute('data-close')) { toggle(false); return; }
          }
        });
        this.addEventListener('keydown', function (e) {
          var m = self.getAttribute('mode'); if (self.getAttribute('toggle') === 'off') return;
          if (m === 'isla' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(true); }
          else if (m === 'isla-abierta' && e.key === 'Escape') { e.preventDefault(); toggle(false); }
        });
      }
      clearTimeout(this._bye);
      this._mount();
    }
    // modo completo: sin-fondo quita la ventana blanca y el recorte, y Byte queda sobre el fondo de la página
    _fondo() {
      var sr = this.shadowRoot; if (!sr) return;
      var sin = this.hasAttribute('sin-fondo'), g = sr.getElementById('recorte');
      sr.querySelectorAll('.fondo').forEach(function (e) { e.style.display = sin ? 'none' : ''; });
      if (g) { if (sin) g.removeAttribute('mask'); else g.setAttribute('mask', 'url(#inside)'); }
    }
    // si solo lo mueven de lugar en la página (sale y vuelve a entrar enseguida), sigue igual, sin reiniciar
    disconnectedCallback() {
      var self = this; clearTimeout(this._bye);
      this._bye = setTimeout(function () { if (!self.isConnected && self._stop) { self._stop(); self._stop = null; } }, 0);
    }
    // la app puede pasar la ruta y la posición como arreglos: el.ruta = [[lat, lng], ...]; el.posicion = [lat, lng]
    get ruta() { return this._ruta || null; }
    set ruta(v) { this._ruta = v; if (this._upd) this._upd(); }
    get posicion() { return this._posicion || null; }
    set posicion(v) { this._posicion = v; }
    attributeChangedCallback(name) {
      if (!this.isConnected) return;
      if (name === 'mode') this._mount(); else if (name === 'sin-fondo') this._fondo(); else if (this._upd) this._upd();
    }
    _mount() {
      var mode = this.getAttribute('mode'); if (!STARTS[mode]) mode = 'completo';
      if (mode === this._mode && this._stop) return;
      if (this._stop) this._stop();
      this._mode = mode;
      var sr = this.shadowRoot || this.attachShadow({ mode: 'open' });
      sr.innerHTML = '<style>' + (ISLA_CSS[mode] || ':host{display:inline-block;width:240px;line-height:0}svg{width:100%;height:auto;display:block}') + '</style>' + TEMPLATES[mode];
      var bg = sr.querySelector('svg > rect[width="735"]'); if (bg) bg.setAttribute('fill', 'transparent');
      var lab = sr.querySelector('.panel') || sr.querySelector('svg') || sr.querySelector('.z'); lab.setAttribute('role', mode === 'isla-abierta' ? 'region' : 'img'); lab.setAttribute('aria-label', this.getAttribute('label') || 'Byte, el asistente de DevDogs');
      // accesible: las islas se pueden abrir y cerrar con teclado
      // la isla cerrada es un botón; la abierta es una región con sus propios botones
      if (mode === 'isla' && this.getAttribute('toggle') !== 'off') { if (!this.hasAttribute('tabindex')) this.setAttribute('tabindex', '0'); this.setAttribute('role', 'button'); this.setAttribute('aria-expanded', 'false'); }
      else if (this.getAttribute('role') === 'button') { this.removeAttribute('role'); this.removeAttribute('aria-expanded'); if (mode !== 'isla-abierta' && this.getAttribute('tabindex') === '0') this.removeAttribute('tabindex'); }
      this._fondo();
      this._stop = STARTS[mode](sr);
    }
  }
  function startCompleto(root) {
  var svg = root.querySelector('svg');
  var glow = root.getElementById('glow');
  var L = root.getElementById('eyeLg'), R = root.getElementById('eyeRg');
  var head = root.getElementById('head'), earL = root.getElementById('earL'), earR = root.getElementById('earR'), fp = root.getElementById('facePink');
  var gD = root.getElementById('dome'), gL = root.getElementById('domeLow');
  var Lb = root.getElementById('eyeLb'), Rb = root.getElementById('eyeRb');
  var reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var quieto = root.host.hasAttribute('quieto'), espera = 0, duerme = false;
  var p = null, last = -1e9, look = { x: 0, y: 0 }, gaze = { x: 0, y: 0 }, nextGaze = quieto ? Infinity : 0, nextBlink = 2.5, blinkAt = -9;
  var raf = 0, alive = true, cuadro = function () { raf = requestAnimationFrame(frame); };
  var onMove = function (e) {
    p = e; last = performance.now() / 1000;
    if (duerme) { duerme = false; clearTimeout(espera); cuadro(); }
  };
  if (!(quieto && reduced)) window.addEventListener('pointermove', onMove, { passive: true });
  function frame(ms) {
    var t = ms / 1000, tx, ty, dt = Math.min(0.05, Math.max(0, t - (frame.lt || t))); frame.lt = t;
    if (p && t - last < 3) {
      var r = svg.getBoundingClientRect(), cx = r.left + r.width * 0.51, cy = r.top + r.height * 0.54;
      // distancia en píxeles fija: el giro no depende del tamaño del componente
      var D = 520;
      tx = Math.max(-1, Math.min(1, (p.clientX - cx) / D));
      ty = Math.max(-1, Math.min(1, (p.clientY - cy) / D));
    } else {
      if (t > nextGaze) { nextGaze = t + 3 + Math.random() * 4; gaze = Math.random() < .5 ? { x: 0, y: 0 } : { x: (Math.random() - .5) * 1.4, y: (Math.random() - .7) * .8 }; }
      tx = gaze.x; ty = gaze.y;
    }
    // suavizado por tiempo con velocidad máxima: la cabeza gira suave aunque el mouse vaya rápido
    var k = 1 - Math.exp(-dt * 3.2), maxStep = 1.8 * dt;
    var sx = (tx - look.x) * k, sy = (ty - look.y) * k;
    look.x += Math.max(-maxStep, Math.min(maxStep, sx)); look.y += Math.max(-maxStep, Math.min(maxStep, sy));
    var lx = look.x, ly = look.y, ax = Math.abs(lx);
    // giro 3D: la cara (ojos) se desplaza más que el cuerpo y se achata hacia el lado al que mira
    var dx = lx * 34, dy = ly * 22, fs = (1 - ax * 0.12).toFixed(3);
    L.setAttribute('transform', 'translate(' + dx.toFixed(2) + ' ' + dy.toFixed(2) + ') translate(299 410) scale(' + fs + ' 1) translate(-299 -410)');
    R.setAttribute('transform', 'translate(' + (dx * 1.05).toFixed(2) + ' ' + dy.toFixed(2) + ') translate(455 410) scale(' + fs + ' 1) translate(-455 -410)');
    // la cabeza se inclina y se desplaza un poco
    head.setAttribute('transform', 'translate(' + (lx * 6).toFixed(2) + ' ' + (ly * 4).toFixed(2) + ') rotate(' + (lx * 3.5).toFixed(2) + ' 373 430)');
    // el centro luminoso (el frente de la esfera) sigue la mirada
    var gx = (373 + lx * 26).toFixed(1), gy = (410 + ly * 20).toFixed(1);
    gD.setAttribute('cx', gx); gD.setAttribute('cy', gy); gL.setAttribute('cx', gx); gL.setAttribute('cy', gy);
    // el rosa de los costados queda en el lado contrario (la luz no gira)
    fp.setAttribute('transform', 'translate(' + (-lx * 9).toFixed(2) + ' 0)');
    // orejas: van al frente, se mueven más; la cercana crece y la lejana se achica
    earL.setAttribute('transform', 'translate(' + (lx * 20).toFixed(2) + ' ' + (-ly * 6).toFixed(2) + ') translate(300 244) scale(' + (1 + lx * 0.12).toFixed(3) + ' 1) translate(-300 -244)');
    earR.setAttribute('transform', 'translate(' + (lx * 20).toFixed(2) + ' ' + (-ly * 6).toFixed(2) + ') translate(446 244) scale(' + (1 - lx * 0.12).toFixed(3) + ' 1) translate(-446 -244)');
    if (t > nextBlink) { blinkAt = t; nextBlink = t + 2.6 + Math.random() * 3.6; }
    var bp = (t - blinkAt) / .18, s = bp >= 0 && bp < 1 ? Math.max(.08, Math.abs(1 - bp * 2)) : 1;
    Lb.setAttribute('transform', 'rotate(-12 299 410) translate(316 497) scale(1 ' + s.toFixed(3) + ') translate(-316 -497)');
    Rb.setAttribute('transform', 'rotate(12 455 410) translate(471 498) scale(1 ' + s.toFixed(3) + ') translate(-471 -498)');
    var br = reduced || quieto ? 1 : 1 + Math.sin(t * 1.3) * 0.025;
    glow.setAttribute('transform', 'translate(373 410) scale(' + br.toFixed(4) + ') translate(-373 -410)');
    if (!alive) return;
    // quieto: al llegar adonde mira no dibuja nada hasta el próximo parpadeo o movimiento
    duerme = quieto && !(bp >= 0 && bp < 1) && Math.abs(tx - look.x) + Math.abs(ty - look.y) < .02;
    if (!duerme) cuadro();
    else if (!reduced) espera = setTimeout(cuadro, Math.max(0, nextBlink - t) * 1000);
  }
  cuadro();
  return function stop() { alive = false; cancelAnimationFrame(raf); clearTimeout(espera); window.removeEventListener('pointermove', onMove); };
  }
  function startVentana(root, opts) {
  // opciones (la isla cerrada usa las suyas): zona donde sigue el puntero ('all' = toda la pantalla),
  // inclinación fija, amplitud y suavidad del giro
  opts = opts || {};
  var zone = opts.zone || [116, 630, 222, 550], bias = opts.bias == null ? 0.4 : opts.bias, amp = opts.amp || 1, kk = opts.k || 2.4, mx = opts.max || 1.3;
  var svg = root.querySelector('svg');
  var glow = root.getElementById('glow');
  var L = root.getElementById('eyeLg'), R = root.getElementById('eyeRg');
  var Lb = root.getElementById('eyeLb'), Rb = root.getElementById('eyeRb');
  var earLw = root.getElementById('earL'), earRw = root.getElementById('earR'), spw = root.getElementById('sidePinkWin');
  var gDw = root.getElementById('dome'), gLw = root.getElementById('domeLow');
  var earLb = earLw.getAttribute('transform'), earRb = earRw.getAttribute('transform');
  var reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var quieto = root.host.hasAttribute('quieto'), espera = 0, duerme = false, visto = null;
  // al pasar de un modo a otro sigue mirando adonde miraba
  var look = root.host._mirada || (root.host._mirada = { x: 0, y: 0 });
  var p = null, last = -1e9, gaze = { x: look.x, y: look.y }, nextGaze = quieto ? Infinity : 0, nextBlink = 2.5, blinkAt = -9;
  var cuadro = function () { raf = requestAnimationFrame(frame); };
  var onMove = function (e) {
    p = e; last = performance.now() / 1000;
    if (duerme) { duerme = false; clearTimeout(espera); cuadro(); }
  };
  if (!(quieto && reduced)) window.addEventListener('pointermove', onMove, { passive: true });
  var raf = 0, alive = true;
  function frame(ms) {
    var t = ms / 1000, tx, ty, dt = Math.min(0.05, Math.max(0, t - (frame.lt || t))); frame.lt = t;
    // ventana: solo sigue el mouse cuando pasa por dentro de la ventana
    var inWin = false;
    if (p && t - last < 3) {
      var m = svg.getScreenCTM();
      if (zone === 'all') inWin = true;
      else if (m) { var q = new DOMPoint(p.clientX, p.clientY).matrixTransform(m.inverse()); inWin = q.x >= zone[0] && q.x <= zone[1] && q.y >= zone[2] && q.y <= zone[3]; }
    }
    if (inWin) {
      var r = svg.getBoundingClientRect(), cx = r.left + r.width * 0.51, cy = r.top + r.height * 0.63;
      var D = 520;
      tx = Math.max(-1, Math.min(1, (p.clientX - cx) / D));
      ty = Math.max(-1, Math.min(1, (p.clientY - cy) / D));
      // si el mouse sale, termina el giro hacia el último punto y se queda ahí un rato antes de volver a mirar solo
      gaze = { x: tx, y: ty }; nextGaze = t + 3 + Math.random() * 3;
    } else {
      if (t > nextGaze) { nextGaze = t + 3 + Math.random() * 4; gaze = Math.random() < .5 ? { x: 0, y: 0 } : { x: (Math.random() - .5) * 1.4, y: (Math.random() - .7) * .8 }; }
      tx = gaze.x; ty = gaze.y;
    }
    // ventana: más suave que el modo completo
    var k = 1 - Math.exp(-dt * kk), maxStep = mx * dt;
    var sx = (tx - look.x) * k, sy = (ty - look.y) * k;
    look.x += Math.max(-maxStep, Math.min(maxStep, sx)); look.y += Math.max(-maxStep, Math.min(maxStep, sy));
    // mismo giro 3D que el modo completo, con menos amplitud
    // postura fija: queda un poco girado hacia la derecha
    var lx = Math.max(-1, Math.min(1, look.x + bias)) * amp, ly = look.y * amp, fs = (1 - Math.abs(lx) * 0.06).toFixed(3);
    var dx = lx * 22, dy = ly * 14;
    if (t > nextBlink) { blinkAt = t; nextBlink = t + 2.6 + Math.random() * 3.6; }
    var bp = (t - blinkAt) / .18, s = bp >= 0 && bp < 1 ? Math.max(.08, Math.abs(1 - bp * 2)) : 1;
    // quieto: cada dibujo cuesta. Mientras gira, 30 veces por segundo y solo si se nota (un cuarto de píxel en la isla); en el
    // parpadeo, 60; después, nada hasta el próximo parpadeo o movimiento
    if (quieto) {
      if (!alive) return;
      var parpadea = bp >= 0 && bp < 1;
      duerme = !parpadea && Math.abs(tx - look.x) + Math.abs(ty - look.y) < .02;
      if (!reduced) espera = setTimeout(cuadro, parpadea ? 10 : duerme ? (nextBlink - t) * 1000 : 33);
      if (visto && visto.s === s && Math.abs(visto.x - dx) + Math.abs(visto.y - dy) < 1) return;
      visto = { x: dx, y: dy, s: s };
    }
    L.setAttribute('transform', 'translate(' + dx.toFixed(2) + ' ' + dy.toFixed(2) + ') translate(328 500) scale(' + fs + ' 1) translate(-328 -500)');
    R.setAttribute('transform', 'translate(' + (dx * 1.05).toFixed(2) + ' ' + dy.toFixed(2) + ') translate(471 498) scale(' + fs + ' 1) translate(-471 -498)');
    var gx = (375 + lx * 14).toFixed(1), gy = (556 + ly * 10).toFixed(1);
    gDw.setAttribute('cx', gx); gDw.setAttribute('cy', gy); gLw.setAttribute('cx', gx); gLw.setAttribute('cy', gy);
    spw.setAttribute('transform', 'translate(' + (-lx * 5).toFixed(2) + ' 0)');
    earLw.setAttribute('transform', 'translate(' + (lx * 11).toFixed(2) + ' ' + (-ly * 3).toFixed(2) + ') ' + earLb + ' translate(300 244) scale(' + (1 + lx * 0.06).toFixed(3) + ' 1) translate(-300 -244)');
    earRw.setAttribute('transform', 'translate(' + (lx * 11).toFixed(2) + ' ' + (-ly * 3).toFixed(2) + ') ' + earRb + ' translate(446 244) scale(' + (1 - lx * 0.06).toFixed(3) + ' 1) translate(-446 -244)');
    Lb.setAttribute('transform', 'rotate(-12 328 500) translate(328 500) scale(1 ' + s.toFixed(3) + ') translate(-328 -500)');
    Rb.setAttribute('transform', 'rotate(12 471 498) translate(471 498) scale(1 ' + s.toFixed(3) + ') translate(-471 -498)');
    var br = reduced || quieto ? 1 : 1 + Math.sin(t * 1.3) * 0.025;
    glow.setAttribute('transform', 'translate(' + (lx * 3).toFixed(2) + ' ' + (ly * 2).toFixed(2) + ') rotate(' + (lx * 1.8).toFixed(2) + ' 375 556) translate(375 556) scale(' + br.toFixed(4) + ') translate(-375 -556)');
    if (alive && !quieto) cuadro();
  }
  frame(performance.now()); // ya, sin esperar un cuadro: si no, se vería mirando al frente un instante
  return function stop() { alive = false; cancelAnimationFrame(raf); clearTimeout(espera); window.removeEventListener('pointermove', onMove); };
  }
  customElements.define('byte-buddy', ByteBuddy);
  window.ByteBuddy = ByteBuddy;
})();
