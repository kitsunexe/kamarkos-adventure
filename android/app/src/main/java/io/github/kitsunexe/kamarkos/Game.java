package io.github.kitsunexe.kamarkos;

import android.content.Context;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import org.json.JSONObject;

/** The game page itself. The newest version is taken from GitHub before the game starts. */
final class Game {
    interface Progress { void at(String version, int percent); }

    final String version;
    final byte[] html;

    private Game(String version, byte[] html) {
        this.version = version;
        this.html = html;
    }

    /** The version inside the app or the one downloaded last, whichever is newer. */
    static Game best(Context c) throws Exception {
        Game a = read(c.getAssets().open("game/version.json"), c.getAssets().open("game/game.html"));
        if (BuildConfig.PLAY) return a;
        Game b = null;
        try {
            File d = dir(c);
            b = read(new FileInputStream(new File(d, "version.json")), new FileInputStream(new File(d, "game.html")));
        } catch (Exception e) {
            // nothing downloaded yet, or the file is damaged
        }
        return b != null && newer(b.version, a.version) ? b : a;
    }

    /** Returns the newer game, or null if there is none. Throws when offline. */
    static Game update(Context c, String have, Progress p) throws Exception {
        byte[] info = get(BuildConfig.FEED + "version.json", 5000, null);
        JSONObject v = new JSONObject(new String(info, StandardCharsets.UTF_8));
        String version = v.getString("version"), file = v.getString("file");
        int size = Math.max(1, v.getInt("size"));
        if (!version.matches("\\d+(\\.\\d+)+") || !file.matches("[\\w.-]+\\.html") || !newer(version, have)) return null;
        byte[] html = get(BuildConfig.FEED + file, 60000, n -> p.at(version, (int) Math.min(100, n * 100L / size)));
        if (!sha(html).equals(v.getString("sha256"))) throw new IOException("checksum does not match");
        // a crash in between leaves a checksum that does not match, then the version inside the app is used
        put(c, "game.html", html);
        put(c, "version.json", info);
        return new Game(version, html);
    }

    static boolean newer(String a, String b) {
        String[] x = a.split("\\."), y = b.split("\\.");
        for (int i = 0; i < Math.max(x.length, y.length); i++) {
            int m = i < x.length ? Integer.parseInt(x[i]) : 0, n = i < y.length ? Integer.parseInt(y[i]) : 0;
            if (m != n) return m > n;
        }
        return false;
    }

    private interface Count { void at(int bytes); }

    private static File dir(Context c) {
        return new File(c.getFilesDir(), "game");
    }

    private static Game read(InputStream info, InputStream page) throws Exception {
        try (info; page) {
            JSONObject v = new JSONObject(new String(all(info, 0, null), StandardCharsets.UTF_8));
            byte[] html = all(page, 0, null);
            if (!sha(html).equals(v.getString("sha256"))) throw new IOException("damaged");
            return new Game(v.getString("version"), html);
        }
    }

    private static byte[] get(String url, int limit, Count count) throws IOException {
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        try {
            h.setConnectTimeout(5000);
            h.setReadTimeout(5000);
            h.setUseCaches(false);
            if (h.getResponseCode() != 200) throw new IOException(url + ": " + h.getResponseCode());
            try (InputStream in = h.getInputStream()) {
                return all(in, limit, count);
            }
        } finally {
            h.disconnect();
        }
    }

    private static byte[] all(InputStream in, int limit, Count count) throws IOException {
        long start = System.nanoTime();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] b = new byte[65536];
        for (int n; (n = in.read(b)) > 0; ) {
            out.write(b, 0, n);
            if (count != null) count.at(out.size());
            if (limit > 0 && System.nanoTime() - start > limit * 1000000L) throw new IOException("too slow");
        }
        return out.toByteArray();
    }

    private static void put(Context c, String name, byte[] data) throws IOException {
        File d = dir(c), f = new File(d, name + ".new");
        d.mkdirs();
        try (FileOutputStream o = new FileOutputStream(f)) {
            o.write(data);
            o.getFD().sync();
        }
        if (!f.renameTo(new File(d, name))) throw new IOException("rename " + name);
    }

    private static String sha(byte[] b) throws Exception {
        StringBuilder s = new StringBuilder();
        for (byte x : MessageDigest.getInstance("SHA-256").digest(b)) s.append(String.format("%02x", x));
        return s.toString();
    }
}
