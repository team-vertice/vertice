import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Capacitor shell for Android.
 *
 * The UI is the same web client. In production it loads the deployed server
 * (so signaling, HTTPS and updates keep working); for a local test, point
 * CAPACITOR_SERVER_URL at an HTTPS address or use `adb reverse`.
 */
const remote = process.env.CAPACITOR_SERVER_URL;

const config: CapacitorConfig = {
  appId: "com.devcesar.verticeapp",
  appName: "Vértice",
  webDir: "client/dist",
  // Normal mode: the client is bundled and VITE_SERVIDOR (baked by
  // scripts/capacitor-build.mjs) points to the Vértice server.
  // CAPACITOR_SERVER_URL is only a shortcut for testing: it loads that URL
  // directly instead of the bundled client.
  server: {
    ...(remote ? { url: remote, cleartext: remote.startsWith("http://") } : {}),
    androidScheme: "https",
  },
  android: {
    allowMixedContent: false,
    backgroundColor: "#101312",
  },
  plugins: {
    SystemBars: {
      // Dark background, light (white) status/navigation icons.
      style: "DARK",
    },
  },
};

export default config;
