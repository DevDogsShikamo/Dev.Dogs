package com.devdogsco.pruebas;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.os.Build;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// What the page (src/lib/telefono.ts) may ask of Byte's widget.
@CapacitorPlugin(name = "Byte")
public class BytePlugin extends Plugin {

    // Keeps what the widget shows; "" empties it (signed out).
    @PluginMethod
    public void poner(PluginCall call) {
        ByteWidget.guardar(getContext(), call.getString("datos", ""));
        call.resolve();
    }

    // Android asks the person whether to place the widget. Not every launcher can.
    @PluginMethod
    public void fijar(PluginCall call) {
        Context c = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && AppWidgetManager.getInstance(c).requestPinAppWidget(new ComponentName(c, ByteWidget.class), null, null)) call.resolve();
        else call.reject("no");
    }
}
