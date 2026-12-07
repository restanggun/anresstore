import { Injectable, type OnModuleInit, type OnModuleDestroy } from "@nestjs/common";
import { PaymentStore } from "./payment-store";
import { VipaymentClient, type VipOrder } from "./vipayment-client";
import { PusatPanelClient, pusatPanelConfigured, pusatPanelDispatchEnabled } from "./pusat-panel-client";
import { ProviderOrderRejected } from "./provider-rejection";
import { MeloClient, meloConfigured, meloLiveEnabled, MeloOrderRequiresReview } from "./melo-client";
import { supplierProvider } from "./supplier-provider";

type Order = VipOrder & { id: string; service_quantity: number; payment_status: string; fulfillment_status: string; payment_reference: string | null; payment_mode?: "live" | "sandbox"; provider_reordered_at?: string | null };

/** Real supplier dispatch requires an atomic claim; sandbox dispatch also requires explicit opt-in. */
@Injectable()
export class FulfillmentWorker implements OnModuleInit, OnModuleDestroy {
  private store = new PaymentStore();
  private provider = new VipaymentClient();
  private pusatPanel = new PusatPanelClient();
  private melo = new MeloClient();
  private timer?: ReturnType<typeof setInterval>;
  private running = false;
  onModuleInit() {
    this.timer = setInterval(() => { void this.run().catch(() => console.warn("fulfillment.reconciliation_unavailable")); }, 60000);
    this.timer.unref();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }
  async run() {
    if (this.running) return;
    this.running = true;
    try {
      // Expire unpaid premium invoices independently from VIPayment polling.
      try { await this.store.request<number>("rpc/cancel_expired_premium_orders", "POST", {}); }
      catch { console.warn("premium.expiry_cleanup_unavailable"); }
      const pollVipayment = process.env.VIPAYMENT_STATUS_POLLING_ENABLED !== "false";
      const pollPusatPanel = pusatPanelConfigured();
      const pollMelo = meloConfigured();
      if (!pollVipayment && !pollPusatPanel && !pollMelo) return;
      // A crash after claiming may have sent the order. Never reclaim it for sending.
      await this.store.request("live_transactions?payment_mode=in.(live,sandbox)&fulfillment_status=eq.dispatching&updated_at=lt." + encodeURIComponent(new Date(Date.now() - 120000).toISOString()), "PATCH", { fulfillment_status: "unknown", updated_at: new Date().toISOString() });
      const rows = await this.store.request<Order[]>(`live_transactions?payment_mode=in.(live,sandbox)&fulfillment_mode=eq.vipayment&review_required=eq.false&payment_status=eq.paid&or=(${[
        pollVipayment ? this.providerFilter("vipayment", process.env.VIPAYMENT_FULFILLMENT_ENABLED === "true") : null,
        pollPusatPanel ? this.providerFilter("pusatpanel", pusatPanelDispatchEnabled()) : null,
        pollMelo ? this.providerFilter("melo", meloLiveEnabled()) : null,
      ].filter(Boolean).join(",")})&order=updated_at.asc&limit=20`);
      for (const row of rows) {
        try { await this.process(row); } catch { console.warn("fulfillment.order_requires_check"); }
      }
    } finally { this.running = false; }
  }
  private providerFilter(provider: "vipayment" | "pusatpanel" | "melo", dispatch: boolean) {
    const code = provider === "vipayment" ? "provider_code.not.like.pusatpanel.*,provider_code.not.like.melo.*,provider_code.not.like.digiflazz.*" : `provider_code.like.${provider}.*`;
    const ready = provider !== "melo" && process.env.VIPAYMENT_SANDBOX_FULFILLMENT_ENABLED === "true" ? "fulfillment_status.eq.ready" : "and(payment_mode.eq.live,fulfillment_status.eq.ready)";
    return `and(${code},${dispatch ? `or(fulfillment_status.eq.processing,${ready})` : "fulfillment_status.eq.processing"})`;
  }
  private async process(row: Order) {
    const supplier = supplierProvider(row.provider_code);
    if (supplier === "digiflazz") return;
    const pusatPanel = supplier === "pusatpanelsmm";
    const melo = supplier === "melo";
    const provider = pusatPanel ? this.pusatPanel : this.provider;
    if (row.fulfillment_status === "ready") {
      if (melo ? !meloLiveEnabled() : pusatPanel ? !pusatPanelDispatchEnabled() : process.env.VIPAYMENT_FULFILLMENT_ENABLED !== "true") return;
      if (row.payment_mode === "sandbox" && (melo || process.env.VIPAYMENT_SANDBOX_FULFILLMENT_ENABLED !== "true")) return;
      const [claimed] = await this.store.request<Order[]>(`rpc/${row.payment_mode === "sandbox" ? "claim_sandbox_fulfillment" : "claim_live_fulfillment"}`, "POST", { p_id: row.id });
      if (!claimed) return;
      let result;
      try { result = melo ? await this.melo.order(claimed) : await provider.order(claimed, true); }
      catch (error) {
        if (error instanceof ProviderOrderRejected) {
          const note = error.reason === "balance" ? "Saldo provider tidak mencukupi." : error.reason === "unavailable"
            ? "Ketersediaan, konfigurasi atau harga provider gagal diverifikasi sebelum pengiriman."
            : "Provider menolak pesanan atau data pengiriman tidak valid.";
          await this.save(claimed, "failed", null, note);
        } else if (error instanceof MeloOrderRequiresReview) {
          await this.save(claimed, "manual_review", null, error.message);
        } else await this.save(claimed, "unknown", null, "Hasil pengiriman belum dikonfirmasi provider.");
        return;
      }
      await this.save(claimed, result.status, result.reference, result.note);
    } else if (row.fulfillment_status === "processing") {
      const result = melo ? await this.melo.status(row) : await provider.status(row);
      await this.save(row, result.status, result.reference, result.note);
    }
  }
  private async save(row: Order, status: string, reference: string | null, note: string | null) {
    // Compare state so a delayed poll cannot overwrite a terminal result/refund.
    const attempt = row.provider_reordered_at ? `eq.${encodeURIComponent(row.provider_reordered_at)}` : "is.null";
    const supplierRef = row.provider_reference ? `eq.${encodeURIComponent(row.provider_reference)}` : "is.null";
    const updated = await this.store.request<Order[]>(`live_transactions?id=eq.${row.id}&payment_status=eq.paid&fulfillment_status=eq.${row.fulfillment_status}&provider_reordered_at=${attempt}&provider_reference=${supplierRef}`, "PATCH", {
      fulfillment_status: status, provider_failure_confirmed: status === "failed", ...(reference ? { provider_reference: reference } : {}), ...(note !== null ? { provider_note: note } : {}), updated_at: new Date().toISOString(),
    });
    if (!updated.length) throw new Error("Fulfillment state changed; manual reconciliation required");
  }
}
