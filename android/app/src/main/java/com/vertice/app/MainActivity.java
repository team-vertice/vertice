package com.vertice.app;

import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.view.Window;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import org.json.JSONException;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BackgroundCallPlugin.class);
        registerPlugin(LocalNotifyPlugin.class);
        registerPlugin(ScreenCapturePlugin.class);
        registerPlugin(AppUpdatePlugin.class);
        super.onCreate(savedInstanceState);

        // The app is dark: black system bars with light icons, including on
        // Android 15+ where the status bar background is drawn edge to edge.
        Window window = getWindow();
        window.setStatusBarColor(Color.BLACK);
        window.setNavigationBarColor(Color.BLACK);
        WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(window, window.getDecorView());
        controller.setAppearanceLightStatusBars(false);
        controller.setAppearanceLightNavigationBars(false);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (intent == null || getBridge() == null) return;
        String code = intent.getStringExtra("roomCode");
        if (code == null || code.isEmpty()) return;
        try {
            JSONObject data = new JSONObject();
            data.put("codigo", code);
            getBridge().triggerWindowJSEvent("vertice:abrir-sala", data.toString());
        } catch (JSONException ignored) {
            // The room code is a plain string; this should not happen.
        }
    }
}
