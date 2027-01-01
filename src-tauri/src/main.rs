// The desktop program (docs/sdd/TASK-037.md, TASK-043.md, TASK-045.md and TASK-046.md): a window with the pages of dist/, an icon by the
// clock and, only if the person wants it, Byte's island at the top of the screen. The pages can ask nothing of the computer: there are no commands and no capabilities.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::mpsc::{Receiver, Sender};
use std::time::Duration;
use tauri::menu::{CheckMenuItem, Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::webview::{NewWindowResponse, PageLoadEvent};
use tauri::{App, AppHandle, LogicalSize, Manager, PhysicalPosition, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent, Wry};

const CERRADA: LogicalSize<f64> = LogicalSize::new(164.0, 64.0); // src-tauri/isla/isla.css: the island and the air for its glow
const ABIERTA: LogicalSize<f64> = LogicalSize::new(824.0, 366.0);

fn es_nuestra(url: &Url) -> bool {
    matches!((url.scheme(), url.host_str()), ("https", Some("tauri.localhost")) | ("tauri", Some("localhost"))) // Windows, Mac
}

// Didit checks the document in this window and comes back by itself (supabase/functions/didit-sesion).
fn es_didit(url: &Url) -> bool {
    url.scheme() == "https" && url.host_str().is_some_and(|h| h.ends_with(".didit.me"))
}

// WhatsApp, a map: in the person's browser. Any other kind of link could start a program.
fn abrir_fuera(url: &Url) {
    if url.scheme() == "https" {
        let _ = tauri_plugin_opener::open_url(url.as_str(), None::<&str>);
    }
}

fn mostrar(app: &AppHandle) {
    if let Some(principal) = app.get_webview_window("main") {
        let _ = principal.show().and_then(|()| principal.unminimize()).and_then(|()| principal.set_focus());
    }
}

// The three buttons of the bar that the page draws and whether Byte is on the screen (src/lib/barra.js), said in its title like the island
// does. Didit's page, in the same window, is not obeyed.
fn ordenar(principal: &WebviewWindow, titulo: &str) -> tauri::Result<()> {
    if !es_nuestra(&principal.url()?) {
        return Ok(());
    }
    match titulo {
        "DevDogs: minimizar" => principal.minimize(),
        "DevDogs: agrandar" if principal.is_maximized()? => principal.unmaximize(),
        "DevDogs: agrandar" => principal.maximize(),
        "DevDogs: cerrar" => principal.close(),
        _ => {
            if let Some(byte) = titulo.strip_prefix("DevDogs: byte ") {
                let _ = principal.state::<Sender<String>>().send(byte.into());
            }
            Ok(())
        }
    }
}

// The island's page may ask the program nothing, so it says in its title what it is, or gives one of its two orders
// (src-tauri/isla/isla.js). Any other title does nothing.
fn obedecer(isla: &WebviewWindow, titulo: &str) -> tauri::Result<()> {
    match titulo {
        "Byte" => medir(isla, CERRADA),
        "Byte abierta" => medir(isla, ABIERTA),
        "Byte app" => {
            mostrar(isla.app_handle());
            Ok(())
        }
        "Byte menu" => {
            let isla = isla.clone();
            std::thread::spawn(move || isla.popup_menu(isla.state::<Menu<Wry>>().inner())); // here, the menu would stop the page that asks for it
            Ok(())
        }
        _ => Ok(()),
    }
}

// Always at the middle of the top of the main screen. A window that changes its size makes the pill jump, because its page is drawn
// again a moment later: on Windows it always has the size of the open card, and is cut to the part that is seen.
fn medir(isla: &WebviewWindow, parte: LogicalSize<f64>) -> tauri::Result<()> {
    if let Some(pantalla) = isla.primary_monitor()? {
        let (area, escala) = (pantalla.work_area(), pantalla.scale_factor());
        let nueva = if cfg!(windows) { ABIERTA } else { parte }.to_physical::<u32>(escala);
        isla.set_size(nueva)?;
        isla.set_position(PhysicalPosition::new(area.position.x + (area.size.width as i32 - nueva.width as i32) / 2, area.position.y))?;
        #[cfg(windows)]
        recortar(isla, parte.to_physical(escala), nueva.width as i32)?;
    }
    Ok(())
}

// What is outside this rectangle, in the middle of the top of the window, is not of the window: the clicks go to what is behind.
#[cfg(windows)]
fn recortar(isla: &WebviewWindow, parte: tauri::PhysicalSize<i32>, ancho: i32) -> tauri::Result<()> {
    use std::ffi::c_void;
    #[link(name = "gdi32")]
    extern "system" {
        fn CreateRectRgn(izquierda: i32, arriba: i32, derecha: i32, abajo: i32) -> *mut c_void;
    }
    #[link(name = "user32")]
    extern "system" {
        fn SetWindowRgn(ventana: *mut c_void, region: *mut c_void, dibujar: i32) -> i32;
    }
    let lado = (ancho - parte.width) / 2;
    // SAFETY: the window is ours and alive, and from here on Windows owns the region.
    unsafe { SetWindowRgn(isla.hwnd()?.0, CreateRectRgn(lado, 0, lado + parte.width, parte.height), 1) };
    Ok(())
}

// Windows has a title bar for every window, also for one without decorations, and when the window is cut it draws the old one, a pale
// rectangle behind Byte. It is taken away before the window is seen, and the window is shown without `show()`, which puts it back.
#[cfg(windows)]
fn asomar(isla: &WebviewWindow) -> tauri::Result<()> {
    use std::ffi::c_void;
    #[link(name = "user32")]
    extern "system" {
        fn GetWindowLongPtrW(ventana: *mut c_void, cual: i32) -> isize;
        fn SetWindowLongPtrW(ventana: *mut c_void, cual: i32, valor: isize) -> isize;
        fn ShowWindow(ventana: *mut c_void, como: i32) -> i32;
    }
    const GWL_STYLE: i32 = -16;
    const WS_CAPTION_Y_SYSMENU: isize = 0x00C8_0000;
    const SW_SHOWNA: i32 = 8; // without taking the keyboard from the program in use
    let ventana = isla.hwnd()?.0;
    // SAFETY: the window is ours and alive.
    unsafe {
        SetWindowLongPtrW(ventana, GWL_STYLE, GetWindowLongPtrW(ventana, GWL_STYLE) & !WS_CAPTION_Y_SYSMENU);
        ShowWindow(ventana, SW_SHOWNA);
    }
    Ok(())
}
#[cfg(not(windows))]
fn asomar(isla: &WebviewWindow) -> tauri::Result<()> {
    isla.show()
}

// Windows also draws that bar every time the window gets or loses the keyboard: a click on Byte, and then one outside. With -1 in the last
// value it changes who has the keyboard and draws nothing.
#[cfg(windows)]
fn callar_marco(isla: &WebviewWindow) -> tauri::Result<()> {
    use std::ffi::c_void;
    type Oye = unsafe extern "system" fn(*mut c_void, u32, usize, isize, usize, usize) -> isize;
    #[link(name = "comctl32")]
    extern "system" {
        fn SetWindowSubclass(ventana: *mut c_void, oye: Oye, id: usize, dato: usize) -> i32;
        fn DefSubclassProc(ventana: *mut c_void, mensaje: u32, w: usize, l: isize) -> isize;
    }
    unsafe extern "system" fn oye(ventana: *mut c_void, mensaje: u32, w: usize, l: isize, _: usize, _: usize) -> isize {
        const WM_NCPAINT: u32 = 0x85;
        const WM_NCACTIVATE: u32 = 0x86;
        match mensaje {
            WM_NCPAINT => 0,
            WM_NCACTIVATE => DefSubclassProc(ventana, mensaje, w, -1),
            _ => DefSubclassProc(ventana, mensaje, w, l),
        }
    }
    // SAFETY: the window is ours and alive, this is its thread, and `oye` lives as long as the program.
    unsafe { SetWindowSubclass(isla.hwnd()?.0, oye, 1, 0) };
    Ok(())
}

fn crear_isla(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let isla = WebviewWindowBuilder::new(app, "byte", WebviewUrl::App("isla.html".into()))
        .use_https_scheme(true) // like the window of the app: they only hear each other from the same address
        .title("Byte")
        .inner_size(CERRADA.width, CERRADA.height)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .resizable(false)
        .always_on_top(true)
        .visible_on_all_workspaces(true)
        .skip_taskbar(true)
        .focused(false)
        .accept_first_mouse(true)
        .visible(false)
        .on_navigation(|url| es_nuestra(url) && url.path() == "/isla.html")
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .on_document_title_changed(|isla, titulo| {
            let _ = obedecer(&isla, &titulo);
        })
        .build()?;
    let ventana = isla.clone();
    isla.run_on_main_thread(move || {
        #[cfg(windows)]
        let _ = callar_marco(&ventana);
        let _ = medir(&ventana, CERRADA).and_then(|()| asomar(&ventana));
    })?;
    Ok(isla)
}

// Byte is on the screen only if the person wants it: the app's page keeps the choice and says it (ordenar). Opening a window from there
// blocks the program on Windows, so it is done here, one choice after the other; and while Byte is there, he is told where the mouse is.
fn cuidar_byte(app: &AppHandle, elegido: &Receiver<String>) {
    let (mut isla, mut raton) = (None, PhysicalPosition::default());
    loop {
        let como = if isla.is_some() { elegido.recv_timeout(Duration::from_millis(100)).ok() } else { elegido.recv().ok() };
        let _ = match como.as_deref().and_then(|dicho| dicho.split('|').next()) {
            Some("no") => isla.take().map_or(Ok(()), |isla| cerrar_isla(&isla)),
            Some("vista") if isla.is_none() => crear_isla(app).map(|nueva| isla = Some(nueva)),
            Some(_) => Ok(()),
            None => isla.as_ref().map_or(Ok(()), |isla| mirar(isla, &mut raton)),
        };
        if let Some(como) = como {
            let _ = marcar(app, &como);
        }
    }
}

fn cerrar_isla(isla: &WebviewWindow) -> tauri::Result<()> {
    isla.destroy()?;
    while isla.get_webview_window("byte").is_some() {
        std::thread::sleep(Duration::from_millis(10)); // until then no other can have its name
    }
    Ok(())
}

// Byte looks at the mouse on the whole screen, and his page hears it only on top of him. Only to look: it is not kept anywhere.
fn mirar(isla: &WebviewWindow, antes: &mut PhysicalPosition<f64>) -> tauri::Result<()> {
    let raton = isla.cursor_position()?;
    if raton == *antes {
        return Ok(());
    }
    *antes = raton;
    let (sitio, escala) = (isla.inner_position()?, isla.scale_factor()?);
    isla.eval(format!("globalThis.mira?.({:.0},{:.0})", (raton.x - f64::from(sitio.x)) / escala, (raton.y - f64::from(sitio.y)) / escala))
}

// "vista|Open DevDogs|Byte in view|…": the choice there is, ticked, and the words of the menu in the language of the app.
fn marcar(app: &AppHandle, dicho: &str) -> tauri::Result<()> {
    let mut partes = dicho.split('|');
    let como = partes.next();
    for opcion in app.state::<Menu<Wry>>().items()? {
        let texto = partes.next();
        if let Some(una) = opcion.as_check_menuitem() {
            una.set_checked(Some(una.id().as_ref()) == como)?;
            texto.map_or(Ok(()), |t| una.set_text(t))?;
        } else if let (Some(una), Some(t)) = (opcion.as_menuitem(), texto) {
            una.set_text(t)?;
        }
    }
    Ok(())
}

// The icon by the clock: with the window closed it is the way back, and the way out.
fn crear_icono(app: &App) -> tauri::Result<()> {
    let abrir = MenuItem::with_id(app, "abrir", "Abrir DevDogs", true, None::<&str>)?;
    let opcion = |como, texto| CheckMenuItem::with_id(app, como, texto, true, como == "no", None::<&str>);
    let (vista, no) = (opcion("vista", "Byte a la vista")?, opcion("no", "No mostrar a Byte")?);
    let salir = MenuItem::with_id(app, "salir", "Salir", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&abrir, &vista, &no, &salir])?;
    app.manage(menu.clone()); // the right button on Byte opens it too
    let mut icono = TrayIconBuilder::new().tooltip("DevDogs Pruebas").menu(&menu).show_menu_on_left_click(false);
    if let Some(dibujo) = app.default_window_icon() {
        icono = icono.icon(dibujo.clone());
    }
    icono
        .on_menu_event(|app, evento| match evento.id().as_ref() {
            "abrir" => mostrar(app),
            "salir" => app.exit(0),
            como => {
                if let Some(pagina) = app.get_webview_window("main") {
                    let _ = pagina.eval(format!("globalThis.__ddByte?.('{como}')")); // the page keeps the choice and says it (ordenar)
                }
            }
        })
        .on_tray_icon_event(|icono, evento| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = evento {
                mostrar(icono.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

fn main() {
    tauri::Builder::default()
        // Opened again: the one that runs comes forward, instead of a second island on top of the first.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| mostrar(app)))
        .setup(|app| {
            let (decir, elegido) = std::sync::mpsc::channel();
            app.manage::<Sender<String>>(decir);
            WebviewWindowBuilder::from_config(app.handle(), &app.config().app.windows[0])?
                .on_navigation(|url| {
                    if es_nuestra(url) || es_didit(url) {
                        return true;
                    }
                    abrir_fuera(url);
                    false
                })
                .on_new_window(|url, _| {
                    abrir_fuera(&url);
                    NewWindowResponse::Deny
                })
                .on_document_title_changed(|principal, titulo| {
                    let _ = ordenar(&principal, &titulo);
                })
                .decorations(!cfg!(windows)) // our pages draw the bar; on the Mac it goes under the one of the system
                .on_page_load(|principal, carga| {
                    if cfg!(windows) && carga.event() == PageLoadEvent::Started {
                        let _ = principal.set_decorations(!es_nuestra(carga.url())); // Didit's page draws none
                    }
                })
                .build()?;
            crear_icono(app)?;
            let byte = app.handle().clone();
            std::thread::spawn(move || cuidar_byte(&byte, &elegido));
            Ok(())
        })
        .on_window_event(|ventana, evento| {
            let WindowEvent::CloseRequested { api, .. } = evento else { return };
            api.prevent_close();
            if ventana.label() == "main" {
                let _ = ventana.hide();
                // A session that is not kept ends here, as when the program closed (src/lib/authActions.ts).
                if let Some(pagina) = ventana.app_handle().get_webview_window("main") {
                    let _ = pagina.eval("globalThis.__ddCerrada?.()");
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("the app could not start")
        .run(|_app, _evento| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _evento {
                mostrar(_app);
            }
        });
}
