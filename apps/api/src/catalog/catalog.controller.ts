import { Controller, Get, HttpException, Param } from "@nestjs/common";
import { createHash } from "node:crypto";
import { mapCatalog, sellingPrice, type CatalogSource, type CatalogItem } from "./catalog-mapping";
import { presentCatalog, type CatalogCampaign, type ProductReviewSummary } from "./catalog-promotions";
import { adminDb, managedCatalog } from "../admin/admin-store";
import { featuredGameSlugs } from "./featured-games";
import { PusatPanelClient, pusatPanelCatalogEnabled, pusatPanelConfigured } from "../payments/pusat-panel-client";
import { MeloClient, meloEnabled, meloLiveEnabled } from "../payments/melo-client";
import { providerSupportsCategory, supplierProvider, supplierProviders, type SupplierProvider } from "../payments/supplier-provider";
import { digiflazzCatalogCredentials, loadDigiflazzCatalog } from "./digiflazz-catalog";
export { sellingPrice } from "./catalog-mapping";

const TTL_MS = 60_000;
const RETRY_MS = 10_000;
type CatalogFeed = { source: "vipayment" | "pusatpanelsmm"; updatedAt: string; items: CatalogItem[] };

@Controller("catalog")
export class CatalogController {
  private cache = new Map<string, { expires: number; value: CatalogFeed }>();
  private pending = new Map<string, Promise<CatalogFeed>>();
  private failures = new Map<string, number>();
  private melo = new MeloClient();
  private meloCache?: { until: number; items: Promise<CatalogItem[]> };
  private digiflazzCache?: { until: number; items: Promise<CatalogItem[]>; key: string };

  @Get(":category")
  async list(@Param("category") category: string, raw = false) {
    if (category !== "game" && category !== "prepaid" && category !== "apps" && category !== "social" && category !== "tasks") throw new HttpException("Kategori tidak tersedia.", 404);
    if (category === "tasks" || category === "apps") return this.present(category, { source: "vipayment", updatedAt: new Date().toISOString(), items: [] }, raw);
    const provider = category === "social" && pusatPanelCatalogEnabled() ? "pusatpanelsmm" : "vipayment";
    let feed: CatalogFeed;
    try { feed = await this.feed(category, provider); }
    catch (error) {
      if (raw || process.env.ADMIN_CATALOG_ENABLED !== "true") throw error;
      feed = { source: provider, updatedAt: new Date().toISOString(), items: [] };
    }
    return this.present(category, feed, raw);
  }

  providers(category: string) {
    return supplierProviders.filter(provider => providerSupportsCategory(provider, category)).map(provider => ({
      provider,
      configured: provider === "digiflazz" ? !!digiflazzCatalogCredentials()
        : provider === "melo" ? meloEnabled()
        : provider === "pusatpanelsmm" ? pusatPanelConfigured()
        : !!(process.env.VIPAYMENT_API_ID?.trim() && process.env.VIPAYMENT_API_KEY?.trim()),
    }));
  }

  async providerItems(category: string, provider: SupplierProvider): Promise<CatalogItem[]> {
    if (!this.providers(category).some(option => option.provider === provider && option.configured)) {
      throw new HttpException("Provider belum dikonfigurasi atau tidak mendukung kategori ini.", 503);
    }
    if (provider === "melo") return this.meloItems();
    if (provider === "digiflazz") return (await this.digiflazzItems()).filter(item => item.category === category);
    return (await this.feed(category as CatalogSource, provider)).items;
  }

