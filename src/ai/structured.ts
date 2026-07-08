import { z } from "zod";

// =====================================================================
// 1) jsonSchemaToZod — runtime JSON Schema -> Zod dönüştürücü (minimal alt küme)
//    Not: npm paketi `json-schema-to-zod` build-time kod string'i üretir,
//    runtime obje değil. Biz burada bilinçli olarak sadece ihtiyacımız olan
//    tipleri (string/number/boolean/array/object/enum) destekleyen, küçük
//    ve kontrollü bir versiyon yazıyoruz.
// =====================================================================
export function jsonSchemaToZod(schema: any): z.ZodTypeAny {
  if (!schema || typeof schema !== "object") return z.any();

  switch (schema.type) {
    case "string": {
      if (schema.enum) return z.enum(schema.enum as [string, ...string[]]);
      let s = z.string();
      if (schema.minLength !== undefined) s = s.min(schema.minLength);
      if (schema.maxLength !== undefined) s = s.max(schema.maxLength);
      return s;
    }
    case "number":
    case "integer": {
      let n = z.number();
      if (schema.type === "integer") n = n.int();
      if (schema.minimum !== undefined) n = n.min(schema.minimum);
      if (schema.maximum !== undefined) n = n.max(schema.maximum);
      return n;
    }
    case "boolean":
      return z.boolean();
    case "array":
      return z.array(schema.items ? jsonSchemaToZod(schema.items) : z.any());
    case "object": {
      const shape: Record<string, z.ZodTypeAny> = {};
      const required: string[] = schema.required ?? [];
      for (const [key, propSchema] of Object.entries(schema.properties ?? {})) {
        let propZod = jsonSchemaToZod(propSchema);
        if (!required.includes(key)) propZod = propZod.optional();
        shape[key] = propZod;
      }
      return z.object(shape);
    }
    default:
      return z.any();
  }
}

// =====================================================================
// 2) Structured-output presets — modelin döndürmesi ZORUNLU olan şemalar
//    Her preset bir "status" alanı taşır: agent döngüsünün devam edip
//    etmeyeceğine (shouldContinue) bu alan üzerinden karar veriyoruz.
// =====================================================================
export const ProductSearchResultSchema = z.object({
  status: z.enum(["final", "needs_more_info"]),
  products: z.array(
    z.object({
      id: z.number(),
      name: z.string(),
      price: z.number(),
      inStock: z.boolean(),
    })
  ),
  message: z.string(),
});
export type ProductSearchResult = z.infer<typeof ProductSearchResultSchema>;

export const OrderSummarySchema = z.object({
  status: z.enum(["final", "needs_more_info"]),
  orders: z.array(
    z.object({
      id: z.number(),
      productName: z.string(),
      quantity: z.number(),
      orderStatus: z.string(),
    })
  ),
  message: z.string(),
});
export type OrderSummary = z.infer<typeof OrderSummarySchema>;

// =====================================================================
// 3) shouldContinue — flow gate
//    Model'in ürettiği yapılandırılmış cevaba bakarak agent döngüsünün
//    devam etmesi mi (daha fazla tool çağrısı / bilgi gerekiyor) yoksa
//    durması mı gerektiğine karar verir.
// =====================================================================
export function shouldContinue(parsed: { status?: string } | null): boolean {
  if (!parsed) return true; // parse başarısızsa -> tekrar dene / devam et
  return parsed.status === "needs_more_info";
}

// =====================================================================
// 4) parseStructured — modelin ham string cevabını JSON'a çevirip
//    Zod şemasına karşı doğrulayan ortak fonksiyon (forced error path
//    burada devreye giriyor: parse ya da validation başarısız olursa
//    açık bir hata objesi dönüyoruz, sessizce geçmiyoruz).
// =====================================================================
export function parseStructured<T>(
  raw: string,
  schema: z.ZodType<T>
): { success: true; data: T } | { success: false; error: string } {
  let jsonCandidate: unknown;
  try {
    jsonCandidate = JSON.parse(raw);
  } catch {
    return { success: false, error: "Model çıktısı geçerli bir JSON değil." };
  }

  const result = schema.safeParse(jsonCandidate);
  if (!result.success) {
    return { success: false, error: result.error.message };
  }
  return { success: true, data: result.data };
}