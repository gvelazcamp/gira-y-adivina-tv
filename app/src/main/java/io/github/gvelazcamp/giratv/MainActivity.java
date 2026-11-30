package io.github.gvelazcamp.giratv;

import android.app.Activity;
import android.app.AlertDialog;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.annotation.SuppressLint;
import android.window.OnBackInvokedDispatcher;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

/** TV screen only. Players send answers from their phones. No Javascript bridge. */
public final class MainActivity extends Activity {
    private WebView web;
    private boolean errorVisible;
    private String gameUrl = BuildConfig.GAME_URL;
    private String gameName = "Sala TV";
    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::showExitDialog);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        showMenu();
    }
    /** Menú de juegos: Girá y Adiviná o Apagón (prueba). Se navega con el mando. */
    private void showMenu() {
        if (web != null) { web.destroy(); web = null; }
        errorVisible = false;
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(android.view.Gravity.CENTER);
        box.setPadding(64,48,64,48);
        box.setBackgroundColor(Color.rgb(22,11,36));
        TextView title = new TextView(this);
        title.setText("¿A qué jugamos?");
        title.setTextColor(Color.WHITE); title.setTextSize(34);
        title.setGravity(android.view.Gravity.CENTER);
        box.addView(title);
        Button gira = menuButton("Girá y Adiviná", Color.rgb(245,179,1), Color.rgb(22,11,36));
        gira.setOnClickListener(v -> { gameUrl = BuildConfig.GAME_URL; gameName = "Sala TV"; openGame(); });
        box.addView(gira);
        Button apagon = menuButton("Apagón (prueba)", Color.rgb(150,80,255), Color.WHITE);
        apagon.setOnClickListener(v -> { gameUrl = BuildConfig.APAGON_URL; gameName = "Apagón"; openGame(); });
        box.addView(apagon);
        setContentView(box);
        gira.requestFocus();
    }
    private Button menuButton(String text, int bg, int fg) {
        Button b = new Button(this);
        b.setText(text); b.setTextSize(26); b.setAllCaps(false);
        b.setTextColor(fg); b.setBackgroundColor(bg);
        b.setFocusable(true);
        b.setOnFocusChangeListener((v, has) -> { v.setScaleX(has ? 1.08f : 1f); v.setScaleY(has ? 1.08f : 1f); v.setAlpha(has ? 1f : .7f); });
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(720, 130);
        lp.topMargin = 36;
        b.setLayoutParams(lp);
        return b;
    }
    private void openGame() {
        if (web != null) { web.destroy(); web = null; }
        errorVisible = false;
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(22,11,36));
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !allowed(request.getUrl());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return !allowed(Uri.parse(url));
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) showError();
            }
            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request,
                    android.webkit.WebResourceResponse response) {
                if (request.isForMainFrame()) showError();
            }
            @Override public void onPageFinished(WebView view, String url) { view.requestFocus(); }
        });
        setContentView(web);
        web.requestFocus();
        web.loadUrl(gameUrl);
    }
    private boolean allowed(Uri uri) {
        Uri game = Uri.parse(BuildConfig.GAME_URL);
        String path = uri.getPath();
        return "https".equals(uri.getScheme()) && game.getHost().equals(uri.getHost())
            && path != null && (path.startsWith("/gira-y-adivina-rioplatense/") || path.startsWith("/gira-y-adivina-tv/apagon/"));
    }
    private void showError() {
        if (errorVisible || isFinishing()) return;
        errorVisible = true;
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(64,64,64,64);
        box.setBackgroundColor(Color.rgb(22,11,36));
        TextView message = new TextView(this);
        message.setText("No pudimos abrir " + gameName + ". Revisá la conexión a internet y volvé a intentar.");
        message.setTextColor(Color.WHITE); message.setTextSize(24);
        box.addView(message);
        Button retry = new Button(this); retry.setText("Volver a intentar");
        retry.setOnClickListener(v -> openGame()); box.addView(retry);
        Button menu = new Button(this); menu.setText("Menú de juegos");
        menu.setOnClickListener(v -> showMenu()); box.addView(menu);
        Button exit = new Button(this); exit.setText("Salir");
        exit.setOnClickListener(v -> finish()); box.addView(exit);
        setContentView(box); retry.requestFocus();
    }
    @Override public boolean dispatchKeyEvent(KeyEvent event) {
        if (!errorVisible && web != null) {
            String direction = switch (event.getKeyCode()) {
                case KeyEvent.KEYCODE_DPAD_UP -> "up";
                case KeyEvent.KEYCODE_DPAD_DOWN -> "down";
                case KeyEvent.KEYCODE_DPAD_LEFT -> "left";
                case KeyEvent.KEYCODE_DPAD_RIGHT -> "right";
                case KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER -> "select";
                default -> null;
            };
            if (direction != null) {
                if (event.getAction() == KeyEvent.ACTION_DOWN)
                    web.evaluateJavascript("window.gyaTVRemote && window.gyaTVRemote('" + direction + "')", null);
                return true;
            }
        }
        return super.dispatchKeyEvent(event);
    }
    // API 23-32 fallback; newer Android uses the callback registered in onCreate.
    @SuppressLint("GestureBackNavigation")
    @Override public void onBackPressed() { showExitDialog(); }
    private void showExitDialog() {
        if (web == null && !errorVisible) { finish(); return; }
        new AlertDialog.Builder(this).setTitle(gameName)
            .setMessage("Salir cerrará la sala y la partida actual.")
            .setPositiveButton("Seguir jugando", (d,w) -> { if(web != null) web.requestFocus(); })
            .setNeutralButton("Menú de juegos", (d,w) -> showMenu())
            .setNegativeButton("Salir", (d,w) -> finish()).show();
    }
    @Override protected void onPause() { super.onPause(); if(web != null) web.onPause(); }
    @Override protected void onResume() { super.onResume(); if(web != null) web.onResume(); }
    @Override protected void onDestroy() { if(web != null) { web.destroy(); web = null; } super.onDestroy(); }
}
