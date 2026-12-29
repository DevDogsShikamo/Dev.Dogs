// The desktop program (docs/sdd/TASK-037.md and TASK-043.md): a window with the pages of dist/, Byte's island at the top of
// the screen, and an icon by the clock. The pages can ask nothing of the computer: there are no commands and no capabilities.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::menu::{CheckMenuItem, Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::webview::NewWindowResponse;
use tauri::{App, AppHandle, LogicalSize, Manager, PhysicalPosition, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};

const CERRADA: LogicalSize<f64> = LogicalSize::new(256.0, 48.0); // src-tauri/isla/isla.css, in rem, and its 0.25 of air above
const ABIERTA: LogicalSize<f64> = LogicalSize::new(400.0, 204.0);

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

// The island's page may ask the program nothing, so it says in its title what it is, or gives its only order
// (src-tauri/isla/isla.js). Any other title does nothing.
fn obedecer(isla: &WebviewWindow, titulo: &str) -> tauri::Result<()> {
    match titulo {
        "Byte" => medir(isla, CERRADA),
        "Byte abierta" => medir(isla, ABIERTA),
        "Byte app" => {
            mostrar(isla.app_handle());
            Ok(())
        }
        _ => Ok(()),
    }
}

// Always stuck to the middle of the top of the main screen.
fn medir(isla: &WebviewWindow, medida: LogicalSize<f64>) -> tauri::Result<()> {
    if let Some(pantalla) = isla.primary_monitor()? {
        let (area, nueva) = (pantalla.work_area(), medida.to_physical::<u32>(pantalla.scale_factor()));
        isla.set_size(nueva)?;
        isla.set_position(PhysicalPosition::new(area.position.x + (area.size.width as i32 - nueva.width as i32) / 2, area.position.y))?;
    }
    Ok(())
}

fn crear_isla(app: &App) -> tauri::Result<()> {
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
    medir(&isla, CERRADA)?;
    isla.show()
}

// The icon by the clock: with the window closed it is the way back, and the way out.
fn crear_icono(app: &App) -> tauri::Result<()> {
    let abrir = MenuItem::with_id(app, "abrir", "Abrir DevDogs", true, None::<&str>)?;
    let byte = CheckMenuItem::with_id(app, "byte", "Byte arriba de la pantalla", true, true, None::<&str>)?;
    let salir = MenuItem::with_id(app, "salir", "Salir", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&abrir, &byte, &salir])?;
    let mut icono = TrayIconBuilder::new().tooltip("DevDogs Pruebas").menu(&menu).show_menu_on_left_click(false);
    if let Some(dibujo) = app.default_window_icon() {
        icono = icono.icon(dibujo.clone());
    }
    icono
        .on_menu_event(move |app, evento| match evento.id().as_ref() {
            "abrir" => mostrar(app),
            "byte" => {
                if let Some(isla) = app.get_webview_window("byte") {
                    let _ = if byte.is_checked().unwrap_or(true) { isla.show() } else { isla.hide() };
                }
            }
            "salir" => app.exit(0),
            _ => {}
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
                .build()?;
            crear_isla(app)?;
            crear_icono(app)?;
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
