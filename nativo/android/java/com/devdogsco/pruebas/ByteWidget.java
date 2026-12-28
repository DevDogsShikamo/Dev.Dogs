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

// Byte on the home screen. It decides nothing: out of the frames the page left (src/lib/widget.js) it paints the one of
// this moment, and asks Android to wake it at the next.
public class ByteWidget extends AppWidgetProvider {
    static final String IR = "ir";
    private static final int[] BOTONES = { R.id.byte_boton1, R.id.byte_boton2 };

    static void guardar(Context c, String datos) {
        guardado(c).edit().putString("datos", datos).apply();
        pintar(c);
    }

    private static SharedPreferences guardado(Context c) {
        return c.getSharedPreferences("byte", Context.MODE_PRIVATE);
    }

    // Placed, resized, the hourly update, the phone restarted or our alarm: always the same.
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
        JSONArray botones = new JSONArray();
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
                }
            }
            botones = datos.getJSONArray("botones");
        } catch (JSONException e) {
            // Nobody has signed in: the text above.
        }

        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.byte_widget);
        v.setTextViewText(R.id.byte_texto, texto);
        v.setImageViewResource(R.id.byte_cara,
            cara.equals("aviso") ? R.drawable.byte_aviso : cara.equals("dormido") ? R.drawable.byte_dormido : R.drawable.byte_tranquilo);
        v.setOnClickPendingIntent(android.R.id.background, abrir(c, 0, null));
        for (int i = 0; i < BOTONES.length; i++) {
            JSONObject b = botones.optJSONObject(i);
            v.setViewVisibility(BOTONES[i], b == null ? View.GONE : View.VISIBLE);
            if (b == null) continue;
            v.setTextViewText(BOTONES[i], b.optString("texto"));
            v.setOnClickPendingIntent(BOTONES[i], abrir(c, i + 1, b.optString("ir")));
        }
        m.updateAppWidget(yo, v);

        // Not exact and without waking the phone: nobody looks at the home screen with the screen off.
        AlarmManager alarmas = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent despertar = PendingIntent.getBroadcast(c, 0, new Intent(c, ByteWidget.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (proximo == 0) alarmas.cancel(despertar);
        else alarmas.set(AlarmManager.RTC, proximo, despertar);
    }

    private static PendingIntent abrir(Context c, int cual, String seccion) {
        Intent i = new Intent(c, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (seccion != null) i.putExtra(IR, seccion);
        return PendingIntent.getActivity(c, cual, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
