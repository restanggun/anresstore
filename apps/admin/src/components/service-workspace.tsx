"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, RefreshCw, UserRound, X } from "lucide-react";
import { AdminDrawer } from "./admin-drawer";
import { AdminSearchBar } from "./admin-search-bar";
import { CustomerAnalytics } from "./customer-analytics";
import { AdminInput } from "./form-controls";
import { SupportWorkspace } from "./support-workspace";
import { adminRequest } from "./workspace-api";

type Customer = { id: string; full_name: string; created_at: string };
type Detail = {
  customer: {
    id: string; full_name: string; email: string | null; email_confirmed_at: string | null;
    registered_at: string; updated_at: string; registration_method: "email" | "google" | "other";
  };
  canEdit: boolean;
};
const formatter = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta",
});
const dateLabel = (date: string) => formatter.format(new Date(date)) + " WIB";
const methodLabels = { email: "Email", google: "Google", other: "Lainnya / belum tercatat" };

export function ServiceWorkspace({ kind }: { kind: "customers" | "conversations" }) {
  if (kind === "conversations") return <SupportWorkspace/>;
  return <CustomerWorkspace/>;
}

function CustomerWorkspace() {
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [selected, setSelected] = useState<Customer | null>(null);
  const [draft, setDraft] = useState("");
  const drawer = useRef<HTMLDialogElement>(null);
  const client = useQueryClient();

  const list = useQuery<{ rows: Customer[]; hasMore: boolean }>({
    queryKey: ["workspace", "customers", page],
    queryFn: ({ signal }) => adminRequest(`records/customers?page=${page}`, "GET", undefined, signal),
    refetchInterval: 15_000,
  });
  const detail = useQuery<Detail>({
    queryKey: ["customer-details", selected?.id],
    queryFn: ({ signal }) => adminRequest(`customers/${selected!.id}`, "GET", undefined, signal),
    enabled: !!selected,
  });
  const save = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => adminRequest(`customers/${id}`, "PATCH", { full_name: name }),
    onSuccess: (_, { id }) => Promise.all([
      client.invalidateQueries({ queryKey: ["workspace", "customers"] }),
      client.invalidateQueries({ queryKey: ["customer-details", id] }),
    ]),
  });

  useEffect(() => {
    const dialog = drawer.current;
    if (selected && dialog && !dialog.open) dialog.showModal();
  }, [selected]);

  const customer = detail.data?.customer;
  const keyword = searchTerm.toLowerCase();
  const rows = (list.data?.rows ?? []).filter(row =>
    row.full_name.toLowerCase().includes(keyword) || row.id.toLowerCase().includes(keyword));

  function open(customer: Customer) {
    save.reset();
    setDraft(customer.full_name);
    setSelected(customer);
  }

  return <div className="order-workspace">
    <CustomerAnalytics/>
    <section className="commerce-panel orders-panel">
      <div className="panel-title">
        <div><h2>Akun pelanggan</h2><p>Buka profil pelanggan untuk melihat detail akun.</p></div>
        <button type="button" className="outline-button" disabled={list.isFetching} onClick={() => void list.refetch()}>
          <RefreshCw size={15}/>Perbarui
        </button>
      </div>
      <AdminSearchBar label="Cari pelanggan pada halaman ini" placeholder="Cari nama atau ID pelanggan"
        value={search} appliedValue={searchTerm} onChange={setSearch} onSearch={setSearchTerm}/>
      {list.error ? <div className="workspace-error" role="alert">{list.error.message}
        <button type="button" onClick={() => void list.refetch()}>Coba lagi</button>
      </div> : list.isPending ? <p className="table-loading" role="status">Memuat pelanggan…</p> : rows.length ? (
        <div className="commerce-table-wrap">
          <table className="commerce-table order-table">
            <thead><tr><th scope="col">Pelanggan</th><th scope="col">Terdaftar</th>
              <th scope="col"><span className="sr-only">Detail</span></th></tr></thead>
            <tbody>{rows.map(row => <tr key={row.id}>
              <td><button type="button" className="invoice-link" onClick={() => open(row)}>
                {row.full_name || "Tanpa nama"}
              </button><small>{row.id}</small></td>
              <td>{dateLabel(row.created_at)}</td>
              <td><button type="button" className="square-button" aria-label={`Buka akun ${row.full_name || row.id}`}
                onClick={() => open(row)}><ArrowRight size={16}/></button></td>
            </tr>)}</tbody>
          </table>
        </div>
      ) : <div className="workspace-empty">
        <UserRound size={27} aria-hidden="true"/><h3>{searchTerm ? "Tidak ada pelanggan yang cocok pada halaman ini" : "Belum ada pelanggan"}</h3>
      </div>}
      <div className="table-footer"><span>{rows.length} akun pada halaman ini</span><div>
        <button type="button" className="outline-button" disabled={!page || list.isFetching} onClick={() => setPage(page - 1)}>Sebelumnya</button>
        <span>Halaman {page + 1}</span>
        <button type="button" className="outline-button" disabled={!list.data?.hasMore || list.isFetching} onClick={() => setPage(page + 1)}>Berikutnya</button>
      </div></div>
    </section>
    <AdminDrawer ref={drawer} className="order-dialog" aria-labelledby="customer-detail-title" onClose={() => setSelected(null)}>
      {selected && <>
        <header className="drawer-header">
          <div><span>Detail akun pelanggan</span><h2 id="customer-detail-title">{customer?.full_name || selected.full_name || "Tanpa nama"}</h2></div>
          <button type="button" className="square-button" aria-label="Tutup detail pelanggan" onClick={() => drawer.current?.close()}><X size={20}/></button>
        </header>
        <div className="drawer-content">
          <div className="detail-product">
            <span className="detail-product-icon"><UserRound size={25} aria-hidden="true"/></span>
            <div><h3>Akun terdaftar</h3><p>{customer ? methodLabels[customer.registration_method] : "Pelanggan Anres Store"}</p></div>
          </div>
          <section className="detail-section">
            <h3>Informasi akun</h3>
            <dl>
              <div><dt>ID pelanggan</dt><dd>{selected.id}</dd></div>
              <div><dt>Email</dt><dd>{customer ? customer.email || "Belum tercatat" : "—"}</dd></div>
              <div><dt>Verifikasi email</dt><dd>{customer ? customer.email_confirmed_at ? "Terverifikasi" : "Belum terverifikasi" : "—"}</dd></div>
              <div><dt>Terdaftar</dt><dd>{dateLabel(customer?.registered_at ?? selected.created_at)}</dd></div>
              <div><dt>Profil diperbarui</dt><dd>{customer ? dateLabel(customer.updated_at) : "—"}</dd></div>
            </dl>
          </section>
          {detail.isPending && <p role="status" className="table-loading">Memuat detail akun…</p>}
          {detail.error && <div className="workspace-error" role="alert">{detail.error.message}
            <button type="button" onClick={() => void detail.refetch()}>Coba lagi</button>
          </div>}
          {detail.data?.canEdit && <section className="detail-section">
            <h3>Ubah nama pelanggan</h3>
            <form className="variant-form" onSubmit={event => {
              event.preventDefault();
              save.mutate({ id: selected.id, name: draft.trim() });
            }}>
              <fieldset>
                <label>Nama pelanggan<AdminInput name="name" required maxLength={100} value={draft}
                  disabled={save.isPending} onChange={event => setDraft(event.target.value)}/></label>
                <button type="submit" className="primary-button" disabled={save.isPending || !draft.trim() || draft.trim() === customer?.full_name}>Simpan nama</button>
              </fieldset>
            </form>
            {save.isSuccess && <p className="workspace-feedback" role="status">Nama pelanggan disimpan.</p>}
            {save.error && <p className="workspace-error" role="alert">{save.error.message}</p>}
          </section>}
        </div>
      </>}
    </AdminDrawer>
  </div>;
}
