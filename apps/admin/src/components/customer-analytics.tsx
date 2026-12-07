"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { LogIn, Mail, RefreshCw, UserRoundPlus, Users } from "lucide-react";
import { CustomSelect } from "./custom-select";
import { ReportDistributionChart, ReportTrendChart } from "./report-charts";
import { adminRequest } from "./workspace-api";

const number = new Intl.NumberFormat("id-ID");
const periods = {
  day: { label: "30 hari terakhir", unit: "hari", format: new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: "Asia/Jakarta" }) },
  month: { label: "12 bulan terakhir", unit: "bulan", format: new Intl.DateTimeFormat("id-ID", { month: "short", year: "numeric", timeZone: "Asia/Jakarta" }) },
} as const;

type Period = keyof typeof periods;
type CustomerAnalyticsData = {
  total: number;
  email: number;
  google: number;
  other: number;
  trend: { date: string; value: number }[];
};

export function CustomerAnalytics() {
  const [period, setPeriod] = useState<Period>("day");
  const query = useQuery<CustomerAnalyticsData>({
    queryKey: ["customer-analytics", period],
    queryFn: ({ signal }) => adminRequest(`customer-analytics?period=${period}`, "GET", undefined, signal),
    staleTime: 30_000,
  });
  const data = query.data;
  const trend = data?.trend ?? [];
  const newAccounts = data && trend.reduce((count, row) => count + row.value, 0);
  const periodInfo = periods[period];
  const formatDate = (date: string) => periodInfo.format.format(new Date(date + "T12:00:00+07:00"));
  const empty = query.isPending ? "Memuat data…" : data ? "Belum ada akun pada periode ini." : "Data belum tersedia.";
  const cards = [
    { label: "Total akun", icon: Users, value: data?.total, hint: "Semua akun terdaftar" },
    { label: "Pendaftaran baru", icon: UserRoundPlus, value: newAccounts, hint: periodInfo.label },
    { label: "Daftar lewat email", icon: Mail, value: data?.email, hint: "Sejak awal" },
    { label: "Daftar lewat Google", icon: LogIn, value: data?.google, hint: "Sejak awal" },
  ];
  const distribution = data ? [
    { name: "Email", value: data.email, color: "var(--chart-blue)" },
    { name: "Google", value: data.google, color: "var(--chart-pink)" },
    ...(data.other ? [{ name: "Lainnya / belum tercatat", value: data.other, color: "var(--chart-slate)" }] : []),
  ] : [];

  return <div className="commerce-dashboard">
    <div className="workspace-heading">
      <div><h1>Pelanggan</h1><p>Lihat pertumbuhan akun dan metode pendaftaran pelanggan.</p></div>
      <div className="heading-actions">
        <button type="button" className="square-button" aria-label="Perbarui statistik pelanggan" disabled={query.isFetching}
          onClick={() => void query.refetch()}>
          <RefreshCw size={16} className={query.isFetching ? "spinning" : ""}/>
        </button>
      </div>
    </div>
    {query.error && <div className="workspace-error" role="alert">{query.error.message}
      <button type="button" onClick={() => void query.refetch()}>Coba lagi</button>
    </div>}
    <div className="commerce-metrics">
      {cards.map(({ label, icon: Icon, value, hint }) => <div className="commerce-metric" key={label}>
        <div><span>{label}</span><Icon size={18} aria-hidden="true"/></div>
        <strong>{value === undefined ? (query.isPending ? "…" : "—") : number.format(value)}</strong>
        <small>{hint}</small>
      </div>)}
    </div>
    <div className="commerce-chart-grid">
      <section className="commerce-panel trend-panel">
        <div className="panel-title">
          <div><h2>Tren pendaftaran</h2><p>Akun baru per {periodInfo.unit} · WIB</p></div>
          <CustomSelect aria-label="Periode pendaftaran" value={period} onChange={event => setPeriod(event.target.value as Period)}>
            <option value="day">Harian · 30 hari terakhir</option>
            <option value="month">Bulanan · 12 bulan terakhir</option>
          </CustomSelect>
        </div>
        <div className="chart-total"><strong>{newAccounts === undefined ? "—" : number.format(newAccounts)}</strong><span>{periodInfo.label}</span></div>
        <div className="commerce-chart">
          {newAccounts ? <ReportTrendChart rows={trend} metric="value" label="Akun baru" formatDate={formatDate}
            formatValue={number.format} showDots={period === "month"}/> : <div className="chart-placeholder">{empty}</div>}
        </div>
      </section>
      <section className="commerce-panel distribution-panel">
        <div className="panel-title"><div><h2>Metode pendaftaran</h2><p>Metode pertama dari semua akun</p></div></div>
        <ReportDistributionChart rows={distribution} unit="akun" emptyMessage={data ? "Belum ada akun terdaftar." : empty}/>
      </section>
    </div>
    {trend.length > 0 && <details className="commerce-panel report-daily">
      <summary id="customer-registration-breakdown">Rincian pendaftaran per {periodInfo.unit}</summary>
      <div className="commerce-table-wrap" tabIndex={0} role="region" aria-labelledby="customer-registration-breakdown">
        <table className="commerce-table">
          <thead><tr><th scope="col">{period === "day" ? "Tanggal" : "Bulan"}</th><th scope="col" className="numeric">Akun baru</th></tr></thead>
          <tbody>{trend.map(row => <tr key={row.date}><th scope="row">{formatDate(row.date)}</th>
            <td className="numeric">{number.format(row.value)}</td></tr>)}</tbody>
        </table>
      </div>
    </details>}
  </div>;
}
