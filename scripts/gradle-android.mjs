// Builds the debug APK using a JDK 21+ (Capacitor 8 requires it).
import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const home = process.env.HOME ?? "";
const candidates = [
  join(home, ".local/jdk-21"),
  "/usr/lib/jvm/java-21-openjdk-amd64",
  join(home, ".local/jdk-25"),
  "/usr/lib/jvm/java-25-openjdk-amd64",
  process.env.JAVA_HOME,
].filter(Boolean);

const executable = process.platform === "win32" ? "java.exe" : "java";
const javaHome = candidates.find((path) => {
  const java = join(path, "bin", executable);
  if (!existsSync(java)) return false;
  const result = spawnSync(java, ["-version"], { encoding: "utf8" });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  const major = Number(/version "(\d+)/.exec(output)?.[1] ?? 0);
  return major >= 21;
});
if (!javaHome) {
  console.error(
    "[android] JDK 21+ não encontrado. Instale o OpenJDK 21 ou defina JAVA_HOME.",
  );
  process.exit(1);
}

const androidHome =
  process.env.ANDROID_HOME || join(home, "Android", "Sdk");
const gradlew = process.platform === "win32" ? "gradlew.bat" : "./gradlew";
const result = spawnSync(gradlew, ["assembleDebug", "--no-daemon"], {
  cwd: join(process.cwd(), "android"),
  stdio: "inherit",
  shell: process.platform === "win32",
  env: { ...process.env, JAVA_HOME: javaHome, ANDROID_HOME: androidHome },
});
if (result.status === 0) {
  console.log(
    "[android] APK: android/app/build/outputs/apk/debug/app-debug.apk",
  );
}
process.exit(result.status ?? 1);
