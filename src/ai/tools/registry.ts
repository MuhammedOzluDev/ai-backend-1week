import {
  ToolDefinition,
  ToolContext,
  searchProductsTool,
  getCustomerOrdersTool,
  runCustomQueryTool,
} from "./index";

// =====================================================================
// Registry — tüm tool'ların TEK merkezi listesi.
//
// DÜRÜST SINIRLAMA (ödevin bahsettiği "honest gap"): Tool'u kullanmak
// için üç yeri güncellemen gerekiyor -> (1) index.ts'de tool'u tanımla,
// (2) burada listeye ekle, (3) çağıran kodda isim string'i doğru yaz.
// Bu "triple-update footgun" — FlyRank'in switch-case yaklaşımıyla aynı
// kökten sorun. Bilinçli bir trade-off: registry'yi TEK dosyada tutarak
// riski azaltıyoruz ama sıfıra indirmiyoruz. Daha büyük bir sistemde
// bunun çözümü kod-üretimi (codegen) veya tip-güvenli discriminated
// union olurdu; bu ölçekte gereksiz karmaşıklık katardı.
// =====================================================================
export const toolRegistry: ToolDefinition[] = [
  searchProductsTool,
  getCustomerOrdersTool,
  runCustomQueryTool,
];

export function findTool(name: string): ToolDefinition | undefined {
  return toolRegistry.find((t) => t.name === name);
}

// Claude/Portkey'in beklediği "tools" formatına çeviriyoruz
// (Anthropic tool-use şeması: name, description, input_schema)
export function toClaudeToolFormat() {
  return toolRegistry.map((t) => ({
    type: "function" as const,
    function: {
      name: t.name,
      description: t.description,
      parameters: t.jsonSchema,
    },
  }));
}

// Bir tool çağrısını çalıştırıp sonucu döndüren merkezi fonksiyon.
// Tool bulunamazsa (isim yanlış yazılmışsa) açıkça hata döndürür —
// sessizce geçmez.
export async function executeTool(
  toolName: string,
  input: any,
  ctx: ToolContext
): Promise<any> {
  const tool = findTool(toolName);
  if (!tool) {
    return { error: `Bilinmeyen tool: "${toolName}". Registry'de kayıtlı değil.` };
  }
  try {
    return await tool.execute(input, ctx);
  } catch (err: any) {
    return { error: `Tool çalıştırma hatası (${toolName}): ${err.message}` };
  }
}