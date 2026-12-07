import { ProviderOrderRejected } from "./provider-rejection";
import type { VipOrder, VipResult } from "./vipayment-client";

const endpoint = "https://api.melostore.id/api/v1/h2h";
const prefix = "melo.";
const brands = [[6118, "18+", "adult"], [6119, "U18", "u18"]] as const;
type Age = typeof brands[number][1];
type MeloOrder = VipOrder & { id: string; provider_reordered_at?: string | null };
type MeloSku = { code: string; age: Age; units: number; cost: number };
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const skuPattern = /^[a-zA-Z0-9_-]{1,75}$/;
const orderCode = /^melo\.(adult|u18)\.([a-zA-Z0-9_-]{1,75})$/;
export const robloxUsername = /^[A-Za-z0-9_]{3,20}$/;
export const isMeloCode = (code: string) => code.startsWith(prefix);
export const meloConfigured = () => Boolean(process.env.MELO_H2H_API_KEY?.trim() && process.env.MELO_H2H_SECRET_KEY?.trim());
export const meloEnabled = () => process.env.MELO_H2H_ENABLED === "true" && meloConfigured();
export const meloLiveEnabled = () => meloEnabled() && process.env.MELO_H2H_SANDBOX_MODE === "false";

export class MeloOrderRequiresReview extends Error {}

function object(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

export class MeloClient {
  private async request(path: string, input?: Record<string, unknown>) {
    const key = process.env.MELO_H2H_API_KEY?.trim();
    const secret = process.env.MELO_H2H_SECRET_KEY?.trim();
    if (!key || !secret) throw new Error("Melo is unavailable");
    const response = await fetch(`${endpoint}${path}`, {
      method: input ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(12000),
      headers: { Accept: "application/json", "X-API-Key": key, "X-Secret-Key": secret,
        ...(input ? { "Content-Type": "application/json" } : {}) },
      ...(input ? { body: JSON.stringify(input) } : {}),
    });
    const reader = response.body?.getReader();
    if (!reader) throw new Error("Melo returned an empty response");
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 2 * 1024 * 1024) throw new Error("Melo response exceeds size limit");
        chunks.push(value);
      }
    } finally { await reader.cancel().catch(() => {}); }
    const result = object(JSON.parse(Buffer.concat(chunks).toString("utf8")));
    if (!result) throw new Error("Invalid Melo response");
    return { ok: response.ok && result.success === true, status: response.status, result, data: object(result.data) };
  }

  async services(): Promise<MeloSku[]> {
    const results = await Promise.all(brands.map(async ([brand, age, ageCode]) => {
      const { ok, result } = await this.request(`/pricelists?brand_id=${brand}&limit=500`);
      if (!ok || !Array.isArray(result.data) || result.data.length > 500 || object(object(result.meta)?.pagination)?.has_more === true)
        throw new Error("Melo Roblox catalog unavailable");
      return result.data.flatMap(value => {
        const row = object(value);
        if (!row || row.brand_id !== brand || row.status !== "active" || typeof row.sku_code !== "string" || !skuPattern.test(row.sku_code) ||
            typeof row.price !== "number" || !Number.isSafeInteger(row.price) || row.price <= 0 || row.price > 100000000 || typeof row.name !== "string") return [];
        const denomination = /^(\d{3,4})\s+Robux$/i.exec(row.name.trim());
        const units = Number(denomination?.[1]);
        return units >= 100 && units <= 5000 && units % 100 === 0 ? [{ code: `${prefix}${ageCode}.${row.sku_code}`, age, units, cost: row.price }] : [];
      });
    }));
    const rows = results.flat();
    const counts = new Map<string, number>();
    for (const row of rows) counts.set(row.code, (counts.get(row.code) ?? 0) + 1);
    return rows.filter(row => counts.get(row.code) === 1);
  }

  async liveBalance() {
    const { ok, data } = await this.request("/profile");
    const balance = data?.h2h_balance;
    if (!ok || data?.is_sandbox_mode !== false || typeof balance !== "number" || !Number.isFinite(balance) || balance < 0)
      throw new Error("Melo production balance unavailable");
    return balance;
  }

  private buyerReference(order: MeloOrder) {
    return `anres-${order.id}-${order.provider_reordered_at ? 2 : 1}`;
  }

  async order(order: MeloOrder): Promise<VipResult> {
    const sku = orderCode.exec(order.provider_code)?.[2];
    if (!meloLiveEnabled() || order.category !== "game" || !sku ||
        !robloxUsername.test(order.target) || order.target_zone || !Number.isSafeInteger(order.provider_cost) || order.provider_cost <= 0)
      throw new ProviderOrderRejected("unavailable");
    const balance = await this.liveBalance().catch(() => { throw new ProviderOrderRejected("unavailable"); });
    if (balance < order.provider_cost) throw new ProviderOrderRejected("balance");
    const input = { sku_code: sku, customer_target: order.target, additional_data: { additional_information: true },
      buyer_trx_id: this.buyerReference(order), max_price: order.provider_cost, sandbox_mode: false };
    const reply = await this.request("/transaction", input).catch(() => null);
    if (reply?.ok) return this.parse(reply.data, order);
    if (reply?.status === 422 && reply.result.success === false && !reply.data) {
      if (reply.result.retryable === false || reply.result.error_code === "RECIPIENT_LIMIT_REACHED")
        throw new MeloOrderRequiresReview("Akun Roblox belum dapat menerima transfer. Hubungi CS untuk pemeriksaan.");
      throw new ProviderOrderRejected("rejected");
    }
    return this.status(order);
  }

  async status(order: MeloOrder): Promise<VipResult> {
    const reference = order.provider_reference || this.buyerReference(order);
    const { ok, data } = await this.request(`/transaction/${encodeURIComponent(reference)}`);
    if (!ok) throw new Error("Melo order outcome unconfirmed");
    return this.parse(data, order);
  }

  private parse(data: Record<string, unknown> | undefined, order: MeloOrder): VipResult {
    const code = orderCode.exec(order.provider_code);
    if (!code || !data || typeof data.id !== "string" || !uuid.test(data.id) || data.buyer_trx_id !== this.buyerReference(order) ||
        data.sku_code !== code[2] || typeof data.customer_target !== "string" ||
        data.customer_target.toLowerCase() !== order.target.toLowerCase() || data.is_sandbox !== false ||
        (order.provider_reference && data.id !== order.provider_reference)) throw new Error("Melo response does not match the order");
    const reference = data.id;
    const delivered = data.robux_delivered;
    if (data.status === "pending" || data.status === "processing") {
      const note = code[1] === "u18"
        ? "Cek notifikasi Roblox. Orang tua atau wali mungkin perlu menyetujui transfer di Roblox."
        : "Cek dan terima transfer Robux dari notifikasi di akun Roblox.";
      return { reference, status: "processing", note };
    }
    if (data.status === "success" && (!data.fulfillment_status || data.fulfillment_status === "delivered") &&
        (delivered == null || delivered === order.service_quantity))
      return { reference, status: "completed", note: "Pengiriman Robux dikonfirmasi Melo." };
    if (data.status === "failed" && data.retryable !== false && data.fulfillment_status === "not_delivered" && delivered === 0)
      return { reference, status: "failed", note: "Melo mengonfirmasi Robux belum terkirim." };
    if (data.status === "success" || data.status === "failed")
      return { reference, status: "manual_review", note: "Hasil transfer Robux perlu diperiksa. Hubungi CS jika Robux belum masuk." };
    throw new Error("Unknown Melo order status");
  }
}
