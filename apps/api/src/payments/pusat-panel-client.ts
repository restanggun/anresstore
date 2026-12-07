import { insufficientProviderBalance, ProviderOrderRejected } from "./provider-rejection";
import type { VipOrder, VipResult } from "./vipayment-client";

const endpoint = "https://pusatpanelsmm.com/api/json.php";
const prefix = "pusatpanel.";
const numericId = /^[1-9]\d{0,29}$/;

export const isPusatPanelCode = (code: string) => code.startsWith(prefix);
export const pusatPanelCatalogEnabled = () => process.env.SOCIAL_CATALOG_PROVIDER === "pusatpanelsmm";
export const pusatPanelConfigured = () => !!process.env.PUSAT_PANEL_SMM_API_KEY?.trim() && !!process.env.PUSAT_PANEL_SMM_SECRET_KEY?.trim();
export const pusatPanelDispatchEnabled = () => process.env.PUSAT_PANEL_SMM_FULFILLMENT_ENABLED === "true" && pusatPanelConfigured();

const object = (value: unknown) => value && typeof value === "object" && !Array.isArray(value)
  ? value as Record<string, unknown> : undefined;
const positiveInt = (value: unknown) => typeof value === "number" || typeof value === "string" && /^\d+$/.test(value)
  ? Number(value) : NaN;
const idString = (value: unknown) => typeof value === "string" || typeof value === "number" && Number.isSafeInteger(value)
  ? String(value) : "";

export class PusatPanelClient {
  private async request(action: string, fields: Record<string, string> = {}, maxBytes = 65536) {
    const apiKey = process.env.PUSAT_PANEL_SMM_API_KEY?.trim();
    const secretKey = process.env.PUSAT_PANEL_SMM_SECRET_KEY?.trim();
    if (!apiKey || !secretKey) throw new Error("Pusat Panel credentials unavailable");
    const response = await fetch(endpoint, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(25000),
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({ ...fields, api_key: apiKey, secret_key: secretKey, action }),
    });
    if (!response.ok || !response.body) throw new Error("Pusat Panel response unavailable");
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) throw new Error("Pusat Panel response too large");
        chunks.push(value);
      }
    } finally { await reader.cancel().catch(() => {}); }
    const result = object(JSON.parse(Buffer.concat(chunks).toString("utf8")));
    if (!result) throw new Error("Invalid Pusat Panel response");
    return result;
  }

  async services() {
    const result = await this.request("services", {}, 8 * 1024 * 1024);
    if (result.status !== true || !Array.isArray(result.data) || result.data.length > 50000) throw new Error("Invalid Pusat Panel catalog");
    const services = result.data.flatMap(value => {
      const row = object(value);
      const id = idString(row?.id), price = positiveInt(row?.price), min = positiveInt(row?.min), max = positiveInt(row?.max);
      if (!row || !numericId.test(id) || !Number.isSafeInteger(price) || price < 1 ||
          !Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min < 1 || max < min || min > 10000000 ||
          typeof row.name !== "string" || typeof row.category !== "string") return [];
      const label = `${row.category} ${row.name}`;
      const repost = /^(?:(?:Instagram|TikTok) - Repost|Twitter - Retweets)$/i.test(row.category);
      const playlistPlays = /^Spotify - Premium Plays$/i.test(row.category) && /\bplaylist plays\b/i.test(row.name);
      if (!(repost || playlistPlays || /followers?|likes?|views?|shares?|impressions?|saves?|subscribers?|members?|reactions?/i.test(label)) ||
          /comments?|komen|mentions?|poll|(?:auto|mass)\s*(?:likes?|views?)|drip.feed/i.test(label)) return [];
      return [{ id: prefix + id, name: row.name, category: row.category, price: { basic: price }, min,
        max: Math.min(max,10000000), note: row.note, status: "available" }];
    });
    const ids = new Map<string,number>();
    for (const service of services) ids.set(service.id, (ids.get(service.id) ?? 0) + 1);
    return services.filter(service => ids.get(service.id) === 1);
  }

  async balance(): Promise<number> {
    const profile = await this.request("profile");
    const value = object(profile.data)?.balance;
    const balance = typeof value === "number" || typeof value === "string" && /^\d+(?:\.\d{1,2})?$/.test(value) ? Number(value) : NaN;
    if (profile.status !== true || !Number.isFinite(balance) || balance < 0) throw new Error("Invalid Pusat Panel balance");
    return balance;
  }

  async order(order: VipOrder): Promise<VipResult> {
    const service = order.provider_code.slice(prefix.length);
    const quantity = order.service_quantity ?? 0;
    if (!pusatPanelDispatchEnabled() || order.category !== "social" || !isPusatPanelCode(order.provider_code) ||
        !numericId.test(service) || !Number.isSafeInteger(quantity) || quantity < 1 || order.target_zone ||
        !order.target || order.target.length > 200 || /[\u0000-\u001f]/.test(order.target)) throw new ProviderOrderRejected("unavailable");
    try {
      const entry = (await this.services()).find(item => item.id === order.provider_code);
      if (!entry || entry.min > quantity || entry.max < quantity || Math.ceil(entry.price.basic * quantity / 1000) > order.provider_cost)
        throw new Error("Pusat Panel offer changed");
      const balance = await this.balance();
      if (balance < Math.ceil(entry.price.basic * quantity / 1000)) throw new ProviderOrderRejected("balance");
    } catch (error) {
      throw error instanceof ProviderOrderRejected ? error : new ProviderOrderRejected("unavailable");
    }
    const result = await this.request("order", { service, data: order.target, quantity: String(quantity) });
    const data = object(result.data);
    const reference = idString(data?.id);
    if (result.status === true && numericId.test(reference)) return { reference, status: "processing", note: "Pesanan diterima Pusat Panel SMM." };
    if (result.status === false && data && !("id" in data) && typeof data.msg === "string" && data.msg.trim()) {
      throw new ProviderOrderRejected(insufficientProviderBalance(data.msg) ? "balance" : "rejected");
    }
    throw new Error("Pusat Panel order outcome unknown");
  }

  async status(order: VipOrder): Promise<VipResult> {
    const reference = order.provider_reference ?? "";
    if (order.category !== "social" || !numericId.test(reference)) throw new Error("Invalid Pusat Panel reference");
    const result = await this.request("status", { id: reference });
    const data = object(result.data);
    if (result.status !== true || typeof data?.status !== "string") throw new Error("Pusat Panel status unconfirmed");
    const status = data.status.trim().toLowerCase();
    if (["pending", "processing", "in progress"].includes(status)) return { reference, status: "processing", note: "Pesanan sedang diproses Pusat Panel SMM." };
    const remains = positiveInt(data.remains);
    if (status === "success" && remains === 0) return { reference, status: "completed", note: "Pesanan selesai di Pusat Panel SMM." };
    if (["error", "canceled", "cancelled"].includes(status) && remains === order.service_quantity)
      return { reference, status: "failed", note: "Pusat Panel SMM mengonfirmasi seluruh unit belum terkirim." };
    if (["partial", "success", "error", "canceled", "cancelled"].includes(status))
      return { reference, status: "manual_review", note: "Periksa jumlah unit yang sudah dikirim Pusat Panel SMM." };
    throw new Error("Unknown Pusat Panel status");
  }
}
