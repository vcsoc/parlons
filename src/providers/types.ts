export type Role = "system" | "user" | "assistant";
export interface ChatMessage { role: Role; content: string }

export interface LLMProvider {
  readonly label: string;
  /** Streams tokens; resolves with the full text. */
  chat(messages: ChatMessage[], onToken: (t: string) => void, signal?: AbortSignal): Promise<string>;
}

export type ProviderKind = "builtin" | "openai-compatible" | "anthropic";

export interface ProviderConfig {
  kind: ProviderKind;
  baseUrl: string;   // openai-compatible: e.g. http://192.168.1.10:11434/v1
  apiKey: string;
  model: string;
}

export type ProgressFn = (label: string, pct?: number, detail?: string) => void;
