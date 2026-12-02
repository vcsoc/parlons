# Parlons — spoken French tutor (TEF/TCF Canada prep)

One TypeScript codebase → web/PWA, desktop, iOS, Android.

## Run
    npm install
    npm run dev          # http://localhost:5173 (use Chrome/Edge/Safari for WebGPU)

## Mobile (Capacitor 8)
    npm run ios        # build + sync + open Xcode  (set your Team under Signing, then Run)
    npm run android    # build + sync + open Android Studio (needs JDK 21 + Android SDK)
Re-run after any web change. Native STT uses the OS recognizer (fr-CA); TTS uses OS voices.
**Mobile caveat:** the on-device LLM needs WebGPU, which phone WebViews mostly lack —
on mobile, point Settings → Brain at Ollama/LM Studio on your LAN, or OpenAI/Anthropic.
LAN servers need CORS enabled (Ollama: `OLLAMA_ORIGINS=*`).
Desktop: install as a PWA from Chrome/Edge, or wrap with Tauri.

## Built-in (offline, no accounts)
| Role | Engine |
|---|---|
| LLM tutor | WebLLM (Qwen2.5 / Llama 3.2, WebGPU) |
| STT | Whisper (transformers.js, French) |
| TTS | MMS-TTS French, or OS voices (fr-CA) |

## Connect any provider (Settings → Brain)
Ollama, LM Studio, llama.cpp, vLLM, OpenAI, OpenRouter, any LAN URL (OpenAI-compatible `/v1`), and Anthropic.
LAN/localhost servers from a browser need CORS enabled (Ollama: `OLLAMA_ORIGINS=*`). Native shells bypass mixed-content limits.

## Exam practice
TEF/TCF oral A (get info), oral B (persuade), opinion, daily-life Canada, pronunciation drills; CEFR↔NCLC levels; one-line corrections per turn.
