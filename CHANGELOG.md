# Changelog

## 0.1.3 (Android 1.0.3)

- Fall back to WASM for built-in Whisper when the Android WebView exposes WebGPU but cannot initialize it.

## 0.1.2 (Android 1.0.2)

- Show microphone permission errors immediately and return the Speak button to its ready state.
- Clean up speech recognition when a session is cancelled before or during startup.

## 0.1.1 (Android 1.0.1)

- Fix a blank screen on Android WebViews that do not provide browser speech synthesis.
- Use native device voices in Capacitor, preferring the configured French locale and falling back to another French voice when needed.
- Keep tutor replies readable and display a status message if voice playback fails.
