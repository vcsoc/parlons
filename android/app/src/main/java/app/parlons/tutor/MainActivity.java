package app.parlons.tutor;

import android.os.Build;
import android.view.ViewGroup;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import androidx.appcompat.app.AlertDialog;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {
    @Override
    protected void load() {
        bridgeBuilder.addWebViewListener(new WebViewListener() {
            @Override
            public void onPageLoaded(WebView webView) {
                // Old APKs registered the PWA worker, which can still serve yesterday's index after an update.
                webView.evaluateJavascript("if (document.querySelector('script[src=\"/registerSW.js\"]') && navigator.serviceWorker) { navigator.serviceWorker.getRegistration().then(r => r?.unregister()).then(removed => { if (removed) location.reload(); }); }", null);
            }

            @Override
            public boolean onRenderProcessGone(WebView webView, RenderProcessGoneDetail detail) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    if (webView.getParent() instanceof ViewGroup) {
                        ((ViewGroup) webView.getParent()).removeView(webView);
                    }
                    webView.destroy();
                    if (!isFinishing() && !isDestroyed()) {
                        new AlertDialog.Builder(MainActivity.this)
                            .setTitle("Reload Parlons")
                            .setMessage("Android stopped the app's web view. If this happened while opening a model, try a smaller model or a connected provider in Settings.")
                            .setPositiveButton("Reload", (dialog, which) -> recreate())
                            .setNegativeButton("Close app", (dialog, which) -> finish())
                            .setCancelable(false)
                            .show();
                    }
                    return true;
                }
                return false;
            }
        });
        super.load();
    }
}
