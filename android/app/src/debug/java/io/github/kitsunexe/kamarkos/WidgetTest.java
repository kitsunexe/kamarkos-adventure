package io.github.kitsunexe.kamarkos;

import android.app.Activity;
import android.appwidget.AppWidgetHost;
import android.appwidget.AppWidgetHostView;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.os.Bundle;
import android.util.Log;
import android.view.Gravity;
import android.widget.ImageView;
import android.widget.LinearLayout;

/** Only in test builds: a small home screen with the app icon and the widget in two sizes. See tests/android.sh. */
public class WidgetTest extends Activity {
    private AppWidgetHost host;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setBackgroundColor(0xFF4F7F9F);
        ImageView icon = new ImageView(this);
        icon.setImageDrawable(getApplicationInfo().loadIcon(getPackageManager()));
        root.addView(icon, dp(96), dp(96));
        host = new AppWidgetHost(this, 1);
        host.deleteHost();
        add(root, 170, 190);
        add(root, 80, 100); // one cell
        setContentView(root);
    }

    private void add(LinearLayout root, int w, int h) {
        AppWidgetManager m = AppWidgetManager.getInstance(this);
        int id = host.allocateAppWidgetId();
        // allowed by: adb shell appwidget grantbind --package <app> --user 0
        if (!m.bindAppWidgetIdIfAllowed(id, new ComponentName(this, Widget.class))) {
            Log.e("Kamarkos", "widget not allowed");
            return;
        }
        AppWidgetHostView v = host.createView(getApplicationContext(), id, m.getAppWidgetInfo(id));
        v.updateAppWidgetSize(null, w, h, w, h);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(dp(w), dp(h));
        p.topMargin = dp(40);
        root.addView(v, p);
    }

    private int dp(int n) {
        return Math.round(n * getResources().getDisplayMetrics().density);
    }

    @Override
    protected void onStart() {
        super.onStart();
        host.startListening();
    }

    @Override
    protected void onStop() {
        super.onStop();
        host.stopListening();
    }
}
