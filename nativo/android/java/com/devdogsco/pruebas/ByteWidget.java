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

// Byte on the home screen (docs/sdd/TASK-041.md): he says what comes next, and a touch opens the app. He decides
// nothing: out of the frames the page left (src/lib/widget.js) it paints the one of this moment, and asks Android to wake it at the next.
public class ByteWidget extends AppWidgetProvider {
    private static final int[] LUEGO = { R.id.byte_luego1, R.id.byte_luego2, R.id.byte_luego3 };

    static void guardar(Context c, String datos) {
        guardado(c).edit().putString("datos", datos).apply();
        pintar(c);
    }

    private static SharedPreferences guardado(Context c) {
        return c.getSharedPreferences("byte", Context.MODE_PRIVATE);
    }

    // Placed, resized, the hourly update, the phone restarted or our alarm.
    @Override
    public void onReceive(Context c, Intent intent) {
        super.onReceive(c, intent);
        pintar(c);
    }

    private static void pintar(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        ComponentName yo = new ComponentName(c, ByteWidget.class);
        if (m.getAppWidgetIds(yo).length == 0) return;

        String texto = c.getString(R.string.byte_sin_datos), cara = "dormido";
        JSONArray luego = new JSONArray();
        long ahora = System.currentTimeMillis(), proximo = 0;
        try {
            JSONArray cuadros = new JSONObject(guardado(c).getString("datos", "")).getJSONArray("cuadros");
            for (int i = 0; i < cuadros.length() && proximo == 0; i++) {
                JSONObject cuadro = cuadros.getJSONObject(i);
                // The first one stands even if the clock of the phone went back.
                if (i > 0 && cuadro.getLong("desde") > ahora) proximo = cuadro.getLong("desde");
                else {
                    texto = cuadro.getString("texto");
                    cara = cuadro.getString("cara");
                    // What a previous version of the app left does not have it.
                    luego = cuadro.has("luego") ? cuadro.getJSONArray("luego") : new JSONArray();
                }
            }
        } catch (JSONException e) {
            // Nobody has signed in: the text above.
        }

        // The phone's home keeps the views between one painting and the next: everything is set, both ways.
        boolean aviso = cara.equals("aviso");
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.byte_widget);
        v.setInt(R.id.byte_widget, "setBackgroundResource", aviso ? R.drawable.byte_fondo_aviso : R.drawable.byte_fondo);
        v.setImageViewResource(R.id.byte_cara, aviso ? R.drawable.byte_aviso : cara.equals("dormido") ? R.drawable.byte_dormido : R.drawable.byte_tranquilo);
        poner(v, R.id.byte_texto, texto, c.getColor(aviso ? R.color.dd_surface : R.color.dd_ink));
        for (int i = 0; i < LUEGO.length; i++) poner(v, LUEGO[i], luego.optString(i), c.getColor(aviso ? R.color.dd_line : R.color.dd_dim));
        v.setOnClickPendingIntent(R.id.byte_widget, PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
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
}
