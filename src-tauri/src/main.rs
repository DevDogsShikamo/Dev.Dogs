// The Windows app (docs/sdd/TASK-037.md): a window with the pages of dist/, and Byte's small one above the other
// programs. The pages can ask nothing of Windows: there are no commands and no capabilities (tauri.conf.json).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::atomic::{AtomicU32, Ordering};
use tauri::webview::{NewWindowFeatures, NewWindowResponse};
use tauri::{AppHandle, LogicalSize, Manager, PhysicalPosition, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};

const BLANCO: &str = "about:blank"; // what the browser's floating window opens with (src/lib/isla.js fills it)
const PILDORA: LogicalSize<f64> = LogicalSize::new(256.0, 72.0);
const TARJETA: LogicalSize<f64> = LogicalSize::new(368.0, 192.0);

fn es_nuestra(url: &Url) -> bool {
    url.scheme() == "https" && url.host_str() == Some("tauri.localhost")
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

fn cerrar_byte(app: &AppHandle) {
    for (nombre, ventana) in app.webview_windows() {
        if nombre != "main" {
            let _ = ventana.destroy();
        }
    }
}

// WebView2 lets no page resize, move or raise its window, and ours may ask Windows nothing. What Byte needs goes in the
// title of his window (src/lib/isla.js): five words that carry no data. Any other title does nothing.
fn obedecer(ventana: &WebviewWindow, titulo: &str) -> tauri::Result<()> {
    match titulo {
        "Byte" => medir(ventana, PILDORA),
        "Byte abierta" => medir(ventana, TARJETA),
        "Byte mover" => ventana.start_dragging(),
        "Byte fuera" => ventana.destroy(),
        "Byte app" => match ventana.app_handle().get_webview_window("main") {
            Some(principal) => principal.unminimize().and_then(|()| principal.set_focus()),
            None => Ok(()),
        },
        _ => Ok(()),
    }
}

// It grows and shrinks around the middle of its top, and never past the edge of the screen it is on.
fn medir(ventana: &WebviewWindow, medida: LogicalSize<f64>) -> tauri::Result<()> {
    let (antes, nueva) = (ventana.outer_size()?, medida.to_physical::<u32>(ventana.scale_factor()?));
    if antes == nueva {
        return Ok(()); // the title goes back to this after each order, also in the middle of a drag
    }
    let sitio = ventana.outer_position()?;
    ventana.set_size(nueva)?;
    if let Some(pantalla) = ventana.current_monitor()? {
        let area = pantalla.work_area();
        let tope = |desde: i32, cabe: u32, ocupa: u32| desde + (cabe as i32 - ocupa as i32).max(0);
        let x = sitio.x + (antes.width as i32 - nueva.width as i32) / 2;
        ventana.set_position(PhysicalPosition::new(
            x.clamp(area.position.x, tope(area.position.x, area.size.width, nueva.width)),
            sitio.y.clamp(area.position.y, tope(area.position.y, area.size.height, nueva.height)),
        ))?;
    }
    Ok(())
}

fn ventana_byte(app: &AppHandle, pedida: NewWindowFeatures) -> tauri::Result<WebviewWindow> {
    // Two windows cannot share a name. The previous one is not closed here: doing it while WebView2 opens this one hangs the page.
    static NUMERO: AtomicU32 = AtomicU32::new(0);
    let nombre = format!("byte-{}", NUMERO.fetch_add(1, Ordering::Relaxed));
    let ventana = WebviewWindowBuilder::new(app, nombre, WebviewUrl::External(BLANCO.parse().expect("a valid address")))
        .window_features(pedida)
        .title("Byte")
        .inner_size(PILDORA.width, PILDORA.height)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .maximizable(false)
        .minimizable(false)
        .on_navigation(|url| url.as_str() == BLANCO)
        .on_document_title_changed(|ventana, titulo| {
            let _ = obedecer(&ventana, &titulo);
        })
        .build()?;
    if let Some(pantalla) = app.primary_monitor()? {
        let (area, propia) = (pantalla.work_area(), ventana.outer_size()?);
        let x = area.position.x + (area.size.width as i32 - propia.width as i32) / 2;
        ventana.set_position(PhysicalPosition::new(x, area.position.y))?;
    }
    Ok(ventana)
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let (al_navegar, al_abrir) = (app.handle().clone(), app.handle().clone());
            WebviewWindowBuilder::from_config(app.handle(), &app.config().app.windows[0])?
                .on_navigation(move |url| {
                    if es_nuestra(url) || es_didit(url) {
                        // Signing out loads the page again. WebView2 closes Byte's page, but leaves its frame.
                        cerrar_byte(&al_navegar);
                        return true;
                    }
                    abrir_fuera(url);
                    false
                })
                .on_new_window(move |url, pedida| {
                    if url.as_str() == BLANCO {
                        if let Ok(window) = ventana_byte(&al_abrir, pedida) {
                            return NewWindowResponse::Create { window };
                        }
                    } else {
                        abrir_fuera(&url);
                    }
                    NewWindowResponse::Deny
                })
                .build()?;
            Ok(())
        })
        .on_window_event(|ventana, evento| {
            if ventana.label() == "main" && matches!(evento, WindowEvent::Destroyed) {
                ventana.app_handle().exit(0);
            }
        })
        .run(tauri::generate_context!())
        .expect("the app could not start");
}
