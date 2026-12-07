import { featuredGameSlugs } from "../catalog/featured-games";
import { HttpException } from "@nestjs/common";
import type { CatalogItem } from "../catalog/catalog-mapping";
import { supplierProvider, type SupplierProvider } from "../payments/supplier-provider";

export async function adminDb<T = Record<string, unknown>>(table: string, query: string, method = "GET", body?: unknown): Promise<T[]> {
  const url = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new HttpException("Database belum dikonfigurasi pada server.", 503);
  try {
    const response = await fetch(`${url}/rest/v1/${table}${query}`, {
      method, redirect: "error", signal: AbortSignal.timeout(10000),
      headers: { apikey: key, ...(key.startsWith("sb_secret_") ? {} : { Authorization: `Bearer ${key}` }), "Content-Type": "application/json", Prefer: table === "admin_audit_log" ? "return=representation" : "return=representation,resolution=merge-duplicates" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) {
      const failure = await response.json().catch(() => null) as { code?: string } | null;
      if (table === "managed_products" && failure?.code === "42703") throw new HttpException("Kolom katalog belum tersedia. Terapkan migrasi database terbaru.", 503);
      if (table === "managed_products" && failure?.code === "23505") throw new HttpException("SKU varian sudah digunakan. Perbarui varian yang ada atau gunakan SKU lain.", 409);
      throw new Error();
    }
    const rows: unknown = await response.json();
    if (!Array.isArray(rows)) throw new Error();
    return rows as T[];
  } catch (error) {
    if (error instanceof HttpException) throw error;
    throw new HttpException(`Data ${table} belum tersedia. Periksa koneksi dan migrasi database.`, 503);
  }
}

export type ManagedProduct = {
  id: string; provider: string; provider_code: string; category: CatalogItem["category"];
  product: string; product_slug: string; section?: string | null; name: string; price: number; cost_price?: number | null; description: string; active: boolean; deleted_at?: string | null; updated_at?: string; fulfillment_mode?: "manual" | "vipayment"; supplier_code?: string; service_quantity?: number;
  minimum_quantity?: number | null; maximum_quantity?: number | null; target_kind?: CatalogItem["targetKind"] | null;
  provider_catalog_selected?: boolean;
};

export function mergeProducts(items: CatalogItem[], rows: ManagedProduct[], category: string, sourceItems = items): CatalogItem[] {
  const result = new Map(items.map(item => [item.code, item]));
  const sources = new Map(sourceItems.map(item => [item.code, item]));
  for (const row of rows.filter(row => row.category === category)) {
    if (row.provider === "digiflazz") continue;
    const code = (row.provider === "vipayment" && row.category !== "social") || row.provider === "melo" ? row.provider_code : `managed.${row.id}`;
    if (!row.active || row.deleted_at) { result.delete(code); continue; }
    // An admin override may change presentation and price, never supplier availability.
    const original = sources.get(row.supplier_code || row.provider_code);
    const supplierCode = row.supplier_code || row.provider_code;
    const connected = row.provider === "vipayment" || row.provider === "pusatpanelsmm" || row.provider === "melo";
    if (connected && (!original || supplierProvider(supplierCode) !== row.provider)) continue;
    let quantity = row.service_quantity || original?.serviceQuantity || 1;
    let minimum = original?.minimum, maximum = original?.maximum;
    if (category === "social" && original && minimum !== undefined && maximum !== undefined) {
      if (quantity < minimum || quantity > maximum) continue;
      minimum = Math.max(minimum, row.minimum_quantity ?? minimum);
      maximum = Math.min(maximum, row.maximum_quantity ?? maximum);
      if (maximum < minimum) continue;
      quantity = Math.min(maximum, Math.max(minimum, quantity));
    }
    const section = row.section?.trim() || original?.section || (row.category === "tasks" ? "Paket tugas" : row.category === "apps" ? "Pilihan akses" : row.category === "social" ? "Pilihan layanan" : "Paket lainnya");
    const displayName = row.category === "apps" && row.section && row.name.toLowerCase().startsWith(`${section.toLowerCase()} `)
      ? row.name.slice(section.length).trim()
      : row.name;
    result.set(code, { ...original, code, category: row.category, name: row.name, displayName, product: row.product,
      productSlug: row.product_slug, price: row.price, description: row.description, group: original?.group ?? row.product,
      type: original?.type ?? row.category, brand: original?.brand ?? row.product, section, fulfillmentMode: ["tasks", "apps"].includes(row.category) || original?.requiresManualReview ? "manual" : connected ? (row.fulfillment_mode || "vipayment") : "manual", providerServiceCode: supplierCode, serviceQuantity: quantity, unitPrice: original?.unitPrice, minimum, maximum, targetKind: row.target_kind ?? original?.targetKind, providerCost: original?.providerCost });
  }
  return [...result.values()].sort((a, b) => a.product.localeCompare(b.product) || a.price - b.price);
}

export async function managedCatalog(items: CatalogItem[], category: string, melo: CatalogItem[] = [], loadAlternate?: () => Promise<CatalogItem[]>, preferredProvider?: SupplierProvider) {
  const defaults = category === "social" || category === "tasks" ? [] : category === "game"
    ? [...items.filter(item => !item.requiresManualReview && featuredGameSlugs.includes(item.productSlug)), ...melo]
    : items.filter(item => !item.requiresManualReview);
  if (process.env.ADMIN_CATALOG_ENABLED !== "true") return defaults;
  const rows: ManagedProduct[] = [];
  for (let offset = 0; ; offset += 500) {
    const batch = await adminDb<ManagedProduct>("managed_products", `?category=eq.${category}&select=*&order=id.asc&limit=500&offset=${offset}`);
    rows.push(...batch);
    if (batch.length < 500) break;
    if (offset >= 49500) throw new HttpException("Katalog terlalu besar untuk dimuat sekaligus.", 503);
  }
  const eligible = category !== "social" ? rows : rows.filter(row =>
    !["vipayment", "pusatpanelsmm"].includes(row.provider) || row.provider === preferredProvider || row.provider_catalog_selected);
  const needsAlternate = eligible.some(row => row.active && !row.deleted_at && row.provider !== preferredProvider &&
    (row.provider === "vipayment" || row.provider === "pusatpanelsmm"));
  const alternate = loadAlternate && needsAlternate ? await loadAlternate() : [];
  return mergeProducts(defaults, eligible, category, [...items, ...melo, ...alternate]);
}
