import test from "node:test";
import assert from "node:assert/strict";
import {
  addSamples, calendarFile, historyCSV, initialData, markPaid, nextDate,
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
