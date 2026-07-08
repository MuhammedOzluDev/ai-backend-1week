import "dotenv/config";
import express from "express";
import { db, initSchema } from "./data/db";
import { runAgent } from "./ai/agent";
import { gatewayConfig } from "./ai/gateway";

const app = express();
app.use(express.json());

initSchema();

// =====================================================================
// POST /api/ask
// Foundations gereksinimi: tek endpoint, gateway üzerinden geçiyor,
// şema-doğrulanmış yapılandırılmış çıktı döndürüyor, forced error path
// var (agent.ts içindeki parseStructured başarısız olursa 502 döner).
// =====================================================================
app.post("/api/ask", async (req, res) => {
  const { question, userId } = req.body ?? {};

  if (!question || typeof question !== "string") {
    return res.status(400).json({ error: "'question' alanı zorunlu ve string olmalı." });
  }

  const ctx = {
    db,
    userId: userId ?? "anonymous",
    requestCount: 0,
  };

  const result = await runAgent({
    question,
    userId: userId ?? "anonymous",
    ctx,
  });

  if (!result.success) {
    // Forced error path: model şemaya uymadıysa ya da max iterasyon aşıldıysa
    return res.status(502).json({
      error: "AI_RESPONSE_INVALID",
      detail: result.error,
      iterations: result.iterations,
    });
  }

  return res.status(200).json({
    data: result.data,
    iterations: result.iterations,
    provider: gatewayConfig.provider,
    model: gatewayConfig.model,
  });
});

// =====================================================================
// Debug/test endpoint: guardrail'i modelin kararına bağlı kalmadan
// doğrudan HTTP üzerinden tetiklemek için. Checkpoint kriteri
// "guardrail blocks a bad input"u net şekilde göstermek amaçlı.
// =====================================================================
import { executeTool } from "./ai/tools/registry";

app.post("/api/debug/run-query", async (req, res) => {
  const { sql } = req.body ?? {};
  if (!sql || typeof sql !== "string") {
    return res.status(400).json({ error: "'sql' alanı zorunlu ve string olmalı." });
  }

  const ctx = { db, userId: "debug-user", requestCount: 0 };
  const result = await executeTool("run_custom_query", { sql }, ctx);

  return res.status(200).json(result);
});

// Basit health-check
app.get("/health", (_req, res) => {
  res.json({ status: "ok", provider: gatewayConfig.provider, model: gatewayConfig.model });
});

const PORT = process.env.PORT ?? 3000;
app.listen(PORT, () => {
  console.log(`🚀 Sunucu ayakta: http://localhost:${PORT}`);
  console.log(`   Provider: ${gatewayConfig.provider} | Model: ${gatewayConfig.model}`);
});