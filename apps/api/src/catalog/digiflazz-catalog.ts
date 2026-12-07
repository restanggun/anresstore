import { createHash } from "node:crypto";
import { sellingPrice, type CatalogItem } from "./catalog-mapping";

export function digiflazzCatalogCredentials() {
  const username = process.env.DIGIFLAZZ_USERNAME?.trim();
  const key = process.env.DIGIFLAZZ_API_KEY?.trim();
  return process.env.DIGIFLAZZ_CATALOG_ENABLED === "true" && username && key ? { username, key } : null;
}

const clean = (value: unknown, limit: number) => typeof value === "string"
  ? value.replace(/<[^>]*>/g, " ").replace(/[<>\u0000-\u001f\u007f]/g, " ").trim().slice(0, limit)
  : "";

export async function loadDigiflazzCatalog({ username, key }: NonNullable<ReturnType<typeof digiflazzCatalogCredentials>>) {
  const sign = createHash("md5").update(username + key + "pricelist").digest("hex");
  const response = await fetch("https://api.digiflazz.com/v1/price-list", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(15000),
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cmd: "prepaid", username, sign }),
  });
  if (!response.ok) throw new Error("Digiflazz catalog unavailable");
  const result = await response.json() as { data?: unknown } | null;
  if (!Array.isArray(result?.data) || result.data.length > 50000) throw new Error("Invalid Digiflazz catalog");
  const items = new Map<string, CatalogItem>();
  for (const value of result.data) {
    if (!value || typeof value !== "object") continue;
    const row = value as Record<string, unknown>;
    if (row.buyer_product_status !== true || row.seller_product_status !== true ||
      (row.unlimited_stock !== true && !(Number(row.stock) > 0))) continue;
    const rawSku = row.buyer_sku_code;
    if (typeof rawSku !== "string" || !/^[A-Za-z0-9_-]{1,90}$/.test(rawSku)) continue;
    const code = `digiflazz.${rawSku}`;
    const name = clean(row.product_name, 200), brand = clean(row.brand, 100), type = clean(row.category, 100);
    const slug = brand.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const cost = Number(row.price);
    if (!name || !slug || !type || !Number.isSafeInteger(cost) || cost < 1 || cost > 50_000_000) continue;
    const category = ["games", "game"].includes(type.toLowerCase()) ? "game" : "prepaid";
    items.set(code, { code, providerServiceCode: code, name, displayName: name, product: brand, productSlug: slug,
      category, brand, group: brand, type, section: type, description: clean(row.desc, 2000), providerCost: cost,
      price: sellingPrice(cost), fulfillmentMode: "manual", requiresManualReview: true });
  }
  return [...items.values()];
}
