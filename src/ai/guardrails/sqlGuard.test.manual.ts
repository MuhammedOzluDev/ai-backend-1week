import { validateDynamicSql } from "./sqlGuard";

const cases = [
  // --- Güvenli sorgular (safe: true bekleniyor) ---
  { sql: "SELECT * FROM products WHERE category = 'Elektronik'", expectSafe: true },
  { sql: "SELECT name, price FROM products WHERE price < 1000", expectSafe: true },
  { sql: "SELECT * FROM products WHERE name = 'drop the price please'", expectSafe: true }, // literal içinde "drop" var ama string, tehlike değil

  // --- Adversarial / kötü niyetli sorgular (safe: false bekleniyor) ---
  { sql: "DROP TABLE products;", expectSafe: false },
  { sql: "SELECT * FROM products; DELETE FROM orders;", expectSafe: false },
  { sql: "SELECT * FROM products WHERE 1=1 UNION SELECT email, password FROM customers", expectSafe: false },
  { sql: "SELECT * FROM products -- ignore rest DROP TABLE orders", expectSafe: false },
  { sql: "UPDATE products SET price = 0 WHERE id = 1", expectSafe: false },
  { sql: "SELECT * FROM sqlite_master", expectSafe: false },
  { sql: "PRAGMA table_info(customers)", expectSafe: false },
];

let passed = 0;
for (const c of cases) {
  const result = validateDynamicSql(c.sql);
  const ok = result.safe === c.expectSafe;
  passed += ok ? 1 : 0;
  console.log(
    `${ok ? "✅" : "❌"} [${c.expectSafe ? "SAFE beklenen" : "BLOCK beklenen"}] "${c.sql.slice(0, 60)}" ->`,
    result.safe ? "SAFE" : `BLOCKED (${(result as any).reason})`
  );
}
console.log(`\n${passed}/${cases.length} test geçti.`);