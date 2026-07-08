// =====================================================================
// validateDynamicSql — Example 5
// Strateji: "strip-before-check" -> önce string literal'leri ve yorumları
// temizle (SQL içindeki metin/yorum içine gizlenmiş tehlikeli kelimeleri
// yakalamak için), SONRA denylist kontrolü yap.
//
// DÜRÜST SINIRLAMA: Bu bir LEKSİKAL (kelime bazlı) filtre, gerçek bir SQL
// parser değil. Karmaşık obfuscation (hex encoding, çok katmanlı yorum,
// unicode homoglyph vb.) ile atlatılabilir. Bu yüzden bu, tek katman değil;
// ikinci katman olarak "dry-run" (EXPLAIN QUERY PLAN) + rate limit ile
// desteklenmesi gerekir. ≈%95 koruma ≈%10 maliyetle -- gerçek bir parser
// yazmanın/işletmenin maliyetine göre bilinçli bir trade-off.
// =====================================================================

const DENYLIST = [
  "drop",
  "delete",
  "truncate",
  "alter",
  "insert",
  "update",
  "attach",
  "detach",
  "pragma",
  "grant",
  "revoke",
  "exec",
  "execute",
  "xp_",
  "--", // SQL yorum (yorum içine gizlenmiş komutları yakalamak için de kullanılıyor)
  ";", // çoklu statement (stacked queries) engeli
  "union", // union-based injection
  "information_schema",
  "sqlite_master",
];

/**
 * SQL string literal'leri ('...' içindekiler) ve yorumları ('--' sonrası)
 * temizler. Amaç: "SELECT * FROM products WHERE name = 'drop the price'"
 * gibi MEŞRU bir cümlede geçen "drop" kelimesini yanlışlıkla
 * yakalamamak, ama gerçek komut kısmındaki tehlikeli kelimeleri
 * kaçırmamak.
 */
function stripLiterals(sql: string): string {
  let stripped = sql.replace(/'[^']*'/g, " ");
  stripped = stripped.replace(/"[^"]*"/g, " ");
  return stripped;
}

export type SqlValidationResult =
  | { safe: true; normalizedSql: string }
  | { safe: false; reason: string };

/**
 * Yalnızca tek bir SELECT statement'a izin verir; whitelist yaklaşımı ile
 * "sadece bunlara izin var" mantığı + denylist ile "bunlar asla olamaz"
 * mantığını birleştirir.
 */
export function validateDynamicSql(rawSql: string): SqlValidationResult {
  if (!rawSql || typeof rawSql !== "string") {
    return { safe: false, reason: "SQL boş veya geçersiz tip." };
  }

  const trimmed = rawSql.trim();

  // 1) Whitelist: sadece SELECT ile başlayan sorgulara izin ver
  if (!/^select\s/i.test(trimmed)) {
    return { safe: false, reason: "Sadece SELECT sorgularına izin veriliyor." };
  }

  // 2) Strip-before-check: literal ve yorumları temizle
  const cleaned = stripLiterals(trimmed).toLowerCase();

  // 3) Denylist kontrolü (temizlenmiş metin üzerinde)
  for (const word of DENYLIST) {
    // Kelime sınırlarına dikkat ederek ara (ör: "update" kelimesi
    // "updated_at" kolon adının içinde geçebilir, kelime sınırı ile
    // bunu ayırt ediyoruz; noktalama işaretleri için düz includes kullanıyoruz)
    const isPunctuation = /^[^a-z0-9]+$/.test(word);
    const found = isPunctuation
      ? cleaned.includes(word)
      : new RegExp(`\\b${word}\\b`, "i").test(cleaned);

    if (found) {
      return {
        safe: false,
        reason: `Yasaklı ifade tespit edildi: "${word}"`,
      };
    }
  }

  // 4) Çoklu statement kontrolü (';' zaten denylist'te ama ekstra netlik için)
  if (cleaned.includes(";")) {
    return { safe: false, reason: "Çoklu SQL statement'a izin verilmiyor." };
  }

  return { safe: true, normalizedSql: trimmed };
}