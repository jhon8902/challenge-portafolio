"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  Building2, Zap, Wifi, House, CreditCard, GraduationCap, HeartPulse,
  ShieldCheck, Receipt, X, Check, Pencil, Trash2, Wallet,
} from "lucide-react";
import {
  CATEGORIES, FREQUENCIES, addMonths, compactMoney, dueText, formatDate,
  money, monthName, statusOf, sum,
} from "../lib/model.mjs";

const categoryIcons = {
  administracion: Building2,
  servicios: Zap,
  planes: Wifi,
  vivienda: House,
  creditos: CreditCard,
  educacion: GraduationCap,
  salud: HeartPulse,
  seguros: ShieldCheck,
  otros: Receipt,
};

export function CategoryIcon({ category, small = false }) {
  const Icon = categoryIcons[category] || Receipt;
  const color = CATEGORIES[category]?.color || "#888";
  return (
    <span className={`category-icon ${small ? "small" : ""}`} style={{ color, background: `${color}16` }} aria-hidden="true">
      <Icon size={small ? 17 : 21} strokeWidth={1.8} />
    </span>
  );
}

export function Modal({ title, description, onClose, children, busy = false, wide = false }) {
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal ${wide ? "wide" : ""}`}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy) {
          const r = ref.current.getBoundingClientRect();
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) onClose();
        }
      }}
    >
      <div className="modal-inner">
        <div className="modal-header">
          <div>
            <h2 id={titleId}>{title}</h2>
            {description && <p>{description}</p>}
          </div>
          <button type="button" className="icon-button" onClick={onClose} disabled={busy} aria-label="Cerrar">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function Status({ bill, today }) {
  const status = statusOf(bill, today);
  return <span className={`status ${status}`}>{status === "paid" ? "Pagado" : dueText(bill.dueDate, today)}</span>;
}

export function CreditProgress({ credit }) {
  const remaining = credit.total - credit.paid;
  const percent = Math.round((credit.paid / credit.total) * 100);
  return (
    <div className="credit-progress">
      <span>
        {remaining === 0
          ? `Crédito finalizado · ${credit.total} de ${credit.total} cuotas pagadas`
          : `Cuota ${credit.paid + 1} de ${credit.total} · ${remaining === 1 ? "Queda 1 cuota" : `Quedan ${remaining} cuotas`}`}
      </span>
      <progress value={credit.paid} max={credit.total} aria-label={`${credit.paid} de ${credit.total} cuotas pagadas (${percent}%)`} />
    </div>
  );
}

export function SampleTag() {
  return <span className="sample-tag">Ejemplo</span>;
}

export function Empty({ icon: Icon = Wallet, title, children, action }) {
  return (
    <div className="empty">
      <span className="empty-icon"><Icon size={27} strokeWidth={1.6} /></span>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action && <div className="empty-actions">{action}</div>}
    </div>
  );
}

export function BillList({ bills, data, today, onPay, onEdit, onDelete, busy, compact = false }) {
  return (
    <div className={`bill-list ${compact ? "compact" : ""}`}>
      {!compact && (
        <div className="bill-head" aria-hidden="true">
          <span>Pago</span><span>Vencimiento</span><span>Valor</span><span>Acciones</span>
        </div>
      )}
      {bills.map((bill) => (
        <div className="bill-row" key={bill.id} data-testid="bill-row" data-name={bill.name}>
          <div className="bill-main">
            <CategoryIcon category={bill.category} />
            <div className="bill-title">
              <div className="bill-name">
                <button type="button" className="text-button" onClick={() => onEdit(bill)} disabled={busy}>{bill.name}</button>
                {bill.sample && <SampleTag />}
              </div>
              <span className="muted small-text">{CATEGORIES[bill.category].label} · {FREQUENCIES[bill.frequency].label}</span>
              {bill.credit && <CreditProgress credit={bill.credit} />}
            </div>
          </div>
          <div className="bill-date">
            <span>{formatDate(bill.dueDate)}</span>
            <Status bill={bill} today={today} />
          </div>
          <div className="bill-amount">{money(bill.amount, data.settings.currency)}</div>
          <div className="bill-actions">
            {!bill.completed && (
              <button type="button" className="button pay-button" onClick={() => onPay(bill)} disabled={busy} aria-label={`Marcar como pagado: ${bill.name}`}>
                <Check size={16} /> Pagar
              </button>
            )}
            {!compact && (
              <>
                <button type="button" className="icon-button" onClick={() => onEdit(bill)} disabled={busy} aria-label={`Editar: ${bill.name}`} title="Editar">
                  <Pencil size={17} />
                </button>
                <button type="button" className="icon-button danger-hover" onClick={() => onDelete(bill)} disabled={busy} aria-label={`Eliminar: ${bill.name}`} title="Eliminar">
                  <Trash2 size={17} />
                </button>
              </>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function niceMax(value) {
  if (value <= 0) return 100;
  const power = 10 ** Math.floor(Math.log10(value));
  const n = value / power;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return step * power;
}

export function MonthlyChart({ data, today }) {
  const [period, setPeriod] = useState(6);
  const [selected, setSelected] = useState(null);
  const months = Array.from({ length: period }, (_, i) => {
    const key = addMonths(`${today.slice(0, 7)}-01`, i - period + 1).slice(0, 7);
    return { key, value: sum(data.history.filter((h) => h.paidDate.startsWith(key))) };
  });
  const max = niceMax(Math.max(...months.map((m) => m.value)));
  const total = months.reduce((a, m) => a + m.value, 0);
  const active = months.find((m) => m.key === selected);
  const currency = data.settings.currency;

  return (
    <section className="card chart-card">
      <div className="card-header">
        <div>
          <h2>Evolución de tus pagos</h2>
          <p>Total pagado por mes, según la fecha de pago</p>
        </div>
        <select className="select-small" aria-label="Periodo del gráfico" value={period} onChange={(e) => { setPeriod(Number(e.target.value)); setSelected(null); }}>
          <option value={6}>6 meses</option>
          <option value={12}>12 meses</option>
        </select>
      </div>
      <div className="chart-summary" aria-live="polite">
        <strong>{money(active ? active.value : total, currency)}</strong>
        <span>{active ? monthName(active.key) : `en los últimos ${period} meses`}</span>
      </div>
      <div className={`bar-chart ${period === 12 ? "twelve" : ""}`}>
        <div className="chart-y" aria-hidden="true">
          {[1, 0.75, 0.5, 0.25, 0].map((f) => <span key={f}>{total === 0 && f !== 0 ? "" : compactMoney(max * f)}</span>)}
        </div>
        <div className="chart-plot">
          <div className="chart-grid" aria-hidden="true">{[0, 1, 2, 3, 4].map((i) => <i key={i} />)}</div>
          <div className="bars">
            {months.map((m, i) => (
              <button
                type="button"
                className={`bar-column ${i === months.length - 1 ? "current" : ""} ${selected === m.key ? "selected" : ""}`}
                key={m.key}
                onClick={() => setSelected(selected === m.key ? null : m.key)}
                onMouseEnter={() => setSelected(m.key)}
                onMouseLeave={() => setSelected(null)}
                onFocus={() => setSelected(m.key)}
                onBlur={() => setSelected(null)}
                aria-label={`${monthName(m.key)}: ${money(m.value, currency)}`}
                title={`${monthName(m.key)}: ${money(m.value, currency)}`}
              >
                <span className="bar-area">
                  <span className="bar" style={{ height: `${(m.value / max) * 100}%` }} />
                </span>
                <span className="bar-label">{monthName(m.key, true)}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function CategoryChart({ data, today, pending }) {
  const [mode, setMode] = useState("pending");
  const [selected, setSelected] = useState(null);
  const items = mode === "pending" ? pending : data.history.filter((h) => h.paidDate.startsWith(today.slice(0, 7)));
  const total = sum(items);
  const groups = Object.entries(CATEGORIES)
    .map(([key, c]) => ({ key, ...c, value: sum(items.filter((i) => i.category === key)) }))
    .filter((g) => g.value > 0)
    .sort((a, b) => b.value - a.value);
  const active = groups.find((g) => g.key === selected);
  const radius = 68;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <section className="card chart-card">
      <div className="card-header">
        <div>
          <h2>Gastos por categoría</h2>
          <p>{mode === "pending" ? "Distribución de tus próximos pagos pendientes" : "Distribución de lo pagado este mes"}</p>
        </div>
      </div>
      <div className="segmented chart-toggle" role="group" aria-label="Datos por categoría">
        <button type="button" className={mode === "pending" ? "active" : ""} aria-pressed={mode === "pending"} onClick={() => { setMode("pending"); setSelected(null); }}>Pendientes</button>
        <button type="button" className={mode === "paid" ? "active" : ""} aria-pressed={mode === "paid"} onClick={() => { setMode("paid"); setSelected(null); }}>Pagados este mes</button>
      </div>
      <div className="donut-layout">
        <div className="donut">
          <svg viewBox="0 0 180 180" role="img" aria-label={`Distribución por categoría: ${groups.map((g) => `${g.label} ${Math.round((g.value / total) * 100)}%`).join(", ") || "sin datos"}`}>
            <circle cx="90" cy="90" r={radius} fill="none" stroke="#eef0ed" strokeWidth="22" />
            {groups.map((g) => {
              const length = (g.value / total) * circumference;
              const gap = groups.length > 1 ? Math.min(3, length / 3) : 0;
              const start = offset;
              offset += length;
              return (
                <circle
                  key={g.key}
                  cx="90" cy="90" r={radius} fill="none"
                  stroke={g.color}
                  strokeWidth={selected === g.key ? 27 : 22}
                  strokeDasharray={`${Math.max(0, length - gap)} ${circumference - Math.max(0, length - gap)}`}
                  strokeDashoffset={-start}
                  transform="rotate(-90 90 90)"
                  opacity={selected && selected !== g.key ? 0.35 : 1}
                  onMouseEnter={() => setSelected(g.key)}
                  onMouseLeave={() => setSelected(null)}
                />
              );
            })}
          </svg>
          <div className="donut-center">
            <span>{active ? active.label : "Total"}</span>
            <strong>{money(active ? active.value : total, data.settings.currency)}</strong>
          </div>
        </div>
        <div className="legend">
          {groups.length === 0 && <p className="muted">Aquí verás la distribución cuando agregues o registres pagos.</p>}
          {groups.map((g) => (
            <button
              type="button"
              key={g.key}
              className={`legend-item ${selected === g.key ? "selected" : ""}`}
              onMouseEnter={() => setSelected(g.key)}
              onMouseLeave={() => setSelected(null)}
              onFocus={() => setSelected(g.key)}
              onBlur={() => setSelected(null)}
              onClick={() => setSelected(selected === g.key ? null : g.key)}
            >
              <i style={{ background: g.color }} />
              <span>{g.label}</span>
              <strong>{Math.round((g.value / total) * 100)}%</strong>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

export function download(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
