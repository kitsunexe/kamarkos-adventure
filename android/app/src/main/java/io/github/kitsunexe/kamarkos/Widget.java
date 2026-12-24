package io.github.kitsunexe.kamarkos;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;

/** The icon on the home screen, without a background. A tap starts the game, below it stand record and wins. */
public class Widget extends AppWidgetProvider {
    /** Asks the page for runs, wins and the longest run in seconds. Gives null while the game is still loading. */
    static final String ASK = "typeof sv == 'object' && sv && sv.st && typeof best == 'number' ? [sv.st.runs | 0, sv.st.wins | 0, best | 0] : null";
    private static final int TEXT_FROM = 130; // dp, one cell is lower than that and shows only the picture

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) draw(c, m, id);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle options) {
        draw(c, m, id);
    }

    /** Takes the answer to ASK. The save itself belongs to the page and cannot be read while the game is closed. */
    static void keep(Context c, String answer) {
        try {
            JSONArray a = new JSONArray(answer);
            SharedPreferences p = stats(c);
            int runs = a.getInt(0), wins = a.getInt(1), best = a.getInt(2);
            if (runs == p.getInt("runs", 0) && wins == p.getInt("wins", 0) && best == p.getInt("best", 0)) return;
            p.edit().putInt("runs", runs).putInt("wins", wins).putInt("best", best).apply();
            AppWidgetManager m = AppWidgetManager.getInstance(c);
            if (m == null) return; // devices without widgets
            for (int id : m.getAppWidgetIds(new ComponentName(c, Widget.class))) draw(c, m, id);
        } catch (JSONException e) {
            // "null": nothing to show yet
        }
    }

    private static SharedPreferences stats(Context c) {
        return c.getSharedPreferences("widget", Context.MODE_PRIVATE);
    }

    private static void draw(Context c, AppWidgetManager m, int id) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
        // the same intent as the launcher, so a running game comes back instead of starting again
        Intent start = new Intent(c, MainActivity.class).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
        v.setOnClickPendingIntent(R.id.widget, PendingIntent.getActivity(c, 0, start, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        SharedPreferences p = stats(c);
        int best = p.getInt("best", 0), wins = p.getInt("wins", 0);
        boolean text = p.getInt("runs", 0) > 0 && m.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0) >= TEXT_FROM;
        v.setViewVisibility(R.id.stats, text ? View.VISIBLE : View.GONE);
        if (text) v.setTextViewText(R.id.stats, c.getString(R.string.widget_stats, String.format(Locale.ROOT, "%d:%02d", best / 60, best % 60), wins));
        m.updateAppWidget(id, v);
    }
}
