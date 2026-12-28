export const CATEGORIES = {
  administracion: { label: "Administración", color: "#176b55" },
  servicios: { label: "Servicios públicos", color: "#e5a23b" },
  planes: { label: "Planes y suscripciones", color: "#7b6bd6" },
  vivienda: { label: "Arriendo y vivienda", color: "#3d83c5" },
  creditos: { label: "Tarjetas y créditos", color: "#df7868" },
  educacion: { label: "Educación", color: "#3aa6a0" },
  salud: { label: "Salud", color: "#cf6d9d" },
  seguros: { label: "Seguros", color: "#8a9a45" },
  otros: { label: "Otros", color: "#8b929a" },
};

export const FREQUENCIES = {
  once: { label: "Una sola vez" },
  weekly: { label: "Cada semana", days: 7 },
  biweekly: { label: "Cada 2 semanas", days: 14 },
  monthly: { label: "Cada mes", months: 1 },
  bimonthly: { label: "Cada 2 meses", months: 2 },
  quarterly: { label: "Cada 3 meses", months: 3 },
  semiannual: { label: "Cada 6 meses", months: 6 },
  yearly: { label: "Cada año", months: 12 },
};

export const CURRENCIES = {
  COP: "Peso colombiano (COP)",
  USD: "Dólar estadounidense (USD)",
  EUR: "Euro (EUR)",
  MXN: "Peso mexicano (MXN)",
  PEN: "Sol peruano (PEN)",
  CLP: "Peso chileno (CLP)",
  ARS: "Peso argentino (ARS)",
  BRL: "Real brasileño (BRL)",
};

export const TIMEZONES = {
  "America/Bogota": "Colombia — Bogotá",
  "America/Mexico_City": "México — Ciudad de México",
  "America/Lima": "Perú — Lima",
  "America/Santiago": "Chile — Santiago",
  "America/Argentina/Buenos_Aires": "Argentina — Buenos Aires",
  "America/New_York": "Estados Unidos — Nueva York",
  "Europe/Madrid": "España — Madrid",
  UTC: "UTC",
};

export const METHODS = {
  transferencia: "Transferencia",
  efectivo: "Efectivo",
  tarjeta: "Tarjeta",
  automatico: "Débito automático",
  otro: "Otro",
};

export const REMINDERS = [-1, 0, 1, 2, 3, 5, 7, 15, 30];

export function reminderLabel(n) {
  if (n === -1) return "Sin recordatorio";
  if (n === 0) return "El mismo día del vencimiento";
  if (n === 1) return "1 día antes";
  return `${n} días antes`;
}

export function uid() {
  return globalThis.crypto.randomUUID();
}

const own = (obj, key) => typeof key === "string" && Object.hasOwn(obj, key);

export function initialData() {
  return {
    schema: 1,
    settings: {
      currency: "COP",
      timezone: "America/Bogota",
      defaultReminder: 3,
      browserNotifications: false,
      notificationTime: "08:00",
    },
    bills: [],
    history: [],
    read: [],
  };
}

export function isDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  if (y < 1900 || y > 2200) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

function utc(value) {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
const iso = (date) => date.toISOString().slice(0, 10);

export function addDays(value, days) {
  const d = utc(value);
  d.setUTCDate(d.getUTCDate() + days);
  return iso(d);
}

export function addMonths(value, months, anchorDay = Number(value.slice(8, 10))) {
  const [y, m] = value.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(anchorDay, last));
  return iso(first);
}

export function diffDays(a, b) {
  return Math.round((utc(a) - utc(b)) / 86400000);
}

