# TASK-047, annex — every action of the portals, by role

The list of Z-1 ([TASK-047](TASK-047.md)): what could be done on 2026-12-29 (commit `72af94f`) and where it was. "**NO**" = the first version of the spec did not say where it goes; section 5 of the spec says it now.
An action keeps its name (the label) and calls the same function with the same data.

"→" = paso siguiente. O dueño, G oficina, C paseador de empresa, I independiente.

**Todos**: `lecturas.reintentar` "Reintentar"; `salir` "Cerrar sesión"; enlaces "Mis datos" y "Manual".

**Cliente**

| Sección | Acción "etiqueta" | Sitio |
|---|---|---|
| Inicio | `notif.abrir` "Novedades" → `irAgenda`; IslaByte `fijarIsla`, `barra.ponerByte` | **NO** |
| | `go("reservar")`; `go("perros")` "Ver estados de cuenta" | **NO**; saldo sí |
| | `propuestaSi` "Aprobar"; `propuestaNo` "Rechazar" | **NO** |
| | `rpgPedir`, `cancelPedir` por paseo | Solo en Agenda |
| Mis perros | `perroNuevo` "Registrar perro" | No nombrado (el borrador lo tiene) |
| | `perroEditar` "Editar"; `cliente.facturaAbrir` "Estado de cuenta" → `facCSV`, `facXLS` | Sí |
| | Hoja: `miPerroGuardar`, FotoUpload, `fotoPedir` → `fotoQuitar`, `pedirUbicacion`, `guardar`, `verMapa`, `quitarPedir`, `perroBorrarPedir` → `perroBorrarSi` | En su hoja |
| Reservar | `resTabSet` "Salidas"/"Servicios" | No nombrado |
| | `resAbrir` "Reservar" → `resPickPerro`, `resConfirmar`; `svcAbrir` "Pedir" → `svcPickPerro`, `svcConfirmar` | Sí |
| Tienda | `prodAbrir` "Comprar" → `prodPickPerro`, `prodConfirmar` | Sí |
| Agenda | `rpgPedir` "Reprogramar" → `rpgConfirmar`, `rpgNo`; `cancelPedir` "Cancelar" → `cancelConfirmar`, `cancelNo` | Sí |
| | `repAbrir` "Reportar foto" → `repEnviar` ×3, `repCerrar` | **NO** |
| Perfil | `rsNueva`, `rsEditar`, `rsBorrarPedir` → `rsBorrarSi`, `rsPick`, `rsEnviar` | "Opciones", sin nombrar |
| | `escribirA` "Escribir por WhatsApp"; `polAbrir` "Ver las políticas"; "Salir del negocio" | "Opciones", sin nombrar |

**Paseador**

