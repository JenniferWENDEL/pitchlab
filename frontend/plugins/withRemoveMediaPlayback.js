const { withAndroidManifest, AndroidConfig } = require("@expo/config-plugins");

/**
 * PitchLab only records audio from the microphone for analysis — it is NOT a
 * background audio/video player. The `expo-audio` module ships an
 * AndroidManifest that declares the FOREGROUND_SERVICE_MEDIA_PLAYBACK
 * permission and a `mediaPlayback` foreground service (AudioControlsService).
 *
 * These are merged into the final manifest by the Android Gradle manifest
 * merger at BUILD time (not during `expo prebuild`), so we cannot simply
 * filter them out of the config. Instead we inject `tools:node="remove"`
 * markers, which instruct the merger to drop the matching nodes contributed
 * by the library manifest.
 *
 * Microphone recording (RECORD_AUDIO + AudioRecordingService with
 * foregroundServiceType="microphone") is left fully intact.
 */
const MEDIA_PLAYBACK_PERMISSION =
  "android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK";
const MEDIA_PLAYBACK_SERVICE =
  "expo.modules.audio.service.AudioControlsService";

const withRemoveMediaPlayback = (config) => {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;

    // Ensure the `tools` namespace is declared on <manifest>.
    manifest.$ = manifest.$ || {};
    if (!manifest.$["xmlns:tools"]) {
      manifest.$["xmlns:tools"] = "http://schemas.android.com/tools";
    }

    // --- 1. Mark the media-playback permission for removal ---
    manifest["uses-permission"] = manifest["uses-permission"] || [];
    const hasPermRemoval = manifest["uses-permission"].some(
      (p) =>
        p?.$?.["android:name"] === MEDIA_PLAYBACK_PERMISSION &&
        p?.$?.["tools:node"] === "remove"
    );
    if (!hasPermRemoval) {
      manifest["uses-permission"].push({
        $: {
          "android:name": MEDIA_PLAYBACK_PERMISSION,
          "tools:node": "remove",
        },
      });
    }

    // --- 2. Mark the unused mediaPlayback foreground service for removal ---
    const application =
      AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    application.service = application.service || [];
    const hasServiceRemoval = application.service.some(
      (s) =>
        s?.$?.["android:name"] === MEDIA_PLAYBACK_SERVICE &&
        s?.$?.["tools:node"] === "remove"
    );
    if (!hasServiceRemoval) {
      application.service.push({
        $: {
          "android:name": MEDIA_PLAYBACK_SERVICE,
          "tools:node": "remove",
        },
      });
    }

    return cfg;
  });
};

module.exports = withRemoveMediaPlayback;