export function todayIn(timezone = "America/Bogota", now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function timeIn(timezone = "America/Bogota", now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  return `${parts.find((p) => p.type === "hour").value}:${parts.find((p) => p.type === "minute").value}`;
}

export function formatDate(value, options = { day: "numeric", month: "short", year: "numeric" }) {
  if (!isDate(value)) return "";
  return new Intl.DateTimeFormat("es-CO", { ...options, timeZone: "UTC" }).format(utc(value));
}

export function capitalize(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

export function monthName(month, short = false) {
  return capitalize(formatDate(`${month}-01`, short ? { month: "short" } : { month: "long", year: "numeric" }).replace(".", ""));
}

export function money(value, currency = "COP") {
  const rounded = Math.round((Number(value) || 0) * 100) / 100;
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency,
    currencyDisplay: currency === "COP" ? "narrowSymbol" : "symbol",
    minimumFractionDigits: Number.isInteger(rounded) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rounded);
}

export function compactMoney(value) {
  return new Intl.NumberFormat("es-CO", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

export const sum = (items) => Math.round(items.reduce((total, item) => total + Number(item.amount || 0), 0) * 100) / 100;

export function nextDate(bill, from = bill.dueDate) {
  const f = FREQUENCIES[bill.frequency];
  if (!f || bill.frequency === "once") return null;
  if (f.days) return addDays(from, f.days);
  return addMonths(from, f.months, bill.anchorDay || Number(bill.dueDate.slice(8, 10)));
}

export function activeBills(data) {
  return data.bills.filter((b) => !b.completed).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.name.localeCompare(b.name, "es"));
}

export function statusOf(bill, today) {
  if (bill.completed) return "paid";
  const days = diffDays(bill.dueDate, today);
  if (days < 0) return "overdue";
  if (days === 0) return "today";
  if (days <= 7) return "soon";
  return "upcoming";
}

export function dueText(date, today) {
  const days = diffDays(date, today);
  if (days < -1) return `Venció hace ${-days} días`;
  if (days === -1) return "Venció ayer";
  if (days === 0) return "Vence hoy";
  if (days === 1) return "Vence mañana";
  return `Vence en ${days} días`;
}

export function occurrences(bill, start, end, limit = 1000) {
  const result = [];
  if (bill.completed) return result;
  let date = bill.dueDate;
  // Bound iterations even for imported data with very old weekly dates.
  for (let i = 0; date && date <= end && i < 20000; i++) {
    if (bill.credit && bill.credit.paid + i >= bill.credit.total) break;
    if (date >= start) {
      result.push({
        ...bill,
        dueDate: date,
        projected: i > 0,
        ...(bill.credit ? { installmentNumber: bill.credit.paid + i + 1 } : {}),
      });
      if (result.length >= limit) break;
    }
    date = nextDate(bill, date);
  }
  return result;
}

export function finalInstallmentDate(bill) {
  if (!bill.credit) return null;
  let date = bill.dueDate;
  const remaining = bill.credit.total - bill.credit.paid;
  for (let i = 1; i < remaining && date; i++) date = nextDate(bill, date);
  return date;
}

export function followingPaymentDate(bill) {
  if (bill.credit && bill.credit.paid + 1 >= bill.credit.total) return null;
  return nextDate(bill);
}

export function markPaid(data, billId, payment) {
  const bill = data.bills.find((b) => b.id === billId);
  if (!bill || bill.completed) throw new Error("Este pago ya no está pendiente.");
  if (payment.dueDate && payment.dueDate !== bill.dueDate) throw new Error("La fecha de este pago cambió. Vuelve a intentarlo.");
  const next = followingPaymentDate(bill);
  if (next && !isDate(next)) throw new Error("La siguiente fecha supera el rango permitido.");
  const after = { dueDate: next || bill.dueDate, completed: !next };
  const nextAmount = bill.credit && next && payment.nextAmount != null ? payment.nextAmount : bill.amount;
  const entry = {
    id: uid(),
    billId: bill.id,
    name: bill.name,
    category: bill.category,
    amount: payment.amount,
    dueDate: bill.dueDate,
    paidDate: payment.paidDate,
    method: payment.method,
    notes: payment.notes || "",
    sample: bill.sample,
    createdAt: new Date().toISOString(),
    after,
    ...(bill.credit ? {
      installment: {
        number: bill.credit.paid + 1,
        total: bill.credit.total,
        previousAmount: bill.amount,
        nextAmount,
      },
    } : {}),
  };
  return {
    ...data,
    bills: data.bills.map((b) => (b.id === billId ? {
      ...b,
      ...after,
      ...(bill.credit ? { amount: nextAmount, credit: { ...bill.credit, paid: bill.credit.paid + 1 } } : {}),
    } : b)),
    history: [entry, ...data.history],
  };
}

export function sortedHistory(data) {
  return [...data.history].sort((a, b) => b.paidDate.localeCompare(a.paidDate) || b.createdAt.localeCompare(a.createdAt));
}

export function canUndo(data, entry) {
  const bill = data.bills.find((b) => b.id === entry.billId);
  if (!bill || !entry.after) return false;
  const entries = data.history.filter((h) => h.billId === bill.id);
  // History is stored newest-created first.
  if (entries[0]?.id !== entry.id) return false;
  if (Boolean(bill.credit) !== Boolean(entry.installment)) return false;
  if (bill.credit && (bill.credit.paid !== entry.installment.number || bill.credit.total !== entry.installment.total)) return false;
  return bill.dueDate === entry.after.dueDate && bill.completed === entry.after.completed;
}

export function undoPaid(data, entryId) {
  const entry = data.history.find((h) => h.id === entryId);
  if (!entry || !canUndo(data, entry)) throw new Error("Solo puedes deshacer el último registro de un pago si su fecha no ha cambiado.");
  return {
    ...data,
    bills: data.bills.map((b) => {
      if (b.id !== entry.billId) return b;
      const restored = { ...b, dueDate: entry.dueDate, completed: false };
      if (entry.installment) {
        restored.credit = { ...b.credit, paid: entry.installment.number - 1 };
        if (b.amount === entry.installment.nextAmount) restored.amount = entry.installment.previousAmount;
      }
      return restored;
    }),
    history: data.history.filter((h) => h.id !== entryId),
  };
}

export function hasSamples(data) {
  return data.bills.some((b) => b.sample) || data.history.some((h) => h.sample);
}

export function removeSamples(data) {
  return {
    ...data,
    bills: data.bills.filter((b) => !b.sample),
    history: data.history.filter((h) => !h.sample),
  };
}

export function addSamples(data, today) {
  const base = removeSamples(data);
  const factor = data.settings.currency === "COP" ? 1 : data.settings.currency === "CLP" || data.settings.currency === "ARS" ? 0.25 : 0.00025;
  const amount = (n) => Math.max(1, Math.round(n * factor));
  const definitions = [
    ["Administración del edificio", 380000, "administracion", -2, "monthly"],
    ["Servicio de energía", 145000, "servicios", 0, "monthly"],
    ["Internet y televisión", 120000, "planes", 1, "monthly"],
    ["Servicio de agua", 98000, "servicios", 3, "bimonthly"],
    ["Plan de celular", 55000, "planes", 5, "monthly"],
    ["Arriendo", 1200000, "vivienda", 8, "monthly"],
    ["Tarjeta de crédito", 450000, "creditos", 12, "monthly"],
    ["Plataforma de música", 21900, "planes", 16, "monthly"],
    ["Seguro del hogar", 320000, "seguros", 35, "yearly"],
  ];
  const bills = definitions.map(([name, value, category, offset, frequency]) => {
    const dueDate = addDays(today, offset);
    return {
      id: uid(),
      name,
      amount: amount(value),
      category,
      dueDate,
      frequency,
      anchorDay: Number(dueDate.slice(8)),
      reminderDays: data.settings.defaultReminder,
      notes: "",
      sample: true,
      completed: false,
    };
  });
  const history = [];
  const currentMonth = `${today.slice(0, 7)}-01`;
  for (let m = 5; m >= 0; m--) {
    const month = addMonths(currentMonth, -m);
    const day = m === 0 ? today : addDays(month, 2);
    const items = [
      ["Administración del edificio", 380000, "administracion"],
      ["Servicio de energía", [132000, 158000, 121000, 167000, 139000, 110000][5 - m], "servicios"],
      ["Internet y televisión", 120000, "planes"],
      ["Arriendo", 1200000, "vivienda"],
    ];
    for (const [name, value, category] of items) {
      const bill = bills.find((b) => b.name === name);
      history.push({
        id: uid(),
        billId: bill.id,
        name,
        category,
        amount: amount(value),
        dueDate: day,
        paidDate: day,
        method: "transferencia",
        notes: "",
        sample: true,
        createdAt: `${day}T12:00:00.000Z`,
        after: null,
      });
    }
  }
  history.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { ...base, bills: [...base.bills, ...bills], history: [...base.history, ...history] };
}

export function reminders(data, today) {
  return activeBills(data)
    .filter((b) => b.reminderDays >= 0 && diffDays(b.dueDate, today) <= b.reminderDays)
    .map((b) => {
      const status = statusOf(b, today);
      return {
        bill: b,
        key: `${b.id}:${b.dueDate}:${status}`,
        status,
      };
    });
}

function fail(message = "Los datos no tienen un formato válido.") {
  throw new Error(message);
}
function text(value, max, required = false) {
  if (typeof value !== "string" || value.length > max || (required && !value.trim())) fail();
  return value;
}
function validAmount(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > 1000000000000) {
    fail("El valor debe ser mayor que cero y no superar 1.000.000.000.000.");
  }
  return Math.round(value * 100) / 100;
}
function date(value) {
  if (!isDate(value)) fail("Hay una fecha que no es válida.");
  return value;
}
function id(value) {
  if (typeof value !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(value)) fail();
  return value;
}
function bool(value) {
  if (typeof value !== "boolean") fail();
  return value;
}

function validateInstallment(i) {
  if (
    !i || typeof i !== "object" ||
    !Number.isInteger(i.number) || !Number.isInteger(i.total) ||
    i.number < 1 || i.total > 1200 || i.number > i.total
  ) fail("Hay una cuota del historial que no es válida.");
  const previousAmount = validAmount(i.previousAmount);
  const nextAmount = validAmount(i.nextAmount);
  if (previousAmount <= 0 || nextAmount <= 0) fail();
  return { number: i.number, total: i.total, previousAmount, nextAmount };
}

export function validateData(input) {
  if (!input || typeof input !== "object" || Array.isArray(input) || input.schema !== 1) fail();
  const s = input.settings;
  if (!s || !own(CURRENCIES, s.currency) || !own(TIMEZONES, s.timezone)) fail("La configuración no es válida.");
  if (!REMINDERS.includes(s.defaultReminder) || typeof s.notificationTime !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(s.notificationTime)) {
    fail("La configuración de recordatorios no es válida.");
  }
  if (!Array.isArray(input.bills) || !Array.isArray(input.history) || input.bills.length > 500 || input.history.length > 5000) {
    fail("Se permiten hasta 500 pagos y 5.000 registros en el historial.");
  }
  const bills = input.bills.map((b) => {
    if (!b || !own(CATEGORIES, b.category) || !own(FREQUENCIES, b.frequency) || !REMINDERS.includes(b.reminderDays)) fail();
    if (!Number.isInteger(b.anchorDay) || b.anchorDay < 1 || b.anchorDay > 31) fail();
    const amount = validAmount(b.amount);
    if (amount <= 0) fail("El valor debe ser mayor que cero.");
    let credit;
    if (b.credit != null) {
      const c = b.credit;
      if (
        typeof c !== "object" ||
        !Number.isInteger(c.total) || c.total < 1 || c.total > 1200 ||
        !Number.isInteger(c.paid) || c.paid < 0 || c.paid > c.total ||
        b.frequency === "once" ||
        b.completed !== (c.paid === c.total)
      ) {
        fail("Revisa el número de cuotas del crédito.");
      }
      const principal = c.principal == null ? null : validAmount(c.principal);
      if (principal !== null && principal <= 0) fail("El valor inicial del crédito debe ser mayor que cero.");
      credit = { principal, total: c.total, paid: c.paid };
    }
    return {
      id: id(b.id),
      name: text(b.name, 100, true).trim(),
      amount,
      category: b.category,
      dueDate: date(b.dueDate),
      frequency: b.frequency,
      anchorDay: b.anchorDay,
      reminderDays: b.reminderDays,
      notes: text(b.notes ?? "", 500),
      sample: bool(b.sample),
      completed: bool(b.completed),
      ...(credit ? { credit } : {}),
    };
  });
  const history = input.history.map((h) => {
    if (!h || !own(CATEGORIES, h.category) || !own(METHODS, h.method)) fail();
    const amount = validAmount(h.amount);
    if (amount <= 0) fail("El valor debe ser mayor que cero.");
    return {
      id: id(h.id),
      billId: id(h.billId),
      name: text(h.name, 100, true).trim(),
      category: h.category,
      amount,
      dueDate: date(h.dueDate),
      paidDate: date(h.paidDate),
      method: h.method,
      notes: text(h.notes ?? "", 500),
      sample: bool(h.sample),
      createdAt: text(h.createdAt, 40, true),
      after: h.after == null ? null : { dueDate: date(h.after.dueDate), completed: bool(h.after.completed) },
      ...(h.installment != null ? { installment: validateInstallment(h.installment) } : {}),
    };
  });
  if (new Set(bills.map((b) => b.id)).size !== bills.length || new Set(history.map((h) => h.id)).size !== history.length) {
    fail("Hay registros duplicados.");
  }
  const read = input.read ?? [];
  if (!Array.isArray(read) || read.length > 2000) fail();
  const result = {
    schema: 1,
    settings: {
      currency: s.currency,
      timezone: s.timezone,
      defaultReminder: s.defaultReminder,
      browserNotifications: bool(s.browserNotifications),
      notificationTime: s.notificationTime,
    },
    bills,
    history,
    read: [],
  };
  const activeKeys = new Set();
  for (const b of bills) {
    for (const status of ["overdue", "today", "soon", "upcoming"]) activeKeys.add(`${b.id}:${b.dueDate}:${status}`);
  }
  result.read = [...new Set(read.filter((k) => typeof k === "string" && activeKeys.has(k)))];
  return result;
}

function icsEscape(value) {
  return String(value)
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function foldLine(line) {
  const encoder = new TextEncoder();
  let output = "";
  let bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > 75) {
      output += "\r\n ";
      bytes = 1;
    }
    output += char;
    bytes += size;
  }
  return output;
}

