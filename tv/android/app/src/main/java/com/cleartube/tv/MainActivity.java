package com.cleartube.tv;

import android.os.Bundle;
import android.view.WindowManager;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ClearTubeUpdater.class);
        super.onCreate(savedInstanceState);
        // Prevent Google TV / Onn & Firestick from falling asleep too fast while watching or browsing
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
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

    @Override
    public void onResume() {
        super.onResume();
        if (bridge != null && bridge.getWebView() != null) {
            bridge.getWebView().post(() ->
                bridge.getWebView().evaluateJavascript(
                    "if (window.__ctRefreshKeepAwake) { window.__ctRefreshKeepAwake(); }", null
                )
            );
        }
    }
}
