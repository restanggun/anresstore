import { Button } from "@anres/ui";
import { storeWhatsApp } from "@/lib/store-copy";

const notes = {
  disney: [
    "Tanyakan stok ke admin sebelum membayar.",
    "Akun disediakan oleh seller.",
    "Pesanan tidak bisa dipercepat.",
    "Garansi mengikuti S&K aplikasi.",
  ],
  netflix: [
    "Akun legal paid dijamin strong.",
    "Paket 7 hari login menggunakan kode.",
    "Link login berlaku 15 menit.",
    "Pesanan bisa dipercepat tergantung antrean.",
    "Perubahan kebijakan aplikasi di luar garansi.",
    "Dengan membeli, kamu menyatakan sudah memahami ketentuan ini.",
  ],
} as const;

export function StreamingProductNotes({ slug }: { slug: string }) {
  if (slug !== "disney" && slug !== "netflix") return null;

  return (
    <section className="catalog-manual-note streaming-product-notes" aria-labelledby="streaming-notes-heading">
      <h3 id="streaming-notes-heading">Catatan sebelum membeli</h3>
      <ul>{notes[slug].map(note => <li key={note}>{note}</li>)}</ul>
      {slug === "disney" && (
        <div>
          <h4>Paket Private</h4>
          <Button asChild variant="outline">
            <a href={`${storeWhatsApp}?text=${encodeURIComponent("Halo Admin, saya mau tanya harga dan stok paket Private Disney+ Premium.")}`}>
              Tanya admin untuk harga &amp; stok
            </a>
          </Button>
        </div>
      )}
    </section>
  );
}