export function calendarFile(data, today, onlyId = null) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Al dia//Pagos//ES",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Al día - Pagos",
    "X-WR-TIMEZONE:" + data.settings.timezone,
  ];
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const end = addMonths(today, 12);
  const [hour, minute] = data.settings.notificationTime.split(":").map(Number);
  const compact = (d) => d.replaceAll("-", "");

  for (const bill of activeBills(data)) {
    if (onlyId && bill.id !== onlyId) continue;
    const dates = [bill.dueDate];
    const installmentNumbers = new Map();
    if (bill.credit) installmentNumbers.set(bill.dueDate, bill.credit.paid + 1);
    for (const o of occurrences(bill, today, end, 120)) {
      if (o.dueDate !== bill.dueDate) dates.push(o.dueDate);
      if (bill.credit) installmentNumbers.set(o.dueDate, o.installmentNumber);
    }
    for (const d of dates) {
      const installment = bill.credit ? ` — cuota ${installmentNumbers.get(d)} de ${bill.credit.total}` : "";
      const title = `Pagar: ${bill.name}${installment}${bill.sample ? " (ejemplo)" : ""}`;
      lines.push(
        "BEGIN:VEVENT",
        `UID:${bill.id}-${compact(d)}@al-dia-pagos`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${compact(d)}`,
        `DTEND;VALUE=DATE:${compact(addDays(d, 1))}`,
        `SUMMARY:${icsEscape(title)}`,
        `DESCRIPTION:${icsEscape(`${CATEGORIES[bill.category].label} — ${money(bill.amount, data.settings.currency)} ${data.settings.currency}${bill.notes ? "\n" + bill.notes : ""}`)}`,
        "TRANSP:TRANSPARENT",
      );
      if (bill.reminderDays >= 0) {
        const offsets = bill.reminderDays > 0 ? [bill.reminderDays, 0] : [0];
        for (const offset of offsets) {
          const minutes = -offset * 1440 + hour * 60 + minute;
          lines.push(
            "BEGIN:VALARM",
            "ACTION:DISPLAY",
            `DESCRIPTION:${icsEscape(title)}`,
            `TRIGGER:${minutes < 0 ? "-" : ""}PT${Math.abs(minutes)}M`,
            "END:VALARM",
          );
        }
      }
      lines.push("END:VEVENT");
    }
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

export function historyCSV(history, currency) {
  const cell = (value) => {
    let s = String(value ?? "");
    if (/^[\s]*[=+\-@]/.test(s) || /^[\t\r\n]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const rows = [
    ["Pago", "Categoría", "Valor", "Moneda", "Vencimiento", "Fecha de pago", "Medio de pago", "Notas", "Ejemplo", "Cuota"],
    ...history.map((h) => [
      h.name,
      CATEGORIES[h.category].label,
      h.amount,
      currency,
      h.dueDate,
      h.paidDate,
      METHODS[h.method],
      h.notes,
      h.sample ? "Sí" : "No",
      h.installment ? `${h.installment.number} de ${h.installment.total}` : "",
    ]),
  ];
  return "\uFEFF" + rows.map((r) => r.map(cell).join(";")).join("\r\n");
}
