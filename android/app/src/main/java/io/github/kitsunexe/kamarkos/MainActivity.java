package io.github.kitsunexe.kamarkos;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

public class MainActivity extends Activity {
    private static final String TAG = "Kamarkos";
    // Never change it: the saves belong to this address. It is answered by the app and never reaches the network.
    private static final String HOME = "https://appassets.androidplatform.net/";
    private static final String RELEASES = "https://github.com/kitsunexe/kamarkos-adventure/releases/latest";
    private static final int OPEN = 1, SAVE = 2;

    private FrameLayout root;
    private WebView web;
    private TextView note;
    private volatile Game game;
    private ValueCallback<Uri[]> picking;
    private byte[] saving;
    private long backAt;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 28)
            getWindow().getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        root = new FrameLayout(this);
        root.setBackgroundColor(0xFF0D0A1A);
        note = new TextView(this);
        if (!BuildConfig.PLAY) note.setText(R.string.checking);
        note.setTextColor(0xFFE8DFE4);
        note.setTextSize(16);
        note.setGravity(Gravity.CENTER);
        root.addView(note, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        hideBars();
        // Android 13 and later reports the back gesture here instead of onBackPressed
        if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, this::back);
        new Thread(this::prepare).start();
        if (BuildConfig.PLAY) greet();
    }

    /** Google Play wants the privacy policy inside the app too: once at the first start, later by a long press on the icon. */
    private void greet() {
        SharedPreferences p = getSharedPreferences("app", MODE_PRIVATE);
        if (p.getBoolean("greeted", false)) return;
        new AlertDialog.Builder(this)
            .setMessage(R.string.no_data)
            .setPositiveButton(R.string.play, null)
            .setNeutralButton(R.string.privacy, (d, w) -> {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(getString(R.string.privacy_url))));
                } catch (ActivityNotFoundException e) {
                    Log.i(TAG, "no browser");
                }
            })
            .setOnDismissListener(d -> {
                p.edit().putBoolean("greeted", true).apply();
                hideBars();
            })
            .show();
    }

    private void prepare() {
        try {
            game = Game.best(this);
            if (!BuildConfig.PLAY) try {
                int[] shown = {-1};
                Game g = Game.update(this, game.version, (v, k) -> {
                    if (k == shown[0]) return;
                    shown[0] = k;
                    runOnUiThread(() -> note.setText(getString(R.string.loading, v, k)));
                });
                if (g != null) game = g;
            } catch (Exception e) {
                Log.i(TAG, "no update: " + e.getMessage()); // offline: the version on this device starts
            }
            Log.i(TAG, "start game " + game.version);
            runOnUiThread(this::play);
            if (!BuildConfig.PLAY) checkApp();
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    private void play() {
        if (isDestroyed()) return;
        if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true);
        web = new WebView(this);
        web.setBackgroundColor(0xFF0D0A1A);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        web.setHapticFeedbackEnabled(false);
        web.setLongClickable(false);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        s.setSupportZoom(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        web.addJavascriptInterface(new Host(), "KamarkosHost");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                boolean page = r.getUrl().toString().equals(HOME);
                WebResourceResponse a = new WebResourceResponse("text/html", "utf-8", new ByteArrayInputStream(page ? game.html : new byte[0]));
                if (!page) a.setStatusCodeAndReasonPhrase(404, "Not Found");
                return a;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !r.getUrl().toString().startsWith(HOME);
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                note.setVisibility(View.GONE);
                v.requestFocus();
                v.postDelayed(() -> feedWidget(), 3000); // the page reads its save first
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                root.removeView(v); // Android took the memory while the game was in the background
                v.destroy();
                web = null;
                play();
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage m) {
                Log.println(m.messageLevel() == ConsoleMessage.MessageLevel.ERROR ? Log.ERROR : Log.INFO, TAG, "page: " + m.message());
                return true;
            }

            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams p) {
                if (picking != null) picking.onReceiveValue(null);
                picking = done;
                return ask(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("text/*"), OPEN);
            }
        });
        // "save as file" hands out a blob, which only the page itself can read
        web.setDownloadListener((url, agent, disposition, type, length) -> {
            if (!url.startsWith("blob:" + HOME)) return;
            web.evaluateJavascript("fetch('" + url.replace("'", "") + "').then(r => r.blob()).then(b => { const f = new FileReader();"
                + "f.onload = () => KamarkosHost.save(f.result.slice(f.result.indexOf(',') + 1)); f.readAsDataURL(b); })", null);
        });
        root.addView(web, 0, new FrameLayout.LayoutParams(-1, -1));
        web.loadUrl(HOME);
    }

    private final class Host {
        @JavascriptInterface
        public void save(String base64) {
            byte[] data = Base64.decode(base64, Base64.DEFAULT);
            runOnUiThread(() -> {
                saving = data;
                ask(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("text/plain")
                    .putExtra(Intent.EXTRA_TITLE, getString(R.string.save_name)), SAVE);
            });
        }
    }

    private boolean ask(Intent i, int code) {
        try {
            startActivityForResult(i, code);
            return true;
        } catch (ActivityNotFoundException e) {
            if (code == OPEN) picking = null;
            Toast.makeText(this, R.string.not_saved, Toast.LENGTH_LONG).show();
            return false;
        }
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        Uri u = result == RESULT_OK && data != null ? data.getData() : null;
        if (code == OPEN && picking != null) {
            picking.onReceiveValue(u == null ? null : new Uri[] {u});
            picking = null;
        }
        if (code == SAVE && u != null && saving != null) {
            boolean ok = false;
            try (OutputStream o = getContentResolver().openOutputStream(u)) {
                o.write(saving);
                ok = true;
            } catch (Exception e) {
                Log.e(TAG, "save", e);
            }
            Toast.makeText(this, ok ? R.string.saved : R.string.not_saved, Toast.LENGTH_SHORT).show();
        }
        if (code == SAVE) saving = null;
    }

    /** The app around the game changes rarely. GitHub leads "latest" to the newest release, whose tag is the version. */
    private void checkApp() {
        try {
            HttpURLConnection h = (HttpURLConnection) new URL(RELEASES).openConnection();
            h.setInstanceFollowRedirects(false);
            h.setConnectTimeout(5000);
            h.setReadTimeout(5000);
            String to = h.getHeaderField("Location");
            h.disconnect();
            if (to == null || !to.matches(".*/tag/v\\d+(\\.\\d+)+")) return;
            String v = to.substring(to.lastIndexOf("/v") + 2);
            if (!Game.newer(v, BuildConfig.VERSION_NAME)) return;
            runOnUiThread(() -> {
                if (isFinishing() || isDestroyed()) return;
                new AlertDialog.Builder(this)
                    .setMessage(getString(R.string.new_app, v))
                    .setPositiveButton(R.string.get, (d, w) -> {
                        try {
                            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(RELEASES + "/download/KamarkosAdventure.apk")));
                        } catch (ActivityNotFoundException e) {
                            Log.i(TAG, "no browser");
                        }
                    })
                    .setNegativeButton(R.string.later, null)
                    .show();
            });
        } catch (Exception e) {
            Log.i(TAG, "app check: " + e.getMessage());
        }
    }

    private void feedWidget() {
        if (web != null) web.evaluateJavascript(Widget.ASK, a -> Widget.keep(getApplicationContext(), a));
    }

    /** Back is Escape in the game (pause, close). Twice in a row leaves. */
    private void back() {
        long now = System.currentTimeMillis();
        if (now - backAt < 1500 || web == null) {
            finish();
            return;
        }
        backAt = now;
        Toast.makeText(this, R.string.leave, Toast.LENGTH_SHORT).show();
        web.evaluateJavascript("for (const t of ['keydown', 'keyup']) (document.activeElement || document.body).dispatchEvent("
            + "new KeyboardEvent(t, { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true }))", null);
    }

    @Override
    public void onBackPressed() {
        back();
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (web == null) return;
        feedWidget();
        web.evaluateJavascript("typeof AC != 'undefined' && AC && AC.suspend()", null); // no music in the background
        web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web == null) return;
        web.onResume();
        web.evaluateJavascript("typeof AC != 'undefined' && AC && AC.resume()", null);
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            root.removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    @Override
    public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (focus) hideBars();
    }

    private void hideBars() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController c = getWindow().getInsetsController();
            if (c == null) return;
            c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            c.hide(WindowInsets.Type.systemBars());
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }
}
