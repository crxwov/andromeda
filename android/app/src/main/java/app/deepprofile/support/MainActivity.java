package app.deepprofile.support;

import android.graphics.Color;
import android.os.Bundle;
import android.view.Window;
import android.view.WindowManager;
import androidx.activity.EdgeToEdge;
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
    }
}
