package com.vertice.app;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Delivers a new APK from the server's admin catalogue.
 *
 * Android never installs silently: the plugin downloads and verifies the APK,
 * then opens the system installer. On Android 8+ the person must also allow
 * installs from this app once.
 */
@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin {

    private static final String UPDATE_FILE = "vertice-update.apk";
    private final AtomicBoolean downloading = new AtomicBoolean(false);

    @PluginMethod
    public void info(PluginCall call) {
        try {
            PackageInfo info = getContext()
                .getPackageManager()
                .getPackageInfo(getContext().getPackageName(), 0);
            JSObject result = new JSObject();
            result.put("versionName", info.versionName);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                result.put("versionCode", info.getLongVersionCode());
            } else {
                result.put("versionCode", info.versionCode);
            }
            result.put("canInstall", canInstall());
            call.resolve(result);
        } catch (PackageManager.NameNotFoundException error) {
            call.reject("Could not read the app version.", error);
        }
    }

    @PluginMethod
    public void install(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.isEmpty()) {
            call.reject("Missing APK URL.");
            return;
        }
        if (!downloading.compareAndSet(false, true)) {
            call.reject("An update download is already running.");
            return;
        }
        String sha512 = call.getString("sha512");
        String sha256 = call.getString("sha256");
        new Thread(
            () -> {
                try {
                    File apk = new File(getContext().getCacheDir(), UPDATE_FILE);
                    if (!validFile(apk, sha512, sha256))
                        download(url, apk, sha512, sha256);
                    installApk(call, apk);
                } catch (Exception error) {
                    reject(call, "Could not update: " + error.getMessage(), error);
                } finally {
                    downloading.set(false);
                }
            },
            "VerticeAppUpdate"
        ).start();
    }

    @PluginMethod
    public void openInstallSettings(PluginCall call) {
        openInstallPermission();
        call.resolve();
    }

    private boolean canInstall() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true;
        return getContext().getPackageManager().canRequestPackageInstalls();
    }

    private void openInstallPermission() {
        Intent intent;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            intent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName())
            );
        } else {
            intent = new Intent(Settings.ACTION_SECURITY_SETTINGS);
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(intent);
        } catch (Exception ignored) {
            Intent fallback = new Intent(Settings.ACTION_APPLICATION_SETTINGS);
            fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(fallback);
        }
    }

    private void download(
        String endereco,
        File destination,
        String sha512,
        String sha256
    ) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) new URL(endereco).openConnection();
        connection.setConnectTimeout(30_000);
        connection.setReadTimeout(60_000);
        connection.setInstanceFollowRedirects(true);
        connection.setRequestProperty("User-Agent", "Vertice-Android");
        int status = connection.getResponseCode();
        if (status != HttpURLConnection.HTTP_OK) {
            throw new IOException("HTTP " + status);
        }
        long total = connection.getContentLengthLong();
        MessageDigest digest512 = MessageDigest.getInstance("SHA-512");
        MessageDigest digest256 = MessageDigest.getInstance("SHA-256");
        if (destination.exists() && !destination.delete()) {
            throw new IOException("Could not replace the previous APK.");
        }

        try (
            InputStream input = connection.getInputStream();
            FileOutputStream output = new FileOutputStream(destination)
        ) {
            byte[] buffer = new byte[16 * 1024];
            long read = 0;
            int lastPercent = -2;
            int count;
            while ((count = input.read(buffer)) != -1) {
                output.write(buffer, 0, count);
                digest512.update(buffer, 0, count);
                digest256.update(buffer, 0, count);
                read += count;
                if (total > 0) {
                    int percent = (int) Math.min(100, (read * 100) / total);
                    if (percent != lastPercent) {
                        lastPercent = percent;
                        emitProgress(percent);
                    }
                }
            }
        } finally {
            connection.disconnect();
        }

        String actual512 = Base64.encodeToString(digest512.digest(), Base64.NO_WRAP);
        String actual256 = toHex(digest256.digest());
        if (sha512 != null && !sha512.isEmpty() && !sha512.equals(actual512)) {
            destination.delete();
            throw new IOException("The APK SHA-512 does not match.");
        }
        if (sha256 != null && !sha256.isEmpty() && !sha256.equalsIgnoreCase(actual256)) {
            destination.delete();
            throw new IOException("The APK SHA-256 does not match.");
        }
        emitProgress(100);
    }

    private boolean validFile(File file, String sha512, String sha256) {
        if (!file.exists() || file.length() == 0) return false;
        if ((sha512 == null || sha512.isEmpty()) && (sha256 == null || sha256.isEmpty()))
            return true;
        try (InputStream input = new FileInputStream(file)) {
            MessageDigest digest512 = MessageDigest.getInstance("SHA-512");
            MessageDigest digest256 = MessageDigest.getInstance("SHA-256");
            byte[] buffer = new byte[16 * 1024];
            int count;
            while ((count = input.read(buffer)) != -1) {
                digest512.update(buffer, 0, count);
                digest256.update(buffer, 0, count);
            }
            if (sha512 != null && !sha512.isEmpty()) {
                String actual = Base64.encodeToString(digest512.digest(), Base64.NO_WRAP);
                if (!sha512.equals(actual)) return false;
            }
            if (sha256 != null && !sha256.isEmpty()) {
                String actual = toHex(digest256.digest());
                if (!sha256.equalsIgnoreCase(actual)) return false;
            }
            return true;
        } catch (Exception error) {
            return false;
        }
    }

    private static String toHex(byte[] bytes) {
        StringBuilder text = new StringBuilder(bytes.length * 2);
        for (byte value : bytes) text.append(String.format("%02x", value & 0xff));
        return text.toString();
    }

    private void installApk(PluginCall call, File apk) {
        executarNaPrincipal(
            () -> {
                if (
                    Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                    !canInstall()
                ) {
                    openInstallPermission();
                    JSObject result = new JSObject();
                    result.put("needsPermission", true);
                    result.put("ready", false);
                    call.resolve(result);
                    return;
                }
                Uri uri = FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".fileprovider",
                    apk
                );
                Intent intent = new Intent(Intent.ACTION_VIEW);
                intent.setDataAndType(uri, "application/vnd.android.package-archive");
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
                JSObject result = new JSObject();
                result.put("ready", true);
                result.put("needsPermission", false);
                call.resolve(result);
            }
        );
    }

    private void executarNaPrincipal(Runnable action) {
        if (getBridge() != null) {
            getBridge().executeOnMainThread(action);
        } else {
            action.run();
        }
    }

    private void emitProgress(int percent) {
        JSObject progress = new JSObject();
        progress.put("percentual", percent);
        if (getBridge() != null) {
            getBridge().executeOnMainThread(() -> notifyListeners("progress", progress));
        }
    }

    private void resolve(PluginCall call, JSObject result) {
        if (getBridge() != null) {
            getBridge().executeOnMainThread(() -> call.resolve(result));
        } else {
            call.resolve(result);
        }
    }

    private void reject(PluginCall call, String message, Exception error) {
        if (getBridge() != null) {
            getBridge().executeOnMainThread(() -> call.reject(message, error));
        } else {
            call.reject(message, error);
        }
    }
}
