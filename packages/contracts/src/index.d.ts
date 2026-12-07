/** Kontrak tipe bersama; tidak ada runtime export. Nilai rupiah selalu integer. */
export type Rupiah = number;
export type PaymentStatus = "pending" | "paid" | "expired" | "failed";
export type FulfillmentStatus = "pending" | "processing" | "succeeded" | "failed";
export type RefundStatus = "none" | "pending" | "succeeded" | "failed";
export interface HealthResponse {
  status: "ok";
  service: "anres-api";
  timestamp: string;
}

export interface HostMonitorSnapshot {
  at: string;
  cpuPercent: number | null;
  cpuCores: number;
  load1: number;
  memoryTotal: number;
  memoryAvailable: number;
  diskTotal: number;
  diskAvailable: number;
  diskPercent: number;
  services: {
    id: "storefront" | "auth" | "app" | "admin" | "api";
    ok: boolean;
    code: number | null;
    latencyMs: number;
  }[];
  alerts: string[];
}

export type HostMonitorStatus =
  | { status: "unavailable" }
  | { status: "current" | "stale"; snapshot: HostMonitorSnapshot };
