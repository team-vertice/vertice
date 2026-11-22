package com.vertice.app;

import android.Manifest;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** Keeps the call process alive while the app is in the background. */
@CapacitorPlugin(
    name = "BackgroundCall",
    permissions = {
        @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO }),
    }
)
public class BackgroundCallPlugin extends Plugin {

    @PluginMethod
    public void start(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "microphonePermission");
            return;
        }
        startService(call);
    }

    @PermissionCallback
    private void microphonePermission(PluginCall call) {
        startService(call);
    }

    private void startService(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getActivity().requestPermissions(
                new String[] { Manifest.permission.POST_NOTIFICATIONS },
                7801
            );
        }
        BackgroundCallService.start(getContext());
        JSObject result = new JSObject();
        result.put("active", true);
        call.resolve(result);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        BackgroundCallService.stop(getContext());
        JSObject result = new JSObject();
        result.put("active", false);
        call.resolve(result);
    }
}
