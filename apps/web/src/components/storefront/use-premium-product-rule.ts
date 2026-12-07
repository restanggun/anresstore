import { useEffect, useState } from "react";
import { apiUrl } from "@/lib/auth-api";

type Rule = { access_type: string; duration_days: number; guarantee_days: number; guarantee_terms: string; updated_at: string };
export type PremiumRuleState = { rule: Rule | null; error: string };

export function usePremiumProductRule(code?: string): PremiumRuleState {
  const [result, setResult] = useState<(PremiumRuleState & { code: string }) | null>(null);

  useEffect(() => {
    if (!code) return;
    const controller = new AbortController();
    void fetch(`${apiUrl}/premium-orders/product/${code.slice(8)}`, { credentials: "include", cache: "no-store", signal: controller.signal })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(typeof data?.message === "string" ? data.message : "Ketentuan paket belum tersedia.");
        if (!controller.signal.aborted) setResult({ code, rule: data, error: "" });
      }).catch((cause: unknown) => {
        if (!controller.signal.aborted) setResult({ code, rule: null, error: cause instanceof Error ? cause.message : "Ketentuan paket belum tersedia." });
      });
    return () => controller.abort();
  }, [code]);

  return result && result.code === code ? result : { rule: null, error: "" };
}