| Sección | Acción "etiqueta" | Rol | Sitio |
|---|---|---|---|
| Global | `i18n.toggle` "Cambiar idioma / Switch language" | C I | **NO** |
| Inicio | IslaByte; `go("grupos")` "Ver alertas de compatibilidad"; "Agregar perro / editar grupos", "+N"; aviso de puntos no leídos `:539` | C I | **NO** |
| | `notif.abrir` "Notificaciones" → `notifIr`, `notif.todas`, `notif.verMas`; `go("legales")` "Completar los datos legales" | I | **NO** |
| | `mapaAbrir` "Ver mapa de recogidas de hoy" → `mapaCentrarA`, `mapaPrepararA`, `llegar`; `abrirPaseo` "Abrir modo paseo" | C I | Sí |
| Modo paseo | `pIniciar`; `pFinalizar`; `noSalAbrir` → `pNoSalio` ×3, `noSalCerrar`; `incAbrir` → `incTipoSet`, `incEnviar`, `incCerrar`; FotoUpload; `fotoMarca`; `mapaAbrir` "Ver mapa" | C I | Genérico: enumerarlas |
| Agenda | `tomar` "Tomar"; `vacaNueva` "Agregar descanso" → `vacaAdd`, `pedir("vaca")` → `vacaDel` | I | **NO** |
| | ProponerServicio: `propuestas.abrir`, `pickPerro`, `pickServicio`, `enviar`, `cerrar`; arrastrar `reprogramarBloqueAction` | I | **NO** |
| | `setView` Día/Semana/Mes | C I | **NO** (teléfono) |
| | `prev`, `irHoy`, `sig`, `prevMes`, `sigMes`, `pickDay`, `toggleSvc` ×5 | C I | No nombrado |
| | `calendario.abrir` "Abrir …" → `abrirPerro` "Ver ficha de …" | C I | Sí |
| Grupos | `verPerroEn` "Ver ficha de …" en alertas | C I | **NO** |
| | `abrirPaseo` | C I | Sí |
| | `setOrg`; `moverPerroGrupo`; `moverGrupoHora` | I | Sí |
| Perros | `pquery`, `pqClear` "Limpiar / Clear" | C I | **NO** |
| | `perroVer`; `ficha.ver` | C I | Sí |
| | `perroNuevo`; `perroEditar` "Editar …"; `pedir("perro")` "Eliminar …" → `perroBorrar` | I | Enumerar |
| | `relNueva`, `relEditar`, `relPedir` → `relBorrar`, `relPick*`, `relGuardar`; hoja: foto, recogida, `principalSet`, `coAgregar`, `coPedir` → `coSi` | I | Enumerar |
| Servicios | `servicioNuevo`; `servicioEditar`; `pedir("servicio")` | I (C lee sin precio) | Sí |
| | `zonaAdd`; `pedir("zona")` "Quitar / Remove" | I | **NO** |
| Mis grupos | `grupoNuevo`, `grupoEditar`, `pedir("salida")`, `miembro.dias`, `pedir("miembro")`, `miembro.agregar` | I | Sí |
| Invitar | `invCrear` → "Copiar código", "Copiar link", "Listo"; `invPedir` "Revocar invitación"; `bajaPedir` "Dar de baja" | I | Sí |
| Reseñas | `aprobar`; `rechazoAbrir` → 4 causas, `rechazoCerrar` | I | Sí |
| Mi horario | `htoggleDia` ×7, `htoggleF2`, `hguardar` | C I | **NO** |
| Incidentes | "Reportar un incidente", `incPerroSet`, `incMas` "Ver más" | I | **NO** |
| Planes | `planes.abrir`, `activar`, `cancelarPedir` "Cancelar plan" | I | **NO** |
| Reportes | `mesSet`, `mesCSV`, `mesXLS`, `cobrar` "Cobrado" | I | **NO** |
| Datos legales, Políticas | "Guardar"; `polPublicar` | I | **NO** |
| Perfil | "Cambiar nombre" (I); `ayudaAbrir`; "Salir del negocio" (C); `salir` → `salirConfirma` "Descartar y salir" | C I | "Opciones" |

**Negocio**

| Sección | Acción "etiqueta" | Rol | Sitio |
|---|---|---|---|
| Inicio | `notif.abrir` "Notificaciones"; IslaByte; cifras → paseadores, clientes (O), perros | O G | **NO** |
| | `go("perfil")` "Completar los datos legales" | O | **NO** |
| Paseadores | `escribirA` "Escribir por WhatsApp a …" | O G | Enumerar |
| | `invAbrir("paseador")`, "Revocar invitación" | O | No nombrado |
| | `salAbrir` "Editar salario de …"; `pedir("ver")`/`("nover")` → `verSi`; `bajaPedir` → `bajaSi` | O | Enumerar |
| Clientes | `invAbrir("cliente")`, revocar, `escribirA`, `bajaPedir` | O | Enumerar |
| Salidas | `rutaAbrir` "Ver la ruta de hoy de …"; `asigAbrir` → `asigElegir`; `grupoEditar`; `pedir("salida")`; `miembro.dias` → `movAbrir` → `movGuardar`; `pedir("miembro")`; `miembro.agregar` | O G | Enumerar |
| | `grupoNuevo` "Agregar" | O | No nombrado |
| Agenda | `rutaAbrir` "Ver ruta"; `repAbrir` "Reprogramar" → `repGuardar` | O G | Sí |
| | `semPrev`, `semHoy`, `semSig` | O G | No nombrado |
| | ProponerServicio; `presAbrir` "Asignar" → `presElegir` | O G | **NO** |
| | `cierreAdd`; `pedir("cierre")` "Quitar días sin servicio" → `cierreDel` | O | **NO** |
| Perros | `ficha.ver`; `perroEditar` (G: solo foto y recogida) | O G | Enumerar |
| | `perroNuevo`; `pedir("perro")`; relaciones; codueños | O | Enumerar |
| Servicios | `servicioNuevo`, `servicioEditar`, `pedir("servicio")` | O | Sí |
| | `zonaAdd` "Agregar zona"; `pedir("zona")` "Quitar zona" | O | **NO** |
| Reportes | `mesSet`; "Cobrado"; `planes.abrir`; "Cancelar plan" | con finanzas | Sí |
| | "CSV"; "Excel"; "Por paseador (30d)"; gráficas | con finanzas | **NO** |
| Reseñas | `aprobar`; `rechazoAbrir` → 4 causas | O | **NO** |
| Incidentes | `incAbrir` "Reportar"; "Ver más" | O G | **NO** |
| Perfil | "Cambiar nombre"; `invAbrir("empresa")`, revocar; `finanzasToggle`; `bajaPedir`; identidad "Guardar"; `polPublicar` | O | "Opciones", sin nombrar |
| | SalirNegocio | G | "Opciones" |

