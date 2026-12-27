package com.cybertank.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ContentValues;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/**
 * Hosts the bundled tank page (assets/cyber-tank.html) in a full-screen WebView.
 *
 * The page is the same build the desktop shell uses. The shell-specific parts are:
 * the user-agent tag, which lets the page hide its browser-only fullscreen button;
 * the back button, which asks the page to close whatever panel is open before leaving;
 * and CTHost.saveImage, which writes a 留影 picture into the phone's album (no permission
 * is needed: on Android 10+ it goes through MediaStore, below that into the app's own
 * pictures folder).
 */
public class MainActivity extends Activity {
    private static final String ALBUM = "CyberTank";
    private WebView web;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN, WindowManager.LayoutParams.FLAG_FULLSCREEN);

        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#03050c"));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);              // the save file lives in localStorage
        s.setUseWideViewPort(true);                // honour the page's viewport meta tag
        s.setLoadWithOverviewMode(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);                        // ignore the system font scale
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUserAgentString(s.getUserAgentString() + " CyberTankApp/1.0");

        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient());
        web.addJavascriptInterface(new SaveBridge(), "CTHost");
        web.loadUrl("file:///android_asset/cyber-tank.html");
        setContentView(web);
    }

    /** Called from the page as window.CTHost.saveImage(dataUrl); returns "ok", "app" or "fail". */
    public class SaveBridge {
        @JavascriptInterface
        public String saveImage(String dataUrl) {
            try {
                if (dataUrl == null) return "fail";
                int comma = dataUrl.indexOf(',');
                String b64 = comma >= 0 ? dataUrl.substring(comma + 1) : dataUrl;
                byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
                if (bytes == null || bytes.length == 0) return "fail";
                String name = "cybertank-" + System.currentTimeMillis() + ".png";
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.Images.Media.DISPLAY_NAME, name);
                    v.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
                    v.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/" + ALBUM);
                    v.put(MediaStore.Images.Media.IS_PENDING, 1);
                    Uri uri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
                    if (uri == null) return "fail";
                    OutputStream os = null;
                    try {
                        os = getContentResolver().openOutputStream(uri);
                        if (os == null) { getContentResolver().delete(uri, null, null); return "fail"; }
                        os.write(bytes);
                        os.flush();
                    } finally {
                        if (os != null) try { os.close(); } catch (Exception e) { /* ignore */ }
                    }
                    ContentValues done = new ContentValues();
                    done.put(MediaStore.Images.Media.IS_PENDING, 0);
                    getContentResolver().update(uri, done, null, null);
                    return "ok";
                }
                File dir = new File(getExternalFilesDir(Environment.DIRECTORY_PICTURES), ALBUM);
                if (!dir.exists() && !dir.mkdirs()) return "fail";
                File f = new File(dir, name);
                FileOutputStream fos = new FileOutputStream(f);
                try { fos.write(bytes); fos.flush(); } finally { try { fos.close(); } catch (Exception e) { /* ignore */ } }
                return "app";
            } catch (Throwable t) {
                return "fail";
            }
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (web != null) web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onDestroy() {
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (web == null) { finish(); return; }
        web.evaluateJavascript(
                "(function(){try{return window.__tankBack?window.__tankBack():false;}catch(e){return false;}})()",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if (!"true".equals(value)) finish();     // nothing left to close: leave
                    }
                });
    }
}
