package com.vertice.app;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.SystemClock;
import android.util.Base64;
import android.util.DisplayMetrics;
import android.view.WindowManager;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;

/**
 * Android screen capture for the web client.
 *
 * The WebView has no getDisplayMedia. MediaProjection captures the screen,
 * turns frames into JPEG and sends them to the client, which draws them on a
 * canvas and exposes the result as a regular MediaStream track to WebRTC.
 */
@CapacitorPlugin(name = "ScreenCapture")
public class ScreenCapturePlugin extends Plugin {

    private static final int MAX_DIMENSION = 1280;
    private static final int TARGET_FPS = 12;
    private static final int JPEG_QUALITY = 68;

    private MediaProjection projection;
    private MediaProjection.Callback projectionCallback;
    private VirtualDisplay display;
    private ImageReader reader;
    private HandlerThread captureThread;
    private Handler captureHandler;
    private Bitmap frameBitmap;
    private volatile boolean capturing;
    private boolean askingPermission;
    private long lastFrameAt;
    private int captureWidth;
    private int captureHeight;
    private int captureDensity;

    @PluginMethod
    public void start(PluginCall call) {
        if (capturing) {
            JSObject result = new JSObject();
            result.put("active", true);
            result.put("width", captureWidth);
            result.put("height", captureHeight);
            result.put("fps", TARGET_FPS);
            call.resolve(result);
            return;
        }
        if (askingPermission) {
            call.reject("The screen capture permission dialog is already open.");
            return;
        }
        MediaProjectionManager manager = (MediaProjectionManager) getContext()
            .getSystemService(Context.MEDIA_PROJECTION_SERVICE);
        if (manager == null) {
            call.reject("MediaProjection is not available.");
            return;
        }
        askingPermission = true;
        startActivityForResult(
            call,
            manager.createScreenCaptureIntent(),
            "captureResult"
        );
    }

    @ActivityCallback
    private void captureResult(PluginCall call, ActivityResult result) {
        askingPermission = false;
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            JSObject cancelled = new JSObject();
            cancelled.put("active", false);
            cancelled.put("cancelled", true);
            call.resolve(cancelled);
            return;
        }

