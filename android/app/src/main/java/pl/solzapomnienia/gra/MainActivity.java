package pl.solzapomnienia.gra;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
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
import android.widget.Toast;

import androidx.core.content.FileProvider;
import androidx.webkit.WebViewAssetLoader;

import java.io.File;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Powłoka Androida: jedna aktywność z WebView na cały ekran. Pliki gry leżą w zasobach aplikacji,
 * a WebView dostaje je spod stałego adresu https, dzięki czemu działa zapis (localStorage).
 * Z siecią łączą się tylko aktualizacje (Updater); sama strona gry ma ją zablokowaną.
 */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String HOME = "https://" + HOST + "/assets/www/index.html?mobile=1";
    /** Najstarszy silnik, na którym działa arkusz stylów gry. */
    private static final int MIN_WEBVIEW = 105;
    private static final int PICK_FILE = 1;
    private static final int SAVE_FILE = 2;
    private static final int ALLOW_INSTALL = 3;

    private FrameLayout frame;
    private WebView web;
    private WebViewAssetLoader assets;
    private ValueCallback<Uri[]> picking;
    private String saving;
    private Updater updater;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        Window window = getWindow();
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = window.getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(lp);
        }
        frame = new FrameLayout(this);
        frame.setBackgroundColor(getColor(R.color.night));
        setContentView(frame);
        hideBars();

        assets = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        int version = webViewVersion();
        if (version > 0 && version < MIN_WEBVIEW) {
            new AlertDialog.Builder(this)
                    .setMessage(getString(R.string.old_webview, version, MIN_WEBVIEW))
                    .setPositiveButton(R.string.ok, (d, w) -> finish())
                    .setOnCancelListener(d -> finish())
                    .show();
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, this::back);
        }
        updater = new Updater(ownVersion(), Updater.API, Updater.FILES, new File(getCacheDir(), "aktualizacja/gra.apk"),
                news -> runOnUiThread(() -> {
                    if (web != null) web.evaluateJavascript("window.solUpdate && window.solUpdate(" + news + ")", null);
                }));
        openGame();
    }

    private String ownVersion() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (PackageManager.NameNotFoundException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Pobrany APK oddajemy systemowi; on pyta gracza o zgodę i sprawdza, czy podpis jest ten sam. */
    private void installUpdate() {
        if (!updater.isReady()) return;
        try {
            if (!getPackageManager().canRequestPackageInstalls()) {
                toast(R.string.allow_install);
                startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getPackageName())), ALLOW_INSTALL);
                return;
            }
            Uri apk = FileProvider.getUriForFile(this, getPackageName() + ".pliki", updater.file());
            startActivity(new Intent(Intent.ACTION_VIEW)
                    .setDataAndType(apk, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
        } catch (ActivityNotFoundException e) {
            toast(R.string.install_failed);
        }
    }

    private static int webViewVersion() {
        PackageInfo info = WebView.getCurrentWebViewPackage();
        if (info == null || info.versionName == null) return 0;
        try {
            return Integer.parseInt(info.versionName.split("\\.")[0]);
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void openGame() {
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.night));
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
        s.setAllowContentAccess(true); // pliki wybrane przez gracza (zapis, muzyka do radia)
        s.setBlockNetworkLoads(true); // pliki gry idą z zasobów, reszta sieci stronie niepotrzebna
        s.setSupportZoom(false);
        s.setTextZoom(100);

        web.addJavascriptInterface(new Bridge(), "SolAndroid");
        web.addJavascriptInterface(new UpdateBridge(), "SolUpdate");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return assets.shouldInterceptRequest(r.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri url = r.getUrl();
                if (HOST.equals(url.getHost())) return false;
                if ("https".equals(url.getScheme())) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, url));
                    } catch (ActivityNotFoundException ignored) {
                        // brak przeglądarki
                    }
                }
                return true;
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detail) {
                // zwykle brak pamięci: zamiast zamykać aplikację, gra wstaje od ostatniego zapisu
                frame.removeView(v);
                v.destroy();
                web = null;
                if (isFinishing() || isDestroyed()) return true;
                new AlertDialog.Builder(MainActivity.this)
                        .setMessage(R.string.crashed)
                        .setCancelable(false)
                        .setPositiveButton(R.string.ok, (d, w) -> openGame())
                        .show();
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams params) {
                if (picking != null) picking.onReceiveValue(null);
                picking = done;
                Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType(audio(params) ? "audio/*" : "*/*")
                        .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                try {
                    startActivityForResult(pick, PICK_FILE);
                } catch (ActivityNotFoundException e) {
                    picking = null;
                    return false;
                }
                return true;
            }
        });
        frame.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        web.loadUrl(HOME);
        web.requestFocus();
    }

    private static boolean audio(WebChromeClient.FileChooserParams params) {
        for (String type : params.getAcceptTypes()) if (type.startsWith("audio/")) return true;
        return false;
    }

    /** Wywołania ze strony (src/mobile/device.ts); przychodzą z wątku WebView. */
    private final class Bridge {
        @JavascriptInterface
        public void saveFile(String name, String text) {
            runOnUiThread(() -> {
                saving = text;
                Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/json")
                        .putExtra(Intent.EXTRA_TITLE, name);
                try {
                    startActivityForResult(create, SAVE_FILE);
                } catch (ActivityNotFoundException e) {
                    toast(R.string.save_failed);
                }
            });
        }

        @JavascriptInterface
        public void exitApp() {
            runOnUiThread(MainActivity.this::finish);
        }

        /** Wybór gracza z menu telefonu: `pion`, `poziom` albo `auto` (czujnik i blokada obrotu). */
        @JavascriptInterface
        public void setOrientation(String mode) {
            int turn = "pion".equals(mode) ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
                    : "poziom".equals(mode) ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                    : ActivityInfo.SCREEN_ORIENTATION_FULL_USER;
            runOnUiThread(() -> setRequestedOrientation(turn));
        }
    }

    /** Aktualizacje dla src/ui/UpdateController.ts; ten sam zestaw metod daje desktop/preload.cjs. */
    private final class UpdateBridge {
        @JavascriptInterface
        public String version() {
            return ownVersion();
        }

        @JavascriptInterface
        public void check() {
            updater.check();
        }

        @JavascriptInterface
        public void download() {
            updater.download();
        }

        @JavascriptInterface
        public void install() {
            runOnUiThread(MainActivity.this::installUpdate);
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == ALLOW_INSTALL) {
            if (getPackageManager().canRequestPackageInstalls()) installUpdate();
            return;
        }
        if (request == PICK_FILE && picking != null) {
            picking.onReceiveValue(result == RESULT_OK ? chosen(data) : null);
            picking = null;
        } else if (request == SAVE_FILE && saving != null) {
            String text = saving;
            saving = null;
            if (result != RESULT_OK || data == null || data.getData() == null) return;
            try (OutputStream out = getContentResolver().openOutputStream(data.getData(), "wt")) {
                out.write(text.getBytes(StandardCharsets.UTF_8));
                toast(R.string.saved);
            } catch (Exception e) {
                toast(R.string.save_failed);
            }
        }
    }

    private static Uri[] chosen(Intent data) {
        if (data == null) return null;
        if (data.getClipData() != null) {
            Uri[] all = new Uri[data.getClipData().getItemCount()];
            for (int i = 0; i < all.length; i++) all[i] = data.getClipData().getItemAt(i).getUri();
            return all;
        }
        return data.getData() == null ? null : new Uri[]{data.getData()};
    }

    private void toast(int text) {
        Toast.makeText(this, text, Toast.LENGTH_SHORT).show();
    }

    /** „Wstecz” obsługuje gra: zamyka okna, otwiera menu, a na ekranie tytułowym wychodzi. */
    private void back() {
        if (web == null) {
            finish();
            return;
        }
        web.evaluateJavascript("window.solBack ? (window.solBack(), 1) : 0", r -> {
            if (!"1".equals(r)) finish(); // gra jeszcze się wczytuje
        });
    }

    @Override
    @SuppressLint("GestureBackNavigation")
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        back();
    }

    @SuppressWarnings("deprecation")
    private void hideBars() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController c = getWindow().getInsetsController();
            if (c == null) return;
            c.hide(WindowInsets.Type.systemBars());
            c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) hideBars();
    }

    @Override
    protected void onPause() {
        // strona dostaje visibilitychange, zapisuje stan i ucisza dźwięk
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
        hideBars();
    }

    @Override
    protected void onDestroy() {
        if (updater != null) updater.close();
        if (web != null) {
            frame.removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
