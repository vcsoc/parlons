# Changelog

## 0.2.0 (Android 1.1.0)

- Add Brazilian and European Portuguese practice, including tutor replies, English translation, and speech. French exam settings are preserved.
- Use a charcoal background for the app and startup screens.

## 0.1.5 (Android 1.0.5)

- Show English-to-French translations before playback and continue the tutor turn if the device voice fails.
- Allow Stop to cancel translation and playback, and time out an unresponsive device voice.
- Include a diagnostic code on the recovery screen without exposing conversation text.

## 0.1.4 (Android 1.0.4)

- Keep the engine panel and its Close button clear of phone system bars.
- Recover from startup errors and Android WebView renderer exits without a blank screen.
- Check WebGPU before downloading the tutor, run it off the UI thread, and make stalled downloads cancellable with clearer progress.
- Use smaller built-in models by default on Android (existing tutor selections are retained).

## 0.1.3 (Android 1.0.3)

- Fall back to WASM for built-in Whisper when the Android WebView exposes WebGPU but cannot initialize it.

## 0.1.2 (Android 1.0.2)

- Show microphone permission errors immediately and return the Speak button to its ready state.
- Clean up speech recognition when a session is cancelled before or during startup.

## 0.1.1 (Android 1.0.1)

- Fix a blank screen on Android WebViews that do not provide browser speech synthesis.
- Use native device voices in Capacitor, preferring the configured French locale and falling back to another French voice when needed.
- Keep tutor replies readable and display a status message if voice playback fails.