        final int resultCode = result.getResultCode();
        final Intent data = result.getData();
        // getMediaProjection() checks that the mediaProjection foreground
        // service is already running, so wait for startForeground() first.
        ScreenCaptureService.start(
            getContext(),
            () -> beginProjection(call, resultCode, data)
        );
    }

    private void beginProjection(PluginCall call, int resultCode, Intent data) {
        try {
            MediaProjectionManager manager = (MediaProjectionManager) getContext()
                .getSystemService(Context.MEDIA_PROJECTION_SERVICE);
            if (manager == null) throw new IllegalStateException("MediaProjection unavailable");
            projection = manager.getMediaProjection(resultCode, data);
            if (projection == null) throw new IllegalStateException("No screen capture projection");

            configureSize();
            startCaptureThread();
            projectionCallback = new MediaProjection.Callback() {
                @Override
                public void onStop() {
                    Activity activity = getActivity();
                    if (activity != null) {
                        activity.runOnUiThread(() -> stopCapture(true));
                    } else {
                        stopCapture(true);
                    }
                }
            };
            projection.registerCallback(projectionCallback, captureHandler);
            reader = ImageReader.newInstance(
                captureWidth,
                captureHeight,
                PixelFormat.RGBA_8888,
                2
            );
            frameBitmap = Bitmap.createBitmap(
                captureWidth,
                captureHeight,
                Bitmap.Config.ARGB_8888
            );
            reader.setOnImageAvailableListener(this::onImageAvailable, captureHandler);
            display = projection.createVirtualDisplay(
                "VerticeScreen",
                captureWidth,
                captureHeight,
                captureDensity,
                DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
                reader.getSurface(),
                null,
                captureHandler
            );
            capturing = true;
            lastFrameAt = 0;

            JSObject started = new JSObject();
            started.put("active", true);
            started.put("width", captureWidth);
            started.put("height", captureHeight);
            started.put("fps", TARGET_FPS);
            call.resolve(started);
        } catch (Exception error) {
            stopCapture(false);
            call.reject("Could not start screen capture: " + error.getMessage(), error);
        }
    }

    private void configureSize() {
        WindowManager windowManager = (WindowManager) getContext()
            .getSystemService(Context.WINDOW_SERVICE);
        int screenWidth;
        int screenHeight;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            android.graphics.Rect bounds = windowManager
                .getCurrentWindowMetrics()
                .getBounds();
            screenWidth = bounds.width();
            screenHeight = bounds.height();
            captureDensity = getContext().getResources().getDisplayMetrics().densityDpi;
        } else {
            DisplayMetrics metrics = new DisplayMetrics();
            windowManager.getDefaultDisplay().getRealMetrics(metrics);
            screenWidth = metrics.widthPixels;
            screenHeight = metrics.heightPixels;
            captureDensity = metrics.densityDpi;
        }
        float scale = Math.min(
            1f,
            Math.min(MAX_DIMENSION / (float) screenWidth, MAX_DIMENSION / (float) screenHeight)
        );
        captureWidth = Math.max(2, ((int) (screenWidth * scale)) & ~1);
        captureHeight = Math.max(2, ((int) (screenHeight * scale)) & ~1);
    }

    private void startCaptureThread() {
        captureThread = new HandlerThread("VerticeScreenCapture");
        captureThread.start();
        captureHandler = new Handler(captureThread.getLooper());
    }

    private void onImageAvailable(ImageReader source) {
        Image image = null;
        try {
            image = source.acquireLatestImage();
            if (image == null || !capturing) return;
            long now = SystemClock.elapsedRealtime();
            if (now - lastFrameAt < 1000L / TARGET_FPS) return;
            lastFrameAt = now;

            Image.Plane plane = image.getPlanes()[0];
            ByteBuffer buffer = plane.getBuffer();
            int rowStride = plane.getRowStride();
            int pixelStride = plane.getPixelStride();
            int rowBytes = captureWidth * pixelStride;

            Bitmap bitmap = frameBitmap;
            if (bitmap == null) return;
            if (rowStride == rowBytes) {
                buffer.rewind();
                bitmap.copyPixelsFromBuffer(buffer);
            } else {
                copyPaddedRows(buffer, rowStride, pixelStride, bitmap);
            }

            ByteArrayOutputStream output = new ByteArrayOutputStream();
            bitmap.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, output);
            String encoded = Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP);
            JSObject frame = new JSObject();
            frame.put("data", encoded);
            frame.put("width", captureWidth);
            frame.put("height", captureHeight);

            Activity activity = getActivity();
            if (activity != null) {
                activity.runOnUiThread(() -> notifyListeners("frame", frame));
            } else {
                notifyListeners("frame", frame);
            }
        } catch (Exception error) {
            // A dropped frame must not stop the capture.
        } finally {
            if (image != null) image.close();
        }
    }

    private void copyPaddedRows(
        ByteBuffer buffer,
        int rowStride,
        int pixelStride,
        Bitmap bitmap
    ) {
        int[] pixels = new int[captureWidth * captureHeight];
        for (int y = 0; y < captureHeight; y += 1) {
            buffer.position(y * rowStride);
            for (int x = 0; x < captureWidth; x += 1) {
                int r = buffer.get() & 0xFF;
                int g = buffer.get() & 0xFF;
                int b = buffer.get() & 0xFF;
                int a = buffer.get() & 0xFF;
                pixels[y * captureWidth + x] =
                    (a << 24) | (r << 16) | (g << 8) | b;
                if (pixelStride > 4) {
                    buffer.position(buffer.position() + pixelStride - 4);
                }
            }
        }
        bitmap.setPixels(pixels, 0, captureWidth, 0, 0, captureWidth, captureHeight);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        stopCapture(false);
        JSObject result = new JSObject();
        result.put("active", false);
        call.resolve(result);
    }

    private void stopCapture(boolean notify) {
        capturing = false;

        if (reader != null) {
            try {
                reader.setOnImageAvailableListener(null, null);
            } catch (Exception ignored) {
                // The reader can already be closed.
            }
            reader.close();
            reader = null;
        }
        if (display != null) {
            display.release();
            display = null;
        }
        if (projection != null) {
            if (projectionCallback != null) {
                try {
                    projection.unregisterCallback(projectionCallback);
                } catch (Exception ignored) {
                    // Projection may already be stopped.
                }
                projectionCallback = null;
            }
            projection.stop();
            projection = null;
        }
        if (frameBitmap != null) {
            frameBitmap.recycle();
            frameBitmap = null;
        }
        if (captureThread != null) {
            captureThread.quitSafely();
            captureThread = null;
            captureHandler = null;
        }
        ScreenCaptureService.stop(getContext());
        if (notify) notifyListeners("stopped", new JSObject());
    }

    @Override
    protected void handleOnDestroy() {
        stopCapture(false);
        super.handleOnDestroy();
    }
}
