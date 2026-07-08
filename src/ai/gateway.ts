import "dotenv/config";
import Portkey from "portkey-ai";

// --- Config: tek yerden okunuyor, provider/model değişimi buradan tek satır ---
const AI_PROVIDER = process.env.AI_PROVIDER ?? "gemini";
const AI_MODEL = process.env.AI_MODEL ?? "gemini-2.0-flash";
const PORTKEY_API_KEY = process.env.PORTKEY_API_KEY;
const PORTKEY_VIRTUAL_KEY = process.env.PORTKEY_VIRTUAL_KEY;

if (!PORTKEY_API_KEY || !PORTKEY_VIRTUAL_KEY) {
  throw new Error(
    "PORTKEY_API_KEY ve PORTKEY_VIRTUAL_KEY .env dosyasında tanımlı olmalı."
  );
}

// --- Gateway client: tüm model çağrıları buradan geçer ---
export const portkey = new Portkey({
  apiKey: PORTKEY_API_KEY,
  virtualKey: PORTKEY_VIRTUAL_KEY,
});

// Model adını "@virtualKey/model" formatında Portkey istiyor
export function currentModelId(): string {
  return `@${PORTKEY_VIRTUAL_KEY}/${AI_MODEL}`;
}

export const gatewayConfig = {
  provider: AI_PROVIDER,
  model: AI_MODEL,
};

/**
 * Ortak, per-user metadata destekli çağrı fonksiyonu.
 * Example 6'daki "per-user metadata" fikri: her isteğe kim yaptığını,
 * hangi feature'dan geldiğini etiketliyoruz (Portkey dashboard'da görünür).
 */
export async function callModel(params: {
  messages: { role: "system" | "user" | "assistant" | "tool"; content: any }[];
  userId?: string;
  traceLabel?: string;
  tools?: any[];
  max_tokens?: number;
}) {
  const { messages, userId, traceLabel, tools, max_tokens = 1024 } = params;

  const response = await portkey.chat.completions.create(
    {
      model: currentModelId(),
      messages,
      max_tokens,
      ...(tools ? { tools } : {}),
    },
    {
      // Portkey metadata: kullanıcı bazlı izleme (Example 6'nın per-user metadata'sı)
      metadata: {
        userId: userId ?? "anonymous",
        trace: traceLabel ?? "generic-call",
      },
    } as any
  );

  return response;
}