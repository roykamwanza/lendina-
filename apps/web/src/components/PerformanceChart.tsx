"use client";
import { useEffect, useRef, useState } from "react";
import { compact, money, monthName } from "@/lib/format";

type Row = { month: string; paid_out: number; loans: number; fees: number; collected: number; payments: number; principal: number; interest: number; penalty: number };
const COLOR: Record<string, string> = { paid_out: "#ffffff", collected: "#9fb6d3", interest: "#d6e0ec" };

export function PerformanceChart({ rows, view, currency }: { rows: Row[]; view: "paid_out" | "collected" | "interest"; currency: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { w: W, h: H } = size;
  const L = 54, R = 8, T = 26, B = 30, iw = Math.max(1, W - L - R), ih = Math.max(1, H - T - B), n = rows.length || 1;
  const mx = Math.max(1, ...rows.map((r) => r[view]));
  const mag = Math.pow(10, Math.floor(Math.log10(mx)));
  const step = [1, 2, 2.5, 5, 10].map((x) => x * mag).find((x) => mx / x <= 4) || mag * 10;
  const top = Math.ceil(mx / step) * step;
  const y = (v: number) => T + ih - (v / top) * ih;
  const gw = iw / n, bw = Math.max(8, Math.min(46, gw * 0.56)), labels = gw >= 38;
  const ticks: number[] = [];
  for (let v = 0; v <= top + 1e-9; v += step) ticks.push(v);
  const r = hover != null ? rows[hover] : null;
  const detail: [string, string][] = !r ? [] : view === "paid_out"
    ? [[`${r.loans} loan${r.loans === 1 ? "" : "s"} paid out`, ""], ["Fees charged", money(r.fees, currency)]]
    : view === "collected"
      ? [["Principal", money(r.principal, currency)], ["Interest", money(r.interest, currency)], ["Penalties", money(r.penalty, currency)], [`${r.payments} payment${r.payments === 1 ? "" : "s"}`, ""]]
      : [["Interest", money(r.interest, currency)], ["Penalties", money(r.penalty, currency)], ["Fees charged", money(r.fees, currency)]];
  const tipX = hover != null ? Math.max(0, Math.min(W - 200, L + gw * hover + gw / 2 - 100)) : 0;

  return (
    <div className="fig" ref={ref} onPointerLeave={() => setHover(null)}>
      {W > 0 && (
        <svg role="img" aria-label="Monthly chart">
          <text x={L - 8} y={12} textAnchor="end" fill="#9fb0c6" fontSize={11}>{currency}</text>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={`rgb(255 255 255/${v ? 0.1 : 0.3})`} />
              <text x={L - 8} y={y(v) + 4} textAnchor="end" fill="#9fb0c6">{compact(v)}</text>
            </g>
          ))}
          {rows.map((row, i) => {
            const cx = L + gw * i + gw / 2, h = Math.max(row[view] ? 2 : 0, T + ih - y(row[view]));
            return (
              <g key={row.month}>
                <rect x={cx - bw / 2} y={T + ih - h} width={bw} height={h} rx={4} fill={COLOR[view]} opacity={hover == null || hover === i ? 1 : 0.45} />
                {labels && row[view] > 0 && <text x={cx} y={T + ih - h - 7} textAnchor="middle" fill="#fff" fontWeight={600} fontSize={11.5}>{compact(row[view])}</text>}
                <text x={cx} y={H - 9} textAnchor="middle" fill={i === n - 1 ? "#fff" : "#9fb0c6"} fontWeight={i === n - 1 ? 600 : 500}>{gw < 34 && i % 2 ? "" : monthName(row.month)}</text>
                <rect x={L + gw * i} y={T} width={gw} height={ih + B - 4} fill="transparent" style={{ cursor: "pointer" }}
                  onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)} />
              </g>
            );
          })}
        </svg>
      )}
      {r && (
        <div className="ctip" style={{ left: tipX, top: 0 }}>
          <b>{monthName(r.month, true)}</b>
          <strong>{money(r[view], currency)}</strong>
          {detail.map(([a, b]) => <div key={a}><span>{a}</span><span>{b}</span></div>)}
        </div>
      )}
    </div>
  );
}
