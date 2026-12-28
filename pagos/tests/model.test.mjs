import test from "node:test";
import assert from "node:assert/strict";
import {
  addSamples, calendarFile, finalInstallmentDate, occurrences, historyCSV, initialData, markPaid, nextDate,
  reminders, removeSamples, todayIn, undoPaid, validateData,
} from "../lib/model.mjs";

function bill(overrides = {}) {
  return {
    id: "bill-1", name: "Administración", amount: 100000,
    category: "administracion", dueDate: "2028-01-31", frequency: "monthly",
    anchorDay: 31, reminderDays: 3, notes: "", sample: false, completed: false,
    ...overrides,
  };
}

test("usa la fecha de Colombia cerca del cambio de día UTC", () => {
  assert.equal(todayIn("America/Bogota", new Date("2027-01-01T03:00:00Z")), "2026-12-31");
});

test("conserva el día original en meses cortos y años bisiestos", () => {
  const b = bill();
  assert.equal(nextDate(b), "2028-02-29");
  assert.equal(nextDate(b, "2028-02-29"), "2028-03-31");
  const yearly = bill({ dueDate: "2028-02-29", frequency: "yearly", anchorDay: 29 });
  assert.equal(nextDate(yearly), "2029-02-28");
});

test("registra y deshace pagos únicos y recurrentes", () => {
  const data = { ...initialData(), bills: [bill({ frequency: "once" })] };
  const paid = markPaid(data, "bill-1", {
    amount: 90000, paidDate: "2028-01-30", method: "efectivo", dueDate: "2028-01-31",
  });
  assert.equal(paid.bills[0].completed, true);
  assert.equal(paid.history[0].amount, 90000);
  assert.deepEqual(undoPaid(validateData(paid), paid.history[0].id), data);
});

test("elimina ejemplos sin afectar los pagos reales", () => {
  const data = { ...initialData(), bills: [bill()] };
  const withSamples = validateData(addSamples(data, "2028-01-30"));
  assert.equal(withSamples.bills.length, 10);
  assert.deepEqual(removeSamples(withSamples), data);
});

test("muestra recordatorios según la anticipación configurada", () => {
  const data = { ...initialData(), bills: [bill()] };
  assert.equal(reminders(data, "2028-01-27").length, 0);
  assert.equal(reminders(data, "2028-01-28").length, 1);
  assert.equal(reminders(data, "2028-02-02").length, 1);
  data.bills[0].reminderDays = -1;
  assert.equal(reminders(data, "2028-02-02").length, 0);
});

test("rechaza fechas y valores inválidos", () => {
  assert.throws(() => validateData({ ...initialData(), bills: [bill({ dueDate: "2027-02-30" })] }));
  assert.throws(() => validateData({ ...initialData(), bills: [bill({ amount: -1 })] }));
});

test("exporta calendario y protege el contenido de archivos CSV", () => {
  const data = { ...initialData(), bills: [bill({ name: "Agua; luz, gas\n" + "á".repeat(80) })] };
  const ics = calendarFile(data, "2028-01-30");
  assert.match(ics, /BEGIN:VALARM/);
  for (const line of ics.split("\r\n")) assert.ok(Buffer.byteLength(line) <= 75);
  const paid = markPaid({ ...initialData(), bills: [bill({ name: "=1+1" })] }, "bill-1", {
    amount: 100, paidDate: "2028-01-30", method: "otro",
  });
  assert.match(historyCSV(paid.history, "COP"), /'=1\+1/);
});

test("registra cuotas de un crédito y finaliza después de la última", () => {
  const creditBill = bill({
    name: "Crédito", category: "creditos", amount: 762866,
    dueDate: "2027-01-09", anchorDay: 9,
    credit: { principal: 20000000, total: 36, paid: 12 },
  });
  const data = validateData({ ...initialData(), bills: [creditBill] });
  assert.equal(finalInstallmentDate(creditBill), "2028-12-09");

  const paid = validateData(markPaid(data, "bill-1", {
    amount: 762866, paidDate: "2027-01-09", method: "transferencia", nextAmount: 762850,
  }));
  assert.equal(paid.bills[0].credit.paid, 13);
  assert.equal(paid.bills[0].amount, 762850);
  assert.equal(paid.history[0].installment.number, 13);
  assert.deepEqual(undoPaid(paid, paid.history[0].id), data);

  const last = { ...data, bills: [{ ...creditBill, credit: { ...creditBill.credit, paid: 34 } }] };
  const events = occurrences(last.bills[0], "2027-01-01", "2028-01-01");
  assert.deepEqual(events.map((e) => e.installmentNumber), [35, 36]);
  const ics = calendarFile(last, "2027-01-01");
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 2);

  const penultimate = markPaid(last, "bill-1", { amount: 762866, paidDate: "2027-01-09", method: "otro" });
  const finished = validateData(markPaid(penultimate, "bill-1", { amount: 762866, paidDate: "2027-02-09", method: "otro" }));
  assert.equal(finished.bills[0].completed, true);
  assert.equal(finished.bills[0].credit.paid, 36);
  assert.equal(reminders(finished, "2027-03-01").length, 0);
  const restored = undoPaid(finished, finished.history[0].id);
  assert.equal(restored.bills[0].completed, false);
  assert.equal(restored.bills[0].credit.paid, 35);

  assert.throws(() => validateData({
    ...data,
    bills: [{ ...creditBill, credit: { principal: null, total: 12, paid: 13 } }],
  }));
});