## Browser tests that follow an action to its new place
None is taken away. A test that measured `.dd-cat-item`, `.acts` or `.dd-emp-kpi` measures the new piece and demands at least one.

| Portal | Archivo:líneas | Por qué |
|---|---|---|
| Cliente | `p3a:56-64` | Reprogramar y la fecha dentro de la fila |
| | `datos:237,246` · `recogida:67` · `mensualidades:84` | Editar / Estado de cuenta en la fila |
| | `datos:194` | Además busca `img[alt="perro"]` y `Cara` usa `alt=""` |
| | `photos:143-177,227` · `incidentes:83-86` | Cuentan todas las fotos de la Agenda; ahora solo las de un paseo |
| | `pulido:122,135-137,166-169` | Horas y estado en `.dd-cat-item` |
| | `celular:80-84,93-96` · `revision-qa:149-152` | Filas y orden por `.dd-cat-item`, `.dd-cli-paseo`, `.meta` |
| | `personas:77` · `revision-qa:131` | Comprar / Reservar en la fila |
| | `propuestas:60-63` | Falla si la tarjeta no vuelve a Inicio |
| Paseador | `agenda:54,114-117` · `pulido:93-95` | `.dd-gr-block` abre el paseo |
| | `photos:75` · `datos:96,125` · `incidentes:59` · `hardening:128,226,276-277` | "Abrir modo paseo" desde Inicio: conservar esa etiqueta en el camino. `:277` pulsa Cerrar |
| | `personas:119-124` | `.dd-cat-open` y diálogo "Ficha del perro" |
| | `permisos:193,216-220` | "Editar Kira", `.dd-perro-sheet` |
| | `celular:175-193` | Semana en el teléfono |
| | `mapa:52` · `cierres:69,77` · `revision-qa:116` · `invitations:52` | Solo si se pierden la etiqueta o el lugar |
| Negocio | `agenda:70,97` · `revision-qa:163-167` · `celular:123-126,138` | Agregar perro, Asignar, chips |
| | `permisos:66,72,87-98,107,123,137-138,151-156,171-180` | Ruta, Reprogramar, Cambiar días, ficha |
| | `datos:180,187,204,223` · `personas:65` · `recogida:95` | Editar / Eliminar perro; `:187` por el `alt` |
| | `datos:166-173` · `lecturas:77,86-90` | Cuentan `.dd-cat-item` |
| | `personas:98` · `visibility:133` | Dar de baja; Finanzas |
| | `pulido:102-113,144-173` · `celular:133` | Eliminar servicio; `.dd-agrp-item` |
| | `mensualidades:70,95-103` · `revision-qa:78-81` | Plan, mes en `.dd-gchip.on`, "Por paseador (30d)" |
| | `propuestas:46-53` · `cierres:49-58` · `revision-qa:176-184` · `resenas:89` | Sin sitio en la spec |
