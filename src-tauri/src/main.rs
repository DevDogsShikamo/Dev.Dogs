// The Windows app (docs/sdd/TASK-037.md): a window with the pages of dist/, and Byte's small one above the other
// programs. The pages can ask nothing of Windows: there are no commands and no capabilities (tauri.conf.json).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::atomic::{AtomicU32, Ordering};
use tauri::webview::{NewWindowFeatures, NewWindowResponse};
use tauri::{AppHandle, Manager, PhysicalPosition, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};

const BLANCO: &str = "about:blank"; // what the browser's floating window opens with (src/lib/isla.js fills it)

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

fn ventana_byte(app: &AppHandle, pedida: NewWindowFeatures) -> tauri::Result<WebviewWindow> {
    // Two windows cannot share a name. The previous one is not closed here: doing it while WebView2 opens this one hangs the page.
    static NUMERO: AtomicU32 = AtomicU32::new(0);
    let nombre = format!("byte-{}", NUMERO.fetch_add(1, Ordering::Relaxed));
    let ventana = WebviewWindowBuilder::new(app, nombre, WebviewUrl::External(BLANCO.parse().expect("a valid address")))
        .window_features(pedida)
        .title("Byte")
        .inner_size(368.0, 96.0)
        .always_on_top(true)
        .skip_taskbar(true)
        .maximizable(false)
        .minimizable(false)
        .on_navigation(|url| url.as_str() == BLANCO)
        .build()?;
    if let Some(pantalla) = app.primary_monitor()? {
        let (area, propia) = (pantalla.work_area(), ventana.outer_size()?);
        let x = area.position.x + area.size.width as i32 - propia.width as i32;
        let y = area.position.y + area.size.height as i32 - propia.height as i32;
        ventana.set_position(PhysicalPosition::new(x, y))?;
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
