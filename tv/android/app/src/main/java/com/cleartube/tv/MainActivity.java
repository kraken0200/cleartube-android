package com.cleartube.tv;

import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ClearTubeUpdater.class);
        super.onCreate(savedInstanceState);
        // Intercept hardware Back on Google TV / Firestick remotes (Android 6–15 + Fire OS)
        // so Back steps back through menus / returns to Home and only exits on double-press!
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (bridge != null && bridge.getWebView() != null) {
                    bridge.getWebView().post(() ->
                        bridge.getWebView().evaluateJavascript(
                            "if (window.__ctOnBack) { window.__ctOnBack(); }", null
                        )
                    );
                } else {
                    finish();
                }
            }
        });
    }
}
