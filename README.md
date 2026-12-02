# Parlons — spoken French and Portuguese tutor

One TypeScript codebase → web/PWA, desktop, iOS, Android.

## Run
    npm install
    npm run dev          # http://localhost:5173 (use Chrome/Edge/Safari for WebGPU)

## Mobile (Capacitor 8)
    npm run ios        # build + sync + open Xcode  (set your Team under Signing, then Run)
    npm run android    # build + sync + open Android Studio (needs JDK 21 + Android SDK)
Re-run after any web change. Choose French (Canada or France) or Portuguese (Brazil or Portugal) in Settings → Practice language. Native speech recognition and playback use the selected device locale. The built-in Portuguese voice is shared by both variants.
**Mobile caveat:** the on-device LLM needs WebGPU, which phone WebViews mostly lack —
on mobile, point Settings → Brain at Ollama/LM Studio on your LAN, or OpenAI/Anthropic.
LAN servers need CORS enabled (Ollama: `OLLAMA_ORIGINS=*`).
Desktop: install as a PWA from Chrome/Edge, or wrap with Tauri.

## Built-in (offline, no accounts)
| Role | Engine |
|---|---|
| LLM tutor | WebLLM (Qwen2.5 / Llama 3.2, WebGPU) |
| STT | Multilingual Whisper (transformers.js) |
| TTS | MMS-TTS French or Portuguese, or device voices |

## Connect any provider (Settings → Brain)
Ollama, LM Studio, llama.cpp, vLLM, OpenAI, OpenRouter, any LAN URL (OpenAI-compatible `/v1`), and Anthropic.
LAN/localhost servers from a browser need CORS enabled (Ollama: `OLLAMA_ORIGINS=*`). Native shells bypass mixed-content limits.

## Exam practice
French: TEF/TCF oral A and B, opinion, daily-life Canada, and pronunciation drills, with CEFR↔NCLC levels. Portuguese: CEFR-level free conversation, information requests, opinion, daily life, and pronunciation practice.
