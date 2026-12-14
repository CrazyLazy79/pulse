package news.pulse.app;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.Window;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

public class MainActivity extends Activity {
    private WebView web;
    private LocalServer server;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);

        Window window = getWindow();
        window.setStatusBarColor(Color.rgb(10, 12, 16));
        window.setNavigationBarColor(Color.rgb(10, 12, 16));

        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(10, 12, 16));

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);

        web.setWebViewClient(new WebViewClient() {
            private boolean local(Uri uri) {
                return "127.0.0.1".equals(uri.getHost());
            }

            private boolean openOutside(Uri uri) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {
                    // No browser installed. Keep the page where it is.
                }
                return true;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                return !local(uri) && openOutside(uri);
            }

        });

        setContentView(web);

        server = new LocalServer(this);
        new Thread(() -> {
            try {
                String url = server.start();
                runOnUiThread(() -> web.loadUrl(url));
            } catch (Exception error) {
                runOnUiThread(() -> web.loadData(
                    "<!doctype html><meta name=viewport content='width=device-width'>" +
                    "<body style='background:#0a0c10;color:#f4f5f7;font:16px system-ui;padding:32px'>" +
                    "<h1>Pulse could not start</h1><p>The bundled reader did not open.</p></body>",
                    "text/html", "utf-8"));
            }
        }, "pulse-start").start();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (server != null) server.stop();
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
