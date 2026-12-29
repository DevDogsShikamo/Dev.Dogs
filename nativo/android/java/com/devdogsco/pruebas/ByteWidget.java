package com.devdogsco.pruebas;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

// Byte on the home screen (docs/sdd/TASK-041.md): a pill that a touch unfolds, and a button that opens the app. It decides
// nothing: out of the frames the page left (src/lib/widget.js) it paints the one of this moment, and asks Android to wake it at the next.
public class ByteWidget extends AppWidgetProvider {
    // Its own action: without it Android would take the touch and the alarm for the same intent.
    private static final String TOCAR = "com.devdogsco.pruebas.TOCAR";
    private static final int[] LUEGO = { R.id.byte_luego1, R.id.byte_luego2, R.id.byte_luego3 };

    static void guardar(Context c, String datos) {
        SharedPreferences.Editor e = guardado(c).edit().putString("datos", datos);
        if (datos.isEmpty()) e.remove("abierta");
        e.apply();
        pintar(c);
    }

    private static SharedPreferences guardado(Context c) {
        return c.getSharedPreferences("byte", Context.MODE_PRIVATE);
    }

    // Placed, resized, the hourly update, the phone restarted, our alarm or a touch.
    @Override
    public void onReceive(Context c, Intent intent) {
        super.onReceive(c, intent);
        if (TOCAR.equals(intent.getAction())) guardado(c).edit().putBoolean("abierta", !guardado(c).getBoolean("abierta", false)).apply();
        pintar(c);
    }

    private static void pintar(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        ComponentName yo = new ComponentName(c, ByteWidget.class);
        if (m.getAppWidgetIds(yo).length == 0) return;

        String texto = c.getString(R.string.byte_sin_datos), corto = "", cara = "dormido", abrir = c.getString(R.string.byte_abrir);
        JSONArray luego = new JSONArray();
        long ahora = System.currentTimeMillis(), proximo = 0;
        try {
            JSONObject datos = new JSONObject(guardado(c).getString("datos", ""));
            JSONArray cuadros = datos.getJSONArray("cuadros");
            for (int i = 0; i < cuadros.length() && proximo == 0; i++) {
                JSONObject cuadro = cuadros.getJSONObject(i);
                // The first one stands even if the clock of the phone went back.
                if (i > 0 && cuadro.getLong("desde") > ahora) proximo = cuadro.getLong("desde");
                else {
                    texto = cuadro.getString("texto");
                    cara = cuadro.getString("cara");
                    // What the previous version of the app left has neither.
                    corto = cuadro.optString("corto");
                    luego = cuadro.has("luego") ? cuadro.getJSONArray("luego") : new JSONArray();
                }
            }
            abrir = datos.optString("abrir", abrir);
        } catch (JSONException e) {
            // Nobody has signed in: the text above.
        }

        // The phone's home keeps the views between one painting and the next: everything is set, both ways.
        boolean abierta = guardado(c).getBoolean("abierta", false), aviso = cara.equals("aviso");
        int dibujo = aviso ? R.drawable.byte_aviso : cara.equals("dormido") ? R.drawable.byte_dormido : R.drawable.byte_tranquilo;
        int fondo = aviso ? R.drawable.byte_fondo_aviso : R.drawable.byte_fondo, letra = c.getColor(aviso ? R.color.dd_surface : R.color.dd_ink);
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.byte_widget);
        v.setViewVisibility(R.id.byte_pildora, abierta ? View.GONE : View.VISIBLE);
        v.setViewVisibility(R.id.byte_tarjeta, abierta ? View.VISIBLE : View.GONE);
        for (int id : new int[] { R.id.byte_pildora, R.id.byte_tarjeta }) {
            v.setInt(id, "setBackgroundResource", fondo);
            v.setOnClickPendingIntent(id, tocar(c));
        }
        v.setImageViewResource(R.id.byte_cara_pildora, dibujo);
        v.setImageViewResource(R.id.byte_cara, dibujo);
        poner(v, R.id.byte_corto, corto, letra);
        v.setContentDescription(R.id.byte_pildora, corto.isEmpty() ? "Byte" : "Byte: " + corto);
        poner(v, R.id.byte_texto, texto, letra);
        for (int i = 0; i < LUEGO.length; i++) poner(v, LUEGO[i], luego.optString(i), c.getColor(aviso ? R.color.dd_line : R.color.dd_dim));
        v.setTextViewText(R.id.byte_abrir, abrir);
        v.setOnClickPendingIntent(R.id.byte_abrir, PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        m.updateAppWidget(yo, v);

        // Not exact and without waking the phone: nobody looks at the home screen with the screen off.
        AlarmManager alarmas = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent despertar = PendingIntent.getBroadcast(c, 0, new Intent(c, ByteWidget.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (proximo == 0) alarmas.cancel(despertar);
        else alarmas.set(AlarmManager.RTC, proximo, despertar);
    }

    private static void poner(RemoteViews v, int id, String texto, int color) {
        v.setTextViewText(id, texto);
        v.setTextColor(id, color);
        v.setViewVisibility(id, texto.isEmpty() ? View.GONE : View.VISIBLE);
    }

    private static PendingIntent tocar(Context c) {
        return PendingIntent.getBroadcast(c, 0, new Intent(c, ByteWidget.class).setAction(TOCAR).addFlags(Intent.FLAG_RECEIVER_FOREGROUND), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
