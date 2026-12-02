# Parlons — spoken French tutor (TEF/TCF Canada prep)

One TypeScript codebase → web/PWA, desktop, iOS, Android.

## Run
    npm install
    npm run dev          # http://localhost:5173 (use Chrome/Edge/Safari for WebGPU)

## Package
- **Mobile:** `npx cap add ios && npx cap add android && npm run cap:sync && npx cap open ios|android`
  (add a mic permission string: `NSMicrophoneUsageDescription` / `RECORD_AUDIO`)
- **Desktop:** install as PWA, or wrap with Tauri (`npm create tauri-app` → point `frontendDist` at `dist`).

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
