export class ProviderOrderRejected extends Error {
  constructor(readonly reason: "balance" | "rejected" | "unavailable") {
    super("Provider confirmed no order was created");
  }
}

export function insufficientProviderBalance(message: unknown): boolean {
  return typeof message === "string" && /^(?:saldo (?:anda )?(?:tidak cukup|tidak mencukupi|kurang|tidak tersedia)|(?:insufficient|not enough) balance|balance not enough)[.!]?$/i.test(message.trim());
}