  private async feed(category: CatalogSource, provider: CatalogFeed["source"]): Promise<CatalogFeed> {
    const pusatPanel = provider === "pusatpanelsmm";
    const id = (pusatPanel ? process.env.PUSAT_PANEL_SMM_API_KEY : process.env.VIPAYMENT_API_ID)?.trim();
    const key = (pusatPanel ? process.env.PUSAT_PANEL_SMM_SECRET_KEY : process.env.VIPAYMENT_API_KEY)?.trim();
    if (!id || !key) {
      if (pusatPanel) throw new HttpException("Katalog Pusat Panel SMM belum dikonfigurasi.", 503);
      if (process.env.ADMIN_CATALOG_ENABLED === "true") return { source: "vipayment", updatedAt: new Date().toISOString(), items: [] };
      throw new HttpException("Katalog belum dikonfigurasi.", 503);
    }
    const cacheKey = category + createHash("sha256").update(JSON.stringify([pusatPanel, id, key])).digest("hex");
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expires > Date.now()) return cached.value;
    if ((this.failures.get(cacheKey) ?? 0) > Date.now()) throw new HttpException("Katalog penyedia tidak tersedia. Coba lagi nanti.", 503);
    const pending = this.pending.get(cacheKey);
    if (pending) return pending;
    const load = pusatPanel ? this.loadPusatPanel() : this.load(category, id, key);
    const request = load.then(value => {
      if (this.cache.size >= 5) this.cache.clear();
      this.cache.set(cacheKey, { value, expires: Date.now() + TTL_MS });
      this.failures.delete(cacheKey);
      return value;
    }).catch(() => {
      if (this.failures.size >= 5) this.failures.clear();
      this.failures.set(cacheKey, Date.now() + RETRY_MS);
      throw new HttpException("Katalog penyedia tidak tersedia. Coba lagi nanti.", 503);
    }).finally(() => this.pending.delete(cacheKey));
    this.pending.set(cacheKey, request);
    return request;
  }

  private digiflazzItems() {
    const credentials = digiflazzCatalogCredentials();
    if (!credentials) throw new HttpException("Katalog Digiflazz belum dikonfigurasi.", 503);
    const key = createHash("sha256").update(JSON.stringify(credentials)).digest("hex");
    if (this.digiflazzCache?.key === key && this.digiflazzCache.until > Date.now()) return this.digiflazzCache.items;
    const cache = { key, until: Date.now() + 300_000, items: loadDigiflazzCatalog(credentials).catch(() => {
      cache.until = Date.now() + RETRY_MS;
      throw new HttpException("Katalog Digiflazz belum dapat dimuat. Coba lagi nanti.", 503);
    }) };
    this.digiflazzCache = cache;
    return cache.items;
  }

  private async loadPusatPanel() {
    const items = mapCatalog("social", await new PusatPanelClient().services());
    return { source: "pusatpanelsmm" as const, updatedAt: new Date().toISOString(), items };
  }

  private async present(category: string, value: CatalogFeed, raw = false) {
    if (raw) return { ...presentCatalog(value), catalogRevision: null };
    const [version] = process.env.ADMIN_CATALOG_ENABLED === "true"
      ? await adminDb<{version: number}>("catalog_versions", `?category=eq.${category}&select=version`) : [];
    if (process.env.ADMIN_CATALOG_ENABLED === "true" && !version) throw new HttpException("Versi katalog belum tersedia.", 503);
    const melo = category === "game" && meloEnabled() ? await this.meloItems() : [];
    let items = await managedCatalog(value.items, category, melo, category === "social" ? () => {
      const alternate = value.source === "vipayment" ? "pusatpanelsmm" : "vipayment";
      return this.providerItems(category, alternate).catch(() => []);
    } : undefined, value.source);
    if (category === "tasks" && items.length) {
      const rules = await adminDb<{product_id:string;pricing_unit:NonNullable<CatalogItem["taskPricing"]>["unit"];max_pages:number;max_revisions:number;standard_days:number;base_fee:number|null;price_per_page:number}>(
        "task_price_rules", "?select=product_id,pricing_unit,max_pages,max_revisions,standard_days,base_fee,price_per_page");
      const byProduct = new Map(rules.map(rule => [rule.product_id, rule]));
      items = items.flatMap(item => {
        const rule = byProduct.get(item.code.slice(8));
        if (!rule) return [];
        const startingPrice = (rule.base_fee ?? item.price) + rule.price_per_page;
        if (rule.pricing_unit !== "custom" && (startingPrice < 1 || startingPrice > 100000000)) return [];
        return [{
          ...item,
          taskPricing:{unit:rule.pricing_unit,maxUnits:rule.max_pages,maxRevisions:rule.max_revisions,standardDays:rule.standard_days,
            ...(rule.pricing_unit === "custom" ? {} : {startingPrice})},
        }];
      });
    }
    const [campaigns, reviews, terms] = await Promise.all([
      process.env.ADMIN_CATALOG_ENABLED === "true" ? adminDb<CatalogCampaign>("catalog_promotions", `?category=eq.${category}&active=eq.true&select=*`) : Promise.resolve([]),
      adminDb<ProductReviewSummary>("product_review_summaries", `?category=eq.${category}&select=category,product_slug,review_count,average_rating&limit=1000`).catch(() => []),
      items.length ? this.loadProductTerms(category).catch(() => undefined) : undefined,
    ]);
    return { ...presentCatalog({ ...value, items }, Date.now(), campaigns, reviews, terms), catalogRevision: version ? String(version.version) : null };
  }

  private async loadProductTerms(category: string) {
    const terms = new Map<string, string>();
    for (let offset = 0; ; offset += 500) {
      const rows = await adminDb<{product_slug:string;terms:string}>("catalog_product_terms", `?category=eq.${category}&terms=neq.&select=product_slug,terms&order=product_slug.asc&limit=500&offset=${offset}`);
      for (const row of rows) terms.set(row.product_slug, row.terms);
      if (rows.length < 500) return terms;
    }
  }

  private meloItems() {
    if (this.meloCache && this.meloCache.until > Date.now()) return this.meloCache.items;
    const cache = { until: Date.now() + TTL_MS, items: this.loadMelo().catch(() => {
      cache.until = Date.now() + RETRY_MS;
      return [];
    }) };
    this.meloCache = cache;
    return cache.items;
  }

  private async loadMelo(): Promise<CatalogItem[]> {
    const [services, balance, [limit]] = await Promise.all([
      this.melo.services(),
      meloLiveEnabled() ? this.melo.liveBalance().catch(() => 0) : Promise.resolve(0),
      adminDb<{ max_order_cost: number; paused: boolean }>("fulfillment_limits", "?id=eq.true&select=max_order_cost,paused").catch(() => []),
    ]);
    return services.map(({ code, age, cost, units }) => {
      const displayName = `${units.toLocaleString("id-ID")} Robux`;
      const section = `Via Username ${age}`;
      return {
        code, providerServiceCode: code, providerCost: cost, serviceQuantity: units,
        fulfillmentMode: "vipayment", robloxUsername: age,
        purchasable: Boolean(limit && !limit.paused && cost <= limit.max_order_cost && cost <= balance),
        name: `${displayName} · ${section}`, displayName, section, price: sellingPrice(cost),
        category: "game", group: section, type: "Top Up", product: "Roblox", productSlug: "roblox", brand: "Roblox",
        description: age === "U18" ? "Gunakan username akun penerima dengan Verifikasi 2 Langkah aktif. Orang tua atau wali mungkin perlu menyetujui transfer di Roblox."
          : "Gunakan username akun penerima berusia 18 tahun ke atas dengan Verifikasi 2 Langkah aktif. Cek notifikasi Roblox untuk menerima transfer.",
      };
    });
  }

  private async load(category: CatalogSource | "apps", id: string, key: string) {
    const sign = createHash("md5").update(id + key).digest("hex");
    const response = await fetch(`https://vip-reseller.co.id/api/${category === "prepaid" ? "prepaid" : category === "social" ? "social-media" : "game-feature"}`, {
      method: "POST", redirect: "error", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ key, sign, type: category === "social" ? "service" : "services" }), signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error("Provider unavailable");
    const result: unknown = await response.json();
    if (!result || typeof result !== "object" || !("result" in result) || result.result !== true || !("data" in result) || !Array.isArray(result.data) || result.data.length > 50000) throw new Error("Invalid provider catalog");
    const mapped = mapCatalog(category === "prepaid" ? "prepaid" : category === "social" ? "social" : "game", result.data)
      .filter(item => supplierProvider(item.code) === "vipayment");
    const items: CatalogItem[] = mapped.filter(item => item.category === category);
    // Keep every other available provider service importable, but require a human
    // workflow when its destination fields are not supported by automatic fulfillment.
    if (category !== "social") {
      const recognized = new Set(mapped.map(item => item.code));
      const clean = (v: unknown, max = 200) => typeof v === "string" ? v.replace(/<[^>]*>/g," ").replace(/[\u0000-\u001f]/g," ").trim().slice(0,max) : "";
      const seen = new Set<string>();
      for (const value of result.data) {
        if (!value || typeof value !== "object") continue;
        const row = value as Record<string, any>;
        const code = clean(row.code,120), name = clean(row.name || row.service), group = clean(row.game || row.brand,100), cost = Number(row.price?.basic ?? row.price);
        if (row.status !== "available" || recognized.has(code) || seen.has(code) || !/^[A-Za-z0-9._-]+$/.test(code) || supplierProvider(code) !== "vipayment" || !name || !group || !Number.isSafeInteger(cost) || cost < 1) continue;
        seen.add(code);
        items.push({code,name,displayName:name,category,product:group,productSlug:group.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,""),group,type:clean(row.type),brand:group,section:group,price:sellingPrice(cost),providerCost:cost,description:clean(row.description || row.note,2000),fulfillmentMode:"manual",requiresManualReview:true});
      }
    }
    if(category === "game") items.sort((a,b)=>featuredGameSlugs.indexOf(a.productSlug)-featuredGameSlugs.indexOf(b.productSlug) || a.price-b.price || a.code.localeCompare(b.code));
    const products = [...new Set(items.map(item => item.product))].map(name => {
      const variants = items.filter(item => item.product === name);
      return { name, slug: variants[0]!.productSlug, count: variants.length, minPrice: Math.min(...variants.map(item => item.price)) };
    });
    return { source: "vipayment" as const, updatedAt: new Date().toISOString(), items, products };
  }
}
