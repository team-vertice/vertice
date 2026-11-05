package com.vertice.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.concurrent.atomic.AtomicInteger;

/** System notifications for messages and mentions, instead of Web Notifications. */
@CapacitorPlugin(
    name = "LocalNotify",
    permissions = {
        @Permission(
            alias = "notifications",
            strings = { Manifest.permission.POST_NOTIFICATIONS }
        ),
    }
)
public class LocalNotifyPlugin extends Plugin {

    private static final String CHANNEL_SOUND = "vertice_messages";
    private static final String CHANNEL_SILENT = "vertice_messages_silent";
    private static final AtomicInteger NEXT_ID = new AtomicInteger(9000);

    @PluginMethod
    public void requestPermission(PluginCall call) {
        if (
            Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            getPermissionState("notifications") == PermissionState.GRANTED
        ) {
            resolvePermission(call);
            return;
        }
        requestPermissionForAlias("notifications", call, "notificationPermission");
    }

    @PermissionCallback
    private void notificationPermission(PluginCall call) {
        resolvePermission(call);
    }

    private void resolvePermission(PluginCall call) {
        JSObject result = new JSObject();
        result.put(
            "granted",
            Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            getPermissionState("notifications") == PermissionState.GRANTED
        );
        call.resolve(result);
    }

    private void createChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = getContext().getSystemService(NotificationManager.class);
        if (manager == null) return;
        NotificationChannel sound = new NotificationChannel(
            CHANNEL_SOUND,
            "Mensagens do Vértice",
            NotificationManager.IMPORTANCE_HIGH
        );
        sound.setDescription("Mensagens e menções nas salas");
        manager.createNotificationChannel(sound);
        NotificationChannel silent = new NotificationChannel(
            CHANNEL_SILENT,
            "Mensagens do Vértice (sem som)",
            NotificationManager.IMPORTANCE_DEFAULT
        );
        silent.setSound(null, null);
        manager.createNotificationChannel(silent);
    }

    @PluginMethod
    public void show(PluginCall call) {
        if (
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            getContext().checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            JSObject result = new JSObject();
            result.put("shown", false);
            call.resolve(result);
            return;
        }

        createChannels();
        String title = call.getString("titulo", "Vértice");
        String body = call.getString("corpo", "");
        String code = call.getString("codigoDaSala", "");
        boolean withSound = Boolean.TRUE.equals(call.getBoolean("som", true));
        String channel = withSound ? CHANNEL_SOUND : CHANNEL_SILENT;

        Intent open = new Intent(getContext(), MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (code != null && !code.isEmpty()) open.putExtra("roomCode", code);
        PendingIntent pending = PendingIntent.getActivity(
            getContext(),
            NEXT_ID.get(),
            open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification notification = new NotificationCompat.Builder(getContext(), channel)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setContentIntent(pending)
            .setAutoCancel(true)
            .setPriority(
                withSound ? NotificationCompat.PRIORITY_HIGH : NotificationCompat.PRIORITY_DEFAULT
            )
            .build();

        NotificationManagerCompat.from(getContext()).notify(NEXT_ID.incrementAndGet(), notification);
        JSObject result = new JSObject();
        result.put("shown", true);
        call.resolve(result);
    }
}
