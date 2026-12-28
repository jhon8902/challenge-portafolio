"use client";

import { useState } from "react";
import { CalendarPlus, Check, Repeat } from "lucide-react";
import {
  CATEGORIES, FREQUENCIES, METHODS, REMINDERS, formatDate, isDate,
  money, nextDate, reminderLabel, uid,
} from "../lib/model.mjs";
import { CategoryIcon, Modal } from "./ui.jsx";

function AmountField({ value, onChange, currency, label = "Valor" }) {
  return (
    <label className="field">
      <span>{label} ({currency})</span>
      <input
        name="amount"
        type="number"
        inputMode="decimal"
        min="0.01"
        max="1000000000000"
        step="0.01"
        required
        placeholder="Ej. 150000"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <small>{Number(value) > 0 ? money(Number(value), currency) : "Escribe el valor sin puntos de miles."}</small>
    </label>
  );
}

export function BillForm({ bill, data, today, initialDate, busy, onClose, onSave, onDelete, onCalendar }) {
  const [form, setForm] = useState(() => bill ? { ...bill, amount: String(bill.amount) } : {
    name: "",
    amount: "",
    category: "administracion",
    dueDate: initialDate || today,
    frequency: "monthly",
    reminderDays: data.settings.defaultReminder,
    notes: "",
  });
  const [error, setError] = useState("");
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));

  async function submit(e) {
    e.preventDefault();
    setError("");
    const amount = Math.round(Number(form.amount) * 100) / 100;
    if (!form.name.trim()) return setError("Escribe el nombre del pago.");
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000000000) return setError("Escribe un valor mayor que cero.");
    if (!isDate(form.dueDate)) return setError("Selecciona una fecha válida.");
    const changedSchedule = !bill || bill.dueDate !== form.dueDate || bill.frequency !== form.frequency;
    const saved = {
      id: bill?.id || uid(),
      name: form.name.trim(),
      amount,
      category: form.category,
      dueDate: form.dueDate,
      frequency: form.frequency,
      anchorDay: changedSchedule ? Number(form.dueDate.slice(8, 10)) : bill.anchorDay,
      reminderDays: Number(form.reminderDays),
      notes: form.notes.trim(),
      sample: bill?.sample || false,
      completed: bill?.completed || false,
    };
    if (bill?.completed && bill.frequency === "once" && form.frequency !== "once") {
      saved.completed = false;
    }
    const result = await onSave(saved, Boolean(bill));
    if (result?.error) setError(result.error);
  }

  return (
    <Modal
      title={bill ? "Editar pago" : "Agregar pago"}
      description={bill ? "Los cambios se aplican a este pago y a sus próximas repeticiones." : "Registra una cuenta y te recordaremos cuándo pagarla."}
      onClose={onClose}
      busy={busy}
    >
      <form onSubmit={submit}>
        <fieldset disabled={busy} className="form-grid">
          {bill?.sample && <p className="info-box full">Este es un pago de ejemplo. Se eliminará cuando quites los datos de ejemplo.</p>}
          {bill?.completed && <p className="info-box full">Este pago ya fue registrado como pagado.</p>}
          <label className="field full">
            <span>Nombre del pago</span>
            <input autoFocus name="name" required maxLength={100} placeholder="Ej. Administración, internet, arriendo…" value={form.name} onChange={(e) => set("name", e.target.value)} />
          </label>
          <AmountField value={form.amount} onChange={(v) => set("amount", v)} currency={data.settings.currency} />
          <label className="field">
            <span>Categoría</span>
            <select name="category" value={form.category} onChange={(e) => set("category", e.target.value)}>
              {Object.entries(CATEGORIES).map(([key, c]) => <option key={key} value={key}>{c.label}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Fecha de vencimiento</span>
            <input name="dueDate" type="date" required min="1900-01-01" max="2199-12-31" value={form.dueDate} onChange={(e) => set("dueDate", e.target.value)} disabled={Boolean(bill?.completed)} />
          </label>
          <label className="field">
            <span>¿Cada cuánto se paga?</span>
            <select name="frequency" value={form.frequency} onChange={(e) => set("frequency", e.target.value)} disabled={Boolean(bill?.completed)}>
              {Object.entries(FREQUENCIES).map(([key, f]) => <option key={key} value={key}>{f.label}</option>)}
            </select>
          </label>
          {form.frequency !== "once" && (
            <p className="form-hint full"><Repeat size={15} /> Al marcarlo como pagado, programaremos automáticamente el siguiente vencimiento.</p>
          )}
          <label className="field full">
            <span>Recordatorio</span>
            <select name="reminderDays" value={form.reminderDays} onChange={(e) => set("reminderDays", Number(e.target.value))}>
              {REMINDERS.map((n) => <option key={n} value={n}>{reminderLabel(n)}</option>)}
            </select>
          </label>
          <label className="field full">
            <span>Notas <em>(opcional)</em></span>
            <textarea name="notes" rows={3} maxLength={500} placeholder="Ej. Número de referencia o lugar de pago" value={form.notes} onChange={(e) => set("notes", e.target.value)} />
          </label>
        </fieldset>
        {error && <p className="error-box" role="alert">{error}</p>}
        <div className="modal-footer">
          {bill && (
            <div className="footer-start">
              <button type="button" className="button ghost danger-text" disabled={busy} onClick={() => onDelete(bill)}>Eliminar</button>
              {!bill.completed && <button type="button" className="icon-button" disabled={busy} onClick={() => onCalendar(bill.id)} title="Exportar este pago al calendario" aria-label="Exportar este pago al calendario"><CalendarPlus size={19} /></button>}
            </div>
          )}
          <button type="button" className="button secondary" onClick={onClose} disabled={busy}>Cancelar</button>
          <button type="submit" className="button primary" disabled={busy}>{busy ? "Guardando…" : bill ? "Guardar cambios" : "Guardar pago"}</button>
        </div>
      </form>
    </Modal>
  );
}

export function PayForm({ bill, data, today, busy, onClose, onSave }) {
  const [amount, setAmount] = useState(String(bill.amount));
  const [paidDate, setPaidDate] = useState(today);
  const [method, setMethod] = useState("transferencia");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const next = nextDate(bill);

  async function submit(e) {
    e.preventDefault();
    const value = Math.round(Number(amount) * 100) / 100;
    if (!Number.isFinite(value) || value <= 0 || value > 1000000000000) return setError("Escribe un valor mayor que cero.");
    if (!isDate(paidDate) || paidDate > today) return setError("La fecha de pago debe ser hoy o una fecha anterior.");
    const result = await onSave({ amount: value, paidDate, method, notes: notes.trim(), dueDate: bill.dueDate });
    if (result?.error) setError(result.error);
  }

  return (
    <Modal title="Registrar pago" description="Confirma los datos para guardarlo en tu historial." onClose={onClose} busy={busy}>
      <div className="payment-preview">
        <CategoryIcon category={bill.category} />
        <div><strong>{bill.name}</strong><span>Vencimiento: {formatDate(bill.dueDate)}</span></div>
      </div>
      <form onSubmit={submit}>
        <fieldset disabled={busy} className="form-grid">
          <AmountField label="Valor pagado" value={amount} onChange={setAmount} currency={data.settings.currency} />
          <label className="field">
            <span>Fecha de pago</span>
            <input type="date" name="paidDate" required min="1900-01-01" max={today} value={paidDate} onChange={(e) => setPaidDate(e.target.value)} />
          </label>
          <label className="field full">
            <span>Medio de pago</span>
            <select name="method" value={method} onChange={(e) => setMethod(e.target.value)}>
              {Object.entries(METHODS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <label className="field full">
            <span>Notas <em>(opcional)</em></span>
            <textarea rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ej. Comprobante o referencia" />
          </label>
          <p className="info-box full">
            {next ? `El próximo vencimiento será el ${formatDate(next)}.` : "Este pago es único y quedará guardado en tu historial."}
            {" "}Registrar aquí no realiza ninguna transferencia de dinero.
          </p>
        </fieldset>
        {error && <p className="error-box" role="alert">{error}</p>}
        <div className="modal-footer">
          <button type="button" className="button secondary" onClick={onClose} disabled={busy}>Cancelar</button>
          <button type="submit" className="button primary" disabled={busy}><Check size={17} />{busy ? "Guardando…" : "Confirmar pago"}</button>
        </div>
      </form>
    </Modal>
  );
}

export function ConfirmDialog({ config, busy, onClose }) {
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState("");
  return (
    <Modal title={config.title} onClose={onClose} busy={busy}>
      <p className="confirm-text">{config.message}</p>
      {config.checkbox && (
        <label className="checkbox-line">
          <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} disabled={busy} />
          <span>{config.checkbox}</span>
        </label>
      )}
      {error && <p className="error-box" role="alert">{error}</p>}
      <div className="modal-footer">
        <button type="button" className="button secondary" onClick={onClose} disabled={busy}>Cancelar</button>
        <button
          type="button"
          className={`button ${config.danger ? "danger" : "primary"}`}
          disabled={busy}
          onClick={async () => {
            const result = await config.onConfirm(checked);
            if (result?.error) setError(result.error);
          }}
        >
          {busy ? "Guardando…" : config.confirm}
        </button>
      </div>
    </Modal>
  );
}
