"use client";

import { useState } from "react";
import { CalendarPlus, Check, Repeat } from "lucide-react";
import {
  CATEGORIES, FREQUENCIES, METHODS, REMINDERS, finalInstallmentDate,
  followingPaymentDate, formatDate, isDate, money, reminderLabel, uid,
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
  const [form, setForm] = useState(() => ({
    ...(bill ? { ...bill, amount: String(bill.amount) } : {
      name: "",
      amount: "",
      category: "administracion",
      dueDate: initialDate || today,
      frequency: "monthly",
      reminderDays: data.settings.defaultReminder,
      notes: "",
    }),
    trackCredit: Boolean(bill?.credit),
    principal: bill?.credit?.principal != null ? String(bill.credit.principal) : "",
    creditPaid: bill?.credit ? String(bill.credit.paid) : "0",
    creditCount: bill?.credit ? String(bill.credit.total) : "",
    creditMode: bill?.credit ? "total" : "remaining",
  }));
  const [error, setError] = useState("");
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));

  const paidCount = form.creditPaid === "" ? NaN : Number(form.creditPaid);
  const enteredCount = form.creditCount === "" ? NaN : Number(form.creditCount);
  const totalCount = form.creditMode === "remaining" ? paidCount + enteredCount : enteredCount;
  const remainingCount = totalCount - paidCount;
  const validCredit = Number.isInteger(paidCount) && paidCount >= 0 &&
    Number.isInteger(enteredCount) && enteredCount >= (form.creditMode === "remaining" ? 1 : 1) &&
    Number.isInteger(totalCount) && totalCount <= 1200 &&
    (bill?.completed ? paidCount === totalCount : remainingCount > 0);
  const creditPreview = validCredit ? {
    dueDate: form.dueDate,
    frequency: form.frequency,
    anchorDay: bill && bill.dueDate === form.dueDate && bill.frequency === form.frequency
      ? bill.anchorDay
      : Number(form.dueDate?.slice(8, 10)),
    credit: { total: totalCount, paid: paidCount },
  } : null;
  const finalDate = creditPreview && isDate(form.dueDate) && form.frequency !== "once"
    ? finalInstallmentDate(creditPreview)
    : null;

  function changeCreditMode(mode) {
    setForm((f) => {
      let count = f.creditCount;
      if (validCredit) count = String(mode === "remaining" ? remainingCount : totalCount);
      return { ...f, creditMode: mode, creditCount: count };
    });
  }

  async function submit(e) {
    e.preventDefault();
    setError("");
    const amount = Math.round(Number(form.amount) * 100) / 100;
    if (!form.name.trim()) return setError("Escribe el nombre del pago.");
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000000000) return setError("Escribe un valor mayor que cero.");
    if (!isDate(form.dueDate)) return setError("Selecciona una fecha válida.");
    let credit;
    if (form.trackCredit) {
      if (form.frequency === "once") return setError("Selecciona cada cuánto pagas las cuotas del crédito.");
      if (!validCredit) return setError("Revisa las cuotas: debe quedar al menos una por pagar y el total no puede superar 1.200.");
      if (!isDate(finalDate)) return setError("La fecha de la última cuota supera el rango permitido.");
      const principal = form.principal === "" ? null : Math.round(Number(form.principal) * 100) / 100;
      if (principal !== null && (!Number.isFinite(principal) || principal <= 0 || principal > 1000000000000)) {
        return setError("Escribe un valor inicial del crédito mayor que cero.");
      }
      credit = { principal, total: totalCount, paid: paidCount };
    }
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
      ...(credit ? { credit } : {}),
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
          <AmountField label={form.trackCredit ? "Valor de la cuota" : "Valor"} value={form.amount} onChange={(v) => set("amount", v)} currency={data.settings.currency} />
          <label className="field">
            <span>Categoría</span>
            <select
              name="category"
              value={form.category}
              onChange={(e) => {
                const category = e.target.value;
                setForm((f) => ({
                  ...f,
                  category,
                  ...(category === "creditos" && !bill && !f.trackCredit
                    ? { trackCredit: true, frequency: f.frequency === "once" ? "monthly" : f.frequency }
                    : {}),
                  ...(category !== "creditos" && !bill?.completed ? { trackCredit: false } : {}),
                }));
              }}
              disabled={Boolean(bill?.completed && bill?.credit)}
            >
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
          {(form.category === "creditos" || form.trackCredit) && (!bill?.completed || bill?.credit) && (
            <div className="credit-fields full">
              <label className="checkbox-line credit-toggle">
                <input
                  type="checkbox"
                  name="trackCredit"
                  checked={form.trackCredit}
                  disabled={Boolean(bill?.completed)}
                  onChange={(e) => setForm((f) => ({
                    ...f,
                    trackCredit: e.target.checked,
                    frequency: e.target.checked && f.frequency === "once" ? "monthly" : f.frequency,
                  }))}
                />
                <span>Controlar el número de cuotas de este crédito</span>
              </label>
              {form.trackCredit && (
                <>
                  <div className="credit-grid">
                    <label className="field full">
                      <span>Valor inicial del crédito ({data.settings.currency}) <em>(opcional)</em></span>
                      <input
                        type="number" name="principal" inputMode="decimal" min="0.01"
                        max="1000000000000" step="0.01" placeholder="Ej. 20000000"
                        value={form.principal} onChange={(e) => set("principal", e.target.value)}
                      />
                      {Number(form.principal) > 0 && <small>{money(Number(form.principal), data.settings.currency)}</small>}
                    </label>
                    <label className="field full">
                      <span>¿Qué dato conoces del plazo?</span>
                      <select name="creditMode" value={form.creditMode} onChange={(e) => changeCreditMode(e.target.value)} disabled={Boolean(bill?.completed)}>
                        <option value="remaining">Cuántas cuotas me faltan</option>
                        <option value="total">Total de cuotas del crédito</option>
                      </select>
                    </label>
                    <label className="field">
                      <span>Cuotas ya pagadas</span>
                      <input type="number" name="creditPaid" inputMode="numeric" min="0" max="1200" step="1" required
                        value={form.creditPaid} onChange={(e) => set("creditPaid", e.target.value)} disabled={Boolean(bill?.completed)} />
                    </label>
                    <label className="field">
                      <span>{form.creditMode === "remaining" ? "Cuotas pendientes" : "Total de cuotas"}</span>
                      <input type="number" name="creditCount" inputMode="numeric" min="1" max="1200" step="1" required
                        placeholder={form.creditMode === "remaining" ? "Ej. 24" : "Ej. 36"}
                        value={form.creditCount} onChange={(e) => set("creditCount", e.target.value)} disabled={Boolean(bill?.completed)} />
                    </label>
                  </div>
                  {form.creditMode === "remaining" && !bill?.completed && (
                    <p className="credit-note">Las cuotas pendientes incluyen la próxima que vas a pagar.</p>
                  )}
                  {validCredit && (
                    <div className="credit-preview" aria-live="polite">
                      <strong>{bill?.completed ? `Crédito finalizado: ${totalCount} de ${totalCount} cuotas pagadas` : `Próxima cuota: ${paidCount + 1} de ${totalCount}`}</strong>
                      {!bill?.completed && (
                        <>
                          <span>Quedan {remainingCount} {remainingCount === 1 ? "cuota" : "cuotas"}{isDate(finalDate) ? ` · Última cuota: ${formatDate(finalDate)}` : ""}</span>
                          {Number(form.amount) > 0 && <span>Suma estimada de cuotas pendientes: {money(remainingCount * Number(form.amount), data.settings.currency)}</span>}
                        </>
                      )}
                    </div>
                  )}
                  <p className="credit-note">La aplicación dejará de programar pagos al registrar la última cuota. La suma estimada supone que la cuota se mantiene y no representa el saldo de capital del banco.</p>
                </>
              )}
            </div>
          )}
          {form.frequency !== "once" && !form.trackCredit && (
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
  const [nextAmount, setNextAmount] = useState(String(bill.amount));
  const [error, setError] = useState("");
  const next = followingPaymentDate(bill);

  async function submit(e) {
    e.preventDefault();
    const value = Math.round(Number(amount) * 100) / 100;
    if (!Number.isFinite(value) || value <= 0 || value > 1000000000000) return setError("Escribe un valor mayor que cero.");
    if (!isDate(paidDate) || paidDate > today) return setError("La fecha de pago debe ser hoy o una fecha anterior.");
    const payment = { amount: value, paidDate, method, notes: notes.trim(), dueDate: bill.dueDate };
    if (bill.credit && next) {
      const following = Math.round(Number(nextAmount) * 100) / 100;
      if (!Number.isFinite(following) || following <= 0 || following > 1000000000000) {
        return setError("Escribe un valor mayor que cero para la próxima cuota.");
      }
      payment.nextAmount = following;
    }
    const result = await onSave(payment);
    if (result?.error) setError(result.error);
  }

  return (
    <Modal title="Registrar pago" description="Confirma los datos para guardarlo en tu historial." onClose={onClose} busy={busy}>
      <div className="payment-preview">
        <CategoryIcon category={bill.category} />
        <div>
          <strong>{bill.name}</strong>
          {bill.credit && <span>Cuota {bill.credit.paid + 1} de {bill.credit.total}</span>}
          <span>Vencimiento: {formatDate(bill.dueDate)}</span>
        </div>
      </div>
      <form onSubmit={submit}>
        <fieldset disabled={busy} className="form-grid">
          <AmountField label="Valor pagado" value={amount} onChange={setAmount} currency={data.settings.currency} />
          <label className="field">
            <span>Fecha de pago</span>
            <input type="date" name="paidDate" required min="1900-01-01" max={today} value={paidDate} onChange={(e) => setPaidDate(e.target.value)} />
          </label>
          {bill.credit && next && (
            <div className="full">
              <label className="field">
                <span>Valor de la próxima cuota ({data.settings.currency})</span>
                <input type="number" name="nextAmount" inputMode="decimal" min="0.01" max="1000000000000" step="0.01" required
                  value={nextAmount} onChange={(e) => setNextAmount(e.target.value)} />
                <small>Déjalo igual si no cambia, o ajústalo según el valor que te indique el banco.</small>
              </label>
            </div>
          )}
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
            {next
              ? `El próximo vencimiento será el ${formatDate(next)}.`
              : bill.credit
                ? "Esta es la última cuota. Al registrarla, el crédito quedará finalizado."
                : "Este pago es único y quedará guardado en tu historial."}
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
