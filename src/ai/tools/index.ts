import { z } from "zod";
import Database from "better-sqlite3";
import { validateDynamicSql } from "../guardrails/sqlGuard";

// =====================================================================
// ToolContext — closure olarak tool'lara enjekte edilen paylaşılan durum.
// Her tool bu context'i kullanarak db'ye erişir, kim çağırdığını bilir,
// ve guardrail'i kullanır. "Shared mutable state" burada db bağlantısı
// ve çağıran kullanıcı bilgisi.
// =====================================================================
export interface ToolContext {
  db: Database.Database;
  userId: string;
  requestCount: number; // basit rate-limit sayaç örneği (mutable state)
}

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: z.ZodTypeAny;
  // Portkey/Claude'a gönderilecek JSON Schema (tool tanımı formatı)
  jsonSchema: Record<string, any>;
  execute: (input: any, ctx: ToolContext) => Promise<any> | any;
}

// =====================================================================
// Tool Factory — her tool'u aynı şekilde üreten fabrika fonksiyonu.
// DÜRÜST SINIRLAMA (ödevin bahsettiği "honest gap"): burada da isim
// bazlı bir eşleme var (registry.ts'de), yani factory + registry + isim
// arasında üçlü güncelleme riski hâlâ mevcut. Bunu bilerek kabul ediyoruz;
// alternatifi (tam tip-güvenli discriminated union) bu ölçekte gereğinden
// fazla karmaşıklık katardı.
// =====================================================================
export function createTool(def: ToolDefinition): ToolDefinition {
  return def;
}

// ---------------------------------------------------------------------
// Tool 1: search_products
// ---------------------------------------------------------------------
const searchProductsInput = z.object({
  category: z.string().optional(),
  maxPrice: z.number().positive().optional(),
});

export const searchProductsTool = createTool({
  name: "search_products",
  description:
    "Ürünleri kategoriye ve/veya maksimum fiyata göre arar. Kendi veritabanımızdaki gerçek ürün verisini sorgular.",
  inputSchema: searchProductsInput,
  jsonSchema: {
    type: "object",
    properties: {
      category: { type: "string", description: "Ürün kategorisi (örn: Elektronik, Ev, Spor)" },
      maxPrice: { type: "number", description: "Maksimum fiyat filtresi" },
    },
  },
  execute: (rawInput, ctx) => {
    // Tool sınırında input validation (Example 2'nin "contract" fikri)
    const input = searchProductsInput.parse(rawInput);

    let query = "SELECT id, name, price, stock, category FROM products WHERE 1=1";
    const params: any[] = [];

    if (input.category) {
      query += " AND category = ?";
      params.push(input.category);
    }
    if (input.maxPrice !== undefined) {
      query += " AND price <= ?";
      params.push(input.maxPrice);
    }

    const rows = ctx.db.prepare(query).all(...params);
    return { products: rows };
  },
});

// ---------------------------------------------------------------------
// Tool 2: get_customer_orders
// ---------------------------------------------------------------------
const getCustomerOrdersInput = z.object({
  email: z.string().email(),
});

export const getCustomerOrdersTool = createTool({
  name: "get_customer_orders",
  description: "Bir müşterinin email adresine göre sipariş geçmişini getirir.",
  inputSchema: getCustomerOrdersInput,
  jsonSchema: {
    type: "object",
    properties: {
      email: { type: "string", description: "Müşterinin email adresi" },
    },
    required: ["email"],
  },
  execute: (rawInput, ctx) => {
    const input = getCustomerOrdersInput.parse(rawInput);

    const rows = ctx.db
      .prepare(
        `SELECT o.id, p.name as productName, o.quantity, o.status, o.created_at
         FROM orders o
         JOIN customers c ON c.id = o.customer_id
         JOIN products p ON p.id = o.product_id
         WHERE c.email = ?`
      )
      .all(input.email);

    if (rows.length === 0) {
      return { orders: [], note: "Bu email için sipariş bulunamadı." };
    }
    return { orders: rows };
  },
});

// ---------------------------------------------------------------------
// Tool 3: run_custom_query — GUARDRAIL BURADA DEVREDE
// Modelin kendi ürettiği SELECT sorgusunu, çalıştırmadan önce
// validateDynamicSql ile denetler. Bu, ödevin "guardrail blocks a
// malicious generated query" gereksinimini karşılayan tool.
// ---------------------------------------------------------------------
const runCustomQueryInput = z.object({
  sql: z.string().min(1),
});

export const runCustomQueryTool = createTool({
  name: "run_custom_query",
  description:
    "Serbest metin bir SELECT sorgusu çalıştırır (products, customers, orders tabloları üzerinde). Sadece SELECT'e izin verilir, güvenlik denetiminden geçer.",
  inputSchema: runCustomQueryInput,
  jsonSchema: {
    type: "object",
    properties: {
      sql: { type: "string", description: "Çalıştırılacak SELECT SQL sorgusu" },
    },
    required: ["sql"],
  },
  execute: (rawInput, ctx) => {
    const input = runCustomQueryInput.parse(rawInput);

    // --- GUARDRAIL: model üretimi SQL'i çalıştırmadan önce doğrula ---
    const validation = validateDynamicSql(input.sql);
    if (!validation.safe) {
      // Engellendi -> hatayı açıkça, çalıştırmadan döndür.
      return {
        blocked: true,
        reason: validation.reason,
      };
    }

    try {
      const rows = ctx.db.prepare(validation.normalizedSql).all();
      return { blocked: false, rows };
    } catch (err: any) {
      return { blocked: true, reason: `SQL çalıştırma hatası: ${err.message}` };
    }
  },
});