"use client";

import type { HostMonitorSnapshot, HostMonitorStatus } from "@anres/contracts";
import { useQuery } from "@tanstack/react-query";
import { Activity, Cpu, HardDrive, MemoryStick, RefreshCw } from "lucide-react";
import { HealthChart } from "./health-chart";
import { adminRequest } from "./workspace-api";

type Check = { name: string; count: number; severity: "critical" | "warning" };
type Operations = { at: string; status: "ok" | "attention"; checks: Check[] };

const serviceNames = {
  storefront: "Toko",
  auth: "Login",
  app: "Aplikasi",
  admin: "Dashboard admin",
  api: "API",
};

const alertNames: Record<string, string> = {
  disk_warning: "Disk terpakai 80% atau lebih",
  disk_critical: "Disk terpakai 90% atau lebih",
  cpu_sustained: "CPU minimal 85% selama 10 menit",
};

const number = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });
const date = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });
const gib = (bytes: number) => number.format(bytes / 1024 ** 3);

function HostMetrics({ snapshot }: { snapshot: HostMonitorSnapshot }) {
  const memoryUsed = snapshot.memoryTotal - snapshot.memoryAvailable;
  const metrics = [
    { name: "CPU", icon: Cpu, value: snapshot.cpuPercent, tone: snapshot.alerts.includes("cpu_sustained") ? "warning" : "normal", detail: `${snapshot.cpuCores} vCPU · Load 1 menit ${number.format(snapshot.load1)}` },
    { name: "RAM", icon: MemoryStick, value: Math.round(memoryUsed / snapshot.memoryTotal * 100), tone: "normal", detail: `${gib(memoryUsed)} dari ${gib(snapshot.memoryTotal)} GiB terpakai` },
    { name: "Disk", icon: HardDrive, value: snapshot.diskPercent, tone: snapshot.diskPercent >= 90 ? "critical" : snapshot.diskPercent >= 80 ? "warning" : "normal", detail: `${gib(snapshot.diskAvailable)} GiB tersedia dari ${gib(snapshot.diskTotal)} GiB` },
  ];

  return <div className="system-metrics">
    {metrics.map(({ name, icon: Icon, value, tone, detail }) => <div key={name} className={`system-metric ${tone}`}>
      <span><Icon size={17} aria-hidden="true"/>{name}</span>
      <strong>{value === null ? "—" : `${value}%`}</strong>
      {value !== null && <meter min={0} max={100} value={value} aria-label={`Pemakaian ${name}`}/>}
      <small>{detail}</small>
    </div>)}
  </div>;
}

export function SystemMonitor({ samples, refresh, fetching }: {
  samples: { at: number; latency: number | null }[];
  refresh: () => Promise<unknown>;
  fetching: boolean;
}) {
  const operations = useQuery<Operations>({
    queryKey: ["system-operations"],
    queryFn: ({ signal }) => adminRequest("system/operations", "GET", undefined, signal),
    refetchInterval: 60_000,
  });
  const host = useQuery<HostMonitorStatus>({
    queryKey: ["system-host"],
    queryFn: ({ signal }) => adminRequest("system/host", "GET", undefined, signal),
    refetchInterval: 60_000,
  });
  const busy = fetching || operations.isFetching || host.isFetching;
  const snapshot = host.data && host.data.status !== "unavailable" ? host.data.snapshot : null;
  const stale = Boolean(snapshot && (host.isError || host.data?.status === "stale"));
  const affectedServices = snapshot?.services.filter(service => !service.ok).length ?? 0;
  const attention = Boolean(snapshot && (snapshot.alerts.length || affectedServices));
  const checks = operations.data?.checks;
  const flaggedChecks = checks?.filter(check => check.count > 0).length ?? 0;

  return <div className="system-monitor">
    <header className="workspace-heading system-heading">
      <div><h1>Status sistem</h1><p>Pantau VPS, ketersediaan layanan, dan antrean transaksi produksi.</p></div>
      <button type="button" className="system-refresh" aria-disabled={busy} onClick={() => {
        if (!busy) void Promise.all([refresh(), operations.refetch(), host.refetch()]);
      }}>
        <RefreshCw size={15} aria-hidden="true"/>{busy ? "Memeriksa…" : "Periksa sekarang"}
      </button>
    </header>

    <section className="panel system-host" aria-labelledby="system-host-title">
      <div className="panel-heading system-section-heading">
        <div><h2 id="system-host-title">Kesehatan VPS</h2>
          <p>{snapshot ? <><time dateTime={snapshot.at}>{date.format(new Date(snapshot.at))} WIB</time> · Sampel setiap menit</> : "Pemakaian CPU, RAM, dan disk"}</p>
        </div>
        {snapshot && <span className={`system-state ${stale || attention ? "warning" : "normal"}`}>
          <Activity size={14} aria-hidden="true"/>{stale ? "Data lama" : attention ? "Perlu perhatian" : "Normal"}
        </span>}
      </div>
      {host.isPending ? <p className="system-message" role="status">Memuat data VPS…</p> : snapshot ? <div className="system-host-data">
        <div className="system-resources">
          <HostMetrics snapshot={snapshot}/>
          {stale && <p className="system-message" role="status">Sampel terbaru belum tersedia. Angka di atas berasal dari pemeriksaan terakhir.</p>}
          {snapshot.alerts.length > 0 && <ul className="system-alerts">
            {snapshot.alerts.map(alert => <li key={alert}>{alertNames[alert] ?? `${serviceNames[alert.slice(8) as keyof typeof serviceNames] ?? "Layanan"} gagal tiga kali berturut-turut`}</li>)}
          </ul>}
        </div>
        <div className="system-services">
          <div><h3>Ketersediaan layanan</h3><p>Pemeriksaan URL publik dari VPS</p></div>
          <ul role="list">
            {snapshot.services.map(service => <li key={service.id}>
              <span>{serviceNames[service.id]}</span>
              <span className={`system-state ${service.ok ? "normal" : "critical"}`}>{service.ok ? "Terjangkau" : "Gagal"}</span>
              <span className="system-latency">{service.ok ? `${service.latencyMs} ms` : service.code ? `HTTP ${service.code}` : "Tanpa respons"}</span>
            </li>)}
          </ul>
        </div>
      </div> : <p className="system-message" role="status">{host.isError ? "Data pemantauan VPS gagal dimuat." : "Pemantau VPS belum menghasilkan sampel."}</p>}
    </section>

    <HealthChart samples={samples}/>

    <section className="panel" aria-labelledby="system-operations-title">
      <div className="panel-heading system-section-heading">
        <div><h2 id="system-operations-title">Antrean operasional</h2>
          <p>{operations.data ? <>Diperiksa <time dateTime={operations.data.at}>{date.format(new Date(operations.data.at))} WIB</time></> : "Pembayaran dan pemenuhan pesanan"}</p>
        </div>
        {checks && !operations.isError && <span className={`system-state ${flaggedChecks ? "warning" : "normal"}`}>{flaggedChecks ? `${flaggedChecks} pemeriksaan perlu ditinjau` : "Tidak ada masalah"}</span>}
      </div>
      {operations.isPending ? <p className="system-message" role="status">Memeriksa database…</p> :
        operations.isError ? <p className="system-message" role="alert">{operations.error.message}</p> :
        <ul className="system-checks" role="list">
          {checks?.map(check => <li key={check.name} className={`system-check ${check.count ? check.severity : ""}`}>
            <span>{check.name}</span><strong>{number.format(check.count)}</strong>
          </li>)}
        </ul>}
    </section>
  </div>;
}
