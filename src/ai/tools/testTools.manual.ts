import { db, initSchema } from "../../data/db";
import { executeTool } from "./registry";
import { validateDynamicSql } from "../guardrails/sqlGuard";

async function main() {
  initSchema();
  const ctx = { db, userId: "test-user", requestCount: 0 };

  console.log("--- search_products ---");
  console.log(await executeTool("search_products", { category: "Elektronik" }, ctx));

  console.log("\n--- get_customer_orders ---");
  console.log(await executeTool("get_customer_orders", { email: "ahmet@example.com" }, ctx));

  console.log("\n--- run_custom_query (güvenli) ---");
  console.log(
    await executeTool("run_custom_query", { sql: "SELECT * FROM products WHERE stock < 10" }, ctx)
  );

  console.log("\n--- run_custom_query (kötü niyetli, BLOCK edilmeli) ---");
  console.log(
    await executeTool("run_custom_query", { sql: "DROP TABLE products;" }, ctx)
  );

  console.log("\n--- bilinmeyen tool ---");
  console.log(await executeTool("does_not_exist", {}, ctx));
}

main();