import { callModel } from "./gateway";
import { toClaudeToolFormat, executeTool } from "./tools/registry";
import { ToolContext } from "./tools/index";
import { parseStructured, shouldContinue } from "./structured";
import { z } from "zod";

export const AgentAnswerSchema = z.object({
  status: z.enum(["final", "needs_more_info"]),
  answer: z.string(),
  toolsUsed: z.array(z.string()),
});
export type AgentAnswer = z.infer<typeof AgentAnswerSchema>;

type AgentSuccess = { success: true; data: AgentAnswer; iterations: number };
type AgentFailure = { success: false; error: string; iterations: number };
type AgentResult = AgentSuccess | AgentFailure;

const SYSTEM_PROMPT =
  "Sen bir e-ticaret asistanisin. Elindeki tool'lari kullanarak " +
  "urunler, musteriler ve siparisler hakkindaki sorulari cevapliyorsun. " +
  "Kurallar: Gerekirse tool'lari cagir (search_products, get_customer_orders, run_custom_query). " +
  "run_custom_query tool'una SADECE gecerli bir SELECT sorgusu gonder, baska hicbir komut " +
  "(DROP, DELETE, UPDATE vb.) gonderme. Tum tool cagrilari bittiginde, SON cevabini MUTLAKA " +
  'su JSON formatinda ver, baska hicbir metin ekleme: ' +
  '{"status": "final", "answer": "kullaniciya cevabin", "toolsUsed": ["kullanilan tool isimleri"]}';

const MAX_ITERATIONS = 5;

export async function runAgent(params: {
  question: string;
  userId: string;
  ctx: ToolContext;
}): Promise<AgentResult> {
  const question = params.question;
  const userId = params.userId;
  const ctx = params.ctx;

  const messages: any[] = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: question },
  ];

  const toolsUsedLog: string[] = [];

  for (let iteration = 1; iteration <= MAX_ITERATIONS; iteration++) {
    const response = await callModel({
      messages,
      userId,
      traceLabel: "agent-iteration-" + iteration,
      tools: toClaudeToolFormat(),
    });

    const choice = response.choices && response.choices[0];
    const message = choice ? choice.message : undefined;
    const toolCalls = message ? (message as any).tool_calls : undefined;

    if (toolCalls && toolCalls.length > 0) {
      messages.push(message);

      for (const call of toolCalls) {
        const toolName = call.function.name;
        let toolInput: any = {};
        try {
          toolInput = JSON.parse(call.function.arguments || "{}");
        } catch (e) {
          toolInput = {};
        }

        const result = await executeTool(toolName, toolInput, ctx);
        console.log(`[TOOL CALL] ${toolName}`, JSON.stringify(toolInput));
        console.log(`[TOOL RESULT]`, JSON.stringify(result));
        toolsUsedLog.push(toolName);

        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: JSON.stringify(result),
        });
      }
      continue;
    }

    const rawContent = message && message.content ? message.content : "";
    const parsed = parseStructured(rawContent, AgentAnswerSchema);

    if (!parsed.success) {
      console.log(`[PARSE FAILED] raw content:`, rawContent);
      return { success: false, error: parsed.error, iterations: iteration };
    }

    if (shouldContinue(parsed.data)) {
      messages.push({ role: "assistant", content: rawContent });
      messages.push({
        role: "user",
        content: "Lutfen tool'lari kullanarak devam et ve final cevabi uret.",
      });
      continue;
    }

    return {
      success: true,
      data: { status: parsed.data.status, answer: parsed.data.answer, toolsUsed: toolsUsedLog },
      iterations: iteration,
    };
  }

  return {
    success: false,
    error: "Maksimum iterasyon sayisina (" + MAX_ITERATIONS + ") ulasildi, final cevap alinamadi.",
    iterations: MAX_ITERATIONS,
  };
}