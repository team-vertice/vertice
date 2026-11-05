package com.vertice.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

/**
 * Keeps the process in the foreground while MediaProjection is active.
 *
 * Android 14+ requires a foreground service of type mediaProjection before the
 * projection starts. The projection itself stays in ScreenCapturePlugin; this
 * service only owns the ongoing notification and the process priority.
 */
public class ScreenCaptureService extends Service {

    private static final String CHANNEL_ID = "vertice_screen_capture";
    private static final int NOTIFICATION_ID = 9100;
    private static Runnable onStarted;

    /**
     * Starts the service and runs the callback only after startForeground()
     * succeeded. MediaProjection must not be obtained before that.
     */
    public static void start(Context context, Runnable callback) {
        onStarted = callback;
        ContextCompat.startForegroundService(
            context,
            new Intent(context, ScreenCaptureService.class)
        );
    }

    public static void start(Context context) {
        start(context, null);
    }

    public static void stop(Context context) {
        context.stopService(new Intent(context, ScreenCaptureService.class));
    }

    @Override
    public void onCreate() {
        super.onCreate();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                getString(R.string.screen_capture_channel),
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription(getString(R.string.screen_capture_channel));
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) manager.createNotificationChannel(channel);
        }
        startInForeground();
    }

    private Notification notification() {
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pending = PendingIntent.getActivity(
            this,
            0,
            open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(getString(R.string.screen_capture_title))
            .setContentText(getString(R.string.screen_capture_text))
            .setContentIntent(pending)
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build();
    }

    private void startInForeground() {
        Notification notification = notification();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
            );
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
        Runnable callback = onStarted;
        onStarted = null;
        if (callback != null) callback.run();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        startInForeground();
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        stopForeground(true);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
