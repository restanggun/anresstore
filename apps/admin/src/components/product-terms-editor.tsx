"use client";

import { useId, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminTextarea } from "./form-controls";
import { adminRequest } from "./workspace-api";

export function ProductTermsEditor({ category, slug, canWrite }: { category: string; slug: string; canWrite: boolean }) {
  const id = useId();
  const client = useQueryClient();
  const path = `products/${category}/${slug}/terms`;
  const queryKey = ["product-terms", category, slug];
  const query = useQuery<{terms: string}>({ queryKey, queryFn: () => adminRequest(path), staleTime: 0 });
  const save = useMutation({
    mutationFn: (terms: string): Promise<{ terms: string }> => adminRequest(path, "POST", { terms }),
    onSuccess: data => client.setQueryData(queryKey, data),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canWrite || save.isPending) return;
    save.mutate(String(new FormData(event.currentTarget).get("terms") ?? ""));
  }

  return <section className="variant-promotion">
    <h3 id={`${id}-heading`}>Syarat &amp; ketentuan produk</h3>
    {query.isPending ? <p role="status">Memuat syarat dan ketentuan…</p> : query.isError ? <p role="alert">{query.error.message}</p> :
      <form className="variant-form" aria-labelledby={`${id}-heading`} onSubmit={submit}>
        <fieldset disabled={save.isPending || !canWrite}>
          <legend>Semua varian produk ini</legend>
          <label htmlFor={`${id}-terms`}>Ketentuan tambahan</label>
          <AdminTextarea id={`${id}-terms`} name="terms" rows={4} maxLength={3000} defaultValue={query.data.terms} aria-describedby={`${id}-help`}/>
          <p id={`${id}-help`} className="field-note">Maksimal 3.000 karakter. Kosongkan untuk memakai ketentuan bawaan saja.</p>
          {canWrite && <button className="outline-button" type="submit" disabled={save.isPending}>{save.isPending ? "Menyimpan…" : "Simpan S&K"}</button>}
        </fieldset>
        {save.isError && <p className="workspace-feedback" role="alert">{save.error.message}</p>}
        {save.isSuccess && <p className="workspace-feedback" role="status">Syarat dan ketentuan disimpan.</p>}
      </form>}
  </section>;
}
