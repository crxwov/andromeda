package app.deepprofile.support;

import android.graphics.Color;
import android.os.Bundle;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Register hardware-backed security bridge before initializing the Capacitor bridge
        registerPlugin(AndromedaSecurePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        Window window = getWindow();
        if (window != null) {
            // Protect private diary, AI, and DUO screens from task-switcher previews & screenshots by default
            window.addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            window.getDecorView().setBackgroundColor(Color.parseColor("#050507"));
        }
        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.getWebView().setBackgroundColor(Color.parseColor("#050507"));
        }

        // Predictive-back / Android 13-17 compatible Back handling:
        // let active JS overlays/tabs consume Back first, then WebView history, then system exit.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = bridge != null ? bridge.getWebView() : null;
                if (webView == null) {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                    setEnabled(true);
                    return;
                }
                webView.evaluateJavascript(
                        "(function(){var e=new CustomEvent('backbutton',{cancelable:true});document.dispatchEvent(e);return e.defaultPrevented;})()",
                        result -> {
                            if ("true".equals(result)) {
                                return;
                            }
                            if (webView.canGoBack()) {
                                webView.goBack();
                                return;
                            }
                            setEnabled(false);
                            getOnBackPressedDispatcher().onBackPressed();
                            setEnabled(true);
                        }
                );
            }
        });
    }
}
