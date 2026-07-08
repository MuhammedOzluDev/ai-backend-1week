import { db, initSchema } from "./db";

function seed() {
  initSchema();

  // Önce tabloları temizle (script'i tekrar çalıştırınca veri çoğalmasın diye)
  db.exec(`DELETE FROM orders; DELETE FROM products; DELETE FROM customers;`);

  const insertCustomer = db.prepare(
    `INSERT INTO customers (name, email, city) VALUES (?, ?, ?)`
  );
  const insertProduct = db.prepare(
    `INSERT INTO products (name, price, stock, category) VALUES (?, ?, ?, ?)`
  );
  const insertOrder = db.prepare(
    `INSERT INTO orders (customer_id, product_id, quantity, status) VALUES (?, ?, ?, ?)`
  );

  const customers = [
    { name: "Ahmet Yılmaz", email: "ahmet@example.com", city: "İstanbul" },
    { name: "Elif Kaya", email: "elif@example.com", city: "Ankara" },
    { name: "Mert Demir", email: "mert@example.com", city: "İzmir" },
  ];

  const products = [
    { name: "Kablosuz Kulaklık", price: 899.9, stock: 25, category: "Elektronik" },
    { name: "Mekanik Klavye", price: 1450.0, stock: 12, category: "Elektronik" },
    { name: "Termos", price: 199.5, stock: 60, category: "Ev" },
    { name: "Koşu Ayakkabısı", price: 1200.0, stock: 8, category: "Spor" },
  ];

  const customerIds = customers.map((c) => insertCustomer.run(c.name, c.email, c.city).lastInsertRowid);
  const productIds = products.map((p) => insertProduct.run(p.name, p.price, p.stock, p.category).lastInsertRowid);

  insertOrder.run(customerIds[0], productIds[0], 1, "delivered");
  insertOrder.run(customerIds[0], productIds[2], 2, "pending");
  insertOrder.run(customerIds[1], productIds[1], 1, "shipped");
  insertOrder.run(customerIds[2], productIds[3], 1, "pending");

  console.log("✅ Seed tamamlandı: 3 müşteri, 4 ürün, 4 sipariş eklendi.");
}

seed();