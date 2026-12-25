package pl.solzapomnienia.gra;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedInputStream;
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
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Aktualizacje z GitHub Releases: szuka nowszego wydania, pobiera APK i sprawdza jego SHA-256.
 * Stany są takie same jak w wersji komputerowej (desktop/updater.cjs). Bez klas Androida poza org.json.
 */
final class Updater {
    private static final String REPO = "4tmwz7/SolZapomnienia";
    static final String API = "https://api.github.com/repos/" + REPO + "/releases/latest";
    static final String FILES = "https://github.com/" + REPO + "/releases/download/";
    private static final Pattern TAG = Pattern.compile("v(\\d+)\\.(\\d+)\\.(\\d+)");
    private static final Pattern DIGEST = Pattern.compile("sha256:([0-9a-f]{64})");
    private static final int TIMEOUT_MS = 30_000;

    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final String own;
    private final String api;
    private final String files;
    private final File apk;
    private final Consumer<String> listener;

    // tylko wątek `worker`
    private JSONObject info;
    private String url;
    private String sha;
    private long size;
    private volatile JSONObject state = new JSONObject();
    private volatile boolean ready;

    Updater(String own, String api, String files, File apk, Consumer<String> listener) {
        this.own = own;
        this.api = api;
        this.files = files;
        this.apk = apk;
        this.listener = listener;
    }

    boolean isReady() {
        return ready;
    }

    File file() {
        return apk;
    }

    void check() {
        worker.execute(() -> {
            if (ready) {
                listener.accept(state.toString());
                return;
            }
            set("checking", null);
            try {
                if (find(new JSONObject(text(api)))) {
                    set("available", info);
                } else {
                    apk.delete();
                    set("current", null);
                }
            } catch (IOException | JSONException e) {
                set("error", put(null, "step", "check"));
            }
        });
    }

    void download() {
        worker.execute(() -> {
            if (url == null || ready) return;
            set("downloading", put(info, "percent", 0));
            try {
                apk.getParentFile().mkdirs();
                if (apk.length() != size || !sha.equals(shaOf(apk))) fetch();
                ready = true;
                set("ready", info);
            } catch (Exception e) {
                apk.delete();
                set("error", put(info, "step", "download"));
            }
        });
    }

    void close() {
        worker.shutdownNow();
    }

    /** Czy w wydaniu jest nowsza gra. Wydanie bez gotowego APK traktujemy, jakby go jeszcze nie było. */
    private boolean find(JSONObject release) throws JSONException {
        url = null;
        Matcher tag = TAG.matcher(release.optString("tag_name"));
        if (!tag.matches()) return false;
        String version = tag.group().substring(1);
        if (!newer(version, own)) return false;
        JSONArray list = release.optJSONArray("assets");
        for (int i = 0; list != null && i < list.length(); i++) {
            JSONObject a = list.getJSONObject(i);
            Matcher digest = DIGEST.matcher(a.optString("digest"));
            String from = a.optString("browser_download_url");
            if (!a.optString("name").endsWith("-android.apk") || !"uploaded".equals(a.optString("state"))
                    || !digest.matches() || !from.startsWith(files)) continue;
            url = from;
            sha = digest.group(1);
            size = a.getLong("size");
            String notes = release.isNull("body") ? "" : release.optString("body");
            info = new JSONObject()
                    .put("version", version)
                    .put("size", size)
                    .put("notes", notes.substring(0, Math.min(notes.length(), 8000)))
                    .put("page", "https://github.com/" + REPO + "/releases/tag/v" + version);
            return true;
        }
        return false;
    }

    static boolean newer(String a, String b) {
        String[] x = a.split("\\.");
        String[] y = b.split("\\.");
        for (int i = 0; i < 3; i++) {
            int d = Integer.compare(Integer.parseInt(x[i]), Integer.parseInt(y[i]));
            if (d != 0) return d > 0;
        }
        return false;
    }

    private static HttpURLConnection open(String address) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(address).openConnection();
        c.setConnectTimeout(TIMEOUT_MS);
        c.setReadTimeout(TIMEOUT_MS);
        c.setUseCaches(false);
        int code = c.getResponseCode();
        if (code != HttpURLConnection.HTTP_OK) {
            c.disconnect();
            throw new IOException("HTTP " + code);
        }
        return c;
    }

    private static String text(String address) throws IOException {
        HttpURLConnection c = open(address);
        try (InputStream in = c.getInputStream()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            for (int n; (n = in.read(buffer)) > 0; ) out.write(buffer, 0, n);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        } finally {
            c.disconnect();
        }
    }

    private void fetch() throws Exception {
        MessageDigest hash = MessageDigest.getInstance("SHA-256");
        HttpURLConnection c = open(url);
        long done = 0;
        int shown = 0;
        try (InputStream in = new BufferedInputStream(c.getInputStream()); FileOutputStream out = new FileOutputStream(apk)) {
            byte[] buffer = new byte[65536];
            for (int n; (n = in.read(buffer)) > 0; ) {
                done += n;
                if (done > size) throw new IOException("plik większy niż w wydaniu");
                hash.update(buffer, 0, n);
                out.write(buffer, 0, n);
                int percent = (int) (done * 100 / size);
                if (percent != shown) set("downloading", put(info, "percent", shown = percent));
            }
        } finally {
            c.disconnect();
        }
        if (done != size || !sha.equals(hex(hash.digest()))) throw new IOException("plik uszkodzony po drodze");
    }

    private static String shaOf(File file) throws Exception {
        MessageDigest hash = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new FileInputStream(file)) {
            byte[] buffer = new byte[65536];
            for (int n; (n = in.read(buffer)) > 0; ) hash.update(buffer, 0, n);
        }
        return hex(hash.digest());
    }

    private static String hex(byte[] bytes) {
        StringBuilder out = new StringBuilder();
        for (byte b : bytes) out.append(Character.forDigit((b >> 4) & 15, 16)).append(Character.forDigit(b & 15, 16));
        return out.toString();
    }

    private static JSONObject put(JSONObject from, String key, Object value) {
        try {
            JSONObject o = from == null ? new JSONObject() : new JSONObject(from.toString());
            return o.put(key, value);
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    private void set(String phase, JSONObject more) {
        state = put(more, "phase", phase);
        listener.accept(state.toString());
    }
}
