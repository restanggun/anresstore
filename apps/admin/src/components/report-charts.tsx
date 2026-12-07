import { CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const number = new Intl.NumberFormat("id-ID");
const compact = new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 1 });
export const chartTooltip = { borderRadius: 8, borderColor: "var(--border)", backgroundColor: "var(--surface)" };

type TrendProps<T extends { date: string }> = {
  rows: T[];
  metric: Extract<keyof T, string>;
  label: string;
  formatDate: (date: string) => string;
  formatValue: (value: number) => string;
  showDots?: boolean;
  allowNegative?: boolean;
  describedBy?: string;
};

export function ReportTrendChart<T extends { date: string }>({
  rows, metric, label, formatDate, formatValue, showDots, allowNegative, describedBy,
}: TrendProps<T>) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={rows} margin={{ top: 14, right: 16, bottom: 0, left: 0 }}
        aria-label={"Grafik garis " + label} aria-describedby={describedBy}>
        <CartesianGrid vertical={false} stroke="#e9eef2" strokeDasharray="3 4"/>
        <XAxis dataKey="date" tickFormatter={formatDate} axisLine={false} tickLine={false} minTickGap={35}
          tick={{ fill: "var(--muted)", fontSize: 12 }} dy={8}/>
        <YAxis width={52} tickFormatter={compact.format} allowDecimals={false} axisLine={false} tickLine={false}
          tick={{ fill: "var(--muted)", fontSize: 12 }} domain={allowNegative ? ["auto", "auto"] : [0, (max: number) => Math.max(max, 1)]}/>
        <Tooltip contentStyle={chartTooltip} labelFormatter={value => formatDate(String(value))}
          formatter={value => [formatValue(Number(value)), label]}/>
        <Line type="monotoneX" dataKey={metric} stroke="var(--chart-blue)" strokeWidth={3} strokeLinecap="round"
          strokeLinejoin="round" dot={showDots ? { r: 3, fill: "var(--surface)", strokeWidth: 2 } : false}
          activeDot={{ r: 5 }} isAnimationActive={false}/>
      </LineChart>
    </ResponsiveContainer>
  );
}

export function ReportDistributionChart({ rows, unit, emptyMessage }: {
  rows: { name: string; value: number; color: string }[];
  unit: string;
  emptyMessage: string;
}) {
  const pieRows = rows.filter(row => row.value > 0);
  if (!pieRows.length) return <div className="distribution-empty">{emptyMessage}</div>;
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  return <>
    <div className="donut-wrap" aria-hidden="true">
      <ResponsiveContainer width="100%" height={204}>
        <PieChart accessibilityLayer={false}>
          <Pie data={pieRows} dataKey="value" nameKey="name" innerRadius={65} outerRadius={87}
            paddingAngle={4} cornerRadius={2} stroke="none" isAnimationActive={false}>
            {pieRows.map(row => <Cell key={row.name} fill={row.color}/>)}
          </Pie>
          <Tooltip contentStyle={chartTooltip} formatter={value => number.format(Number(value))}/>
        </PieChart>
      </ResponsiveContainer>
      <div className="donut-center"><strong>{number.format(total)}</strong><span>{unit}</span></div>
    </div>
    <div className="chart-legend">
      {rows.map(row => <div key={row.name}><span><i aria-hidden="true" style={{ background: row.color }}/>{row.name}</span>
        <strong>{number.format(row.value)}</strong></div>)}
    </div>
  </>;
}
