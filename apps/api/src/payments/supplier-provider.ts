export const supplierProviders = ["vipayment", "pusatpanelsmm", "melo", "digiflazz"] as const;
export type SupplierProvider = typeof supplierProviders[number];

export function supplierProvider(code: string): SupplierProvider {
  if (code.startsWith("pusatpanel.")) return "pusatpanelsmm";
  if (code.startsWith("melo.")) return "melo";
  if (code.startsWith("digiflazz.")) return "digiflazz";
  return "vipayment";
}

export function providerSupportsCategory(provider: SupplierProvider, category: string) {
  switch (provider) {
    case "pusatpanelsmm": return category === "social";
    case "melo": return category === "game";
    case "digiflazz": return category === "game" || category === "prepaid";
    case "vipayment": return category === "game" || category === "prepaid" || category === "social";
  }
}
