import { ChevronDown, FileText, ShieldCheck } from "lucide-react";
import type { PremiumRuleState } from "./use-premium-product-rule";
import styles from "./product-terms.module.css";

const categoryTerms: Readonly<Record<string, string>> = {
  game: "Periksa nominal, ID pemain atau username, serta server jika diminta. Untuk voucher, pastikan region akun sesuai dengan paket yang dipilih.",
  prepaid: "Periksa nomor tujuan atau ID pelanggan, operator, serta nominal sebelum membayar.",
  social: "Periksa tautan atau username dan jumlah layanan yang dipilih. Pastikan target bisa diakses sesuai keterangan layanan.",
  apps: "Periksa jenis akses, durasi, dan email penerima. Baca ketentuan akses dan garansi yang tercantum pada paket.",
  tasks: "Periksa detail pengerjaan, jumlah, tenggat, dan revisi sebelum mengirim pesanan.",
};

function InformationCard({ title, paragraphs, kind }: { title: string; paragraphs: string[]; kind: "description" | "warranty" }) {
  const length = paragraphs.reduce((total, text) => total + text.length, 0);
  const lines = paragraphs.reduce((total, text) => total + text.split(/\r?\n/).length, 0);
  const Icon = kind === "warranty" ? ShieldCheck : FileText;
  const header = <>
    <span className={styles.icon}><Icon size={18} aria-hidden="true"/></span>
    <span>{title}</span>
  </>;
  const content = <div className={styles.copy}>
    {paragraphs.map((text, index) => <p key={index}>{text}</p>)}
  </div>;

  if (length <= 175 && lines <= 3) return <section className={styles.card} data-kind={kind}>
    <h3 className={styles.header}>{header}</h3>
    {content}
  </section>;
  return <details className={styles.card} data-kind={kind}>
    <summary className={styles.header}>{header}<ChevronDown className={styles.chevron} size={17} aria-hidden="true"/></summary>
    {content}
  </details>;
}

export function ProductTerms({ category, terms, description, variant, premium }: {
  category: string; terms?: string; description?: string; variant?: string; premium?: PremiumRuleState;
}) {
  const rule = premium?.rule;
  const access = rule?.access_type === "private" ? "Privat" : rule?.access_type === "sharing" ? "Berbagi" : "Lainnya";
  const descriptionText = description?.trim() || (variant ? `Varian yang dipilih: ${variant}.` : "Pilih varian untuk melihat keterangan paket.");
  const descriptions = rule ? [descriptionText, `Jenis akses ${access}. Durasi ${rule.duration_days} hari.`] : [descriptionText];
  const conditions = [categoryTerms[category] ?? "Periksa varian dan rincian pesanan sebelum membayar."];
  if (terms?.trim()) conditions.push(terms.trim());
  if (rule) {
    conditions.push(rule.guarantee_days > 0 ? `Masa garansi ${rule.guarantee_days} hari sejak pesanan dikirim.` : "Paket ini tidak memiliki masa garansi.");
    if (rule.guarantee_terms?.trim()) conditions.push(rule.guarantee_terms.trim());
  } else if (category === "apps") {
    conditions.push(variant ? premium?.error || "Memuat ketentuan garansi paket…" : "Pilih paket untuk melihat masa garansi dan ketentuan klaim.");
  } else if (!terms?.trim()) {
    conditions.push("Garansi khusus belum tercantum untuk produk ini.");
  }

  return <section className={styles.cards} aria-label="Informasi produk">
    <InformationCard title="Deskripsi produk" paragraphs={descriptions} kind="description"/>
    <InformationCard title="Syarat & ketentuan garansi" paragraphs={conditions} kind="warranty"/>
  </section>;
}
