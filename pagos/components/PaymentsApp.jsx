"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  LayoutDashboard, Wallet, CalendarDays, History, Settings, Plus, Bell,
  ArrowRight, ArrowUpRight, CircleAlert, CheckCircle2, Clock3, Search,
  Download, Upload, Trash2, ChevronLeft, ChevronRight, Sparkles, X,
  ShieldCheck, CloudCheck, Undo2, FileSpreadsheet, RefreshCw, Info,
  CalendarPlus, Check, Repeat,
} from "lucide-react";
import {
  CATEGORIES, CURRENCIES, FREQUENCIES, METHODS, REMINDERS, TIMEZONES,
  activeBills, addDays, addMonths, addSamples, calendarFile, canUndo,
  capitalize, diffDays, dueText, formatDate, hasSamples, historyCSV,
  followingPaymentDate, initialData, markPaid, money, monthName, nextDate, occurrences,
  reminderLabel, reminders, removeSamples, sortedHistory, statusOf,
  sum, timeIn, todayIn, undoPaid, validateData,
} from "../lib/model.mjs";
import {
  BillList, CategoryChart, CategoryIcon, Empty, Modal, MonthlyChart,
  SampleTag, Status, download,
} from "./ui.jsx";
import { BillForm, ConfirmDialog, PayForm } from "./Forms.jsx";
import AccountSecurity from "./AccountSecurity.jsx";
import { LogOut } from "lucide-react";

const NAV = [
  { id: "resumen", label: "Resumen", mobile: "Inicio", icon: LayoutDashboard },
  { id: "pagos", label: "Mis pagos", mobile: "Pagos", icon: Wallet },
  { id: "calendario", label: "Calendario", mobile: "Calendario", icon: CalendarDays },
  { id: "historial", label: "Historial", mobile: "Historial", icon: History },
  { id: "configuracion", label: "Configuración", mobile: "Ajustes", icon: Settings },
];

const TITLES = {
  resumen: ["Resumen de tus pagos", "Todo lo que necesitas para tener tus cuentas al día."],
  pagos: ["Mis pagos", "Agrega, consulta y organiza todas tus cuentas."],
  calendario: ["Calendario", "Consulta tus vencimientos y organiza tu mes."],
  historial: ["Historial de pagos", "Un registro claro de todo lo que ya pagaste."],
  configuracion: ["Configuración", "Adapta Al día a tu manera de organizar tus pagos."],
};

function routeFromHash() {
  const hash = window.location.hash.replace("#", "");
  return NAV.some((n) => n.id === hash) ? hash : "resumen";
}

function normalize(value) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function notificationSupport() {
  return typeof window !== "undefined" && window.isSecureContext && "Notification" in window;
}

async function showNotification(title, options = {}) {
  if (!notificationSupport() || Notification.permission !== "granted") {
    throw new Error("Permite las notificaciones en tu navegador para recibir avisos.");
  }
  const config = { icon: "/icon.svg", badge: "/icon.svg", lang: "es", ...options };
  if ("serviceWorker" in navigator) {
    try {
      const registration = await navigator.serviceWorker.getRegistration("/");
      if (registration?.active) {
        await registration.showNotification(title, config);
        return;
      }
    } catch {
      // Fall back to a regular browser notification.
    }
  }
  const notification = new Notification(title, config);
  notification.onclick = () => {
    window.focus();
    window.dispatchEvent(new Event("al-dia-reminders"));
    notification.close();
  };
}

export default function PaymentsApp({ account, onLogout, onAccountChange }) {
  const accountId = account.id;
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState("resumen");
  const [now, setNow] = useState(null);
  const [modal, setModal] = useState(null);
  const [toast, setToast] = useState(null);
  const [filter, setFilter] = useState("pending");
  const [permission, setPermission] = useState("default");
  const store = useRef(null);
  const locked = useRef(false);
  const sequence = useRef(0);
  const modalRef = useRef(null);
  modalRef.current = modal;

  const apply = useCallback((snapshot) => {
    store.current = snapshot;
    setData(snapshot.data);
  }, []);

  const load = useCallback(async (silent = false) => {
    if (locked.current) return;
    const request = ++sequence.current;
    try {
      const response = await fetch("/api/data", { cache: "no-store", headers: { "X-AlDia-Account": accountId } });
      const body = await response.json();
      if (response.status === 401) {
        window.dispatchEvent(new CustomEvent("al-dia-session-ended", { detail: body.error }));
        return;
      }
      if (!response.ok) throw new Error(body.error || "No pudimos cargar tus pagos.");
      if (request !== sequence.current || locked.current) return;
      if (!store.current || body.version !== store.current.version) apply(body);
      setLoadError("");
    } catch (error) {
      if (!silent && request === sequence.current) {
        setLoadError(error.message || "No pudimos cargar tus pagos.");
      }
    }
  }, [apply, accountId]);

  useEffect(() => {
    setNow(new Date());
    setView(routeFromHash());
    if (window.location.hash === "#recordatorios") setModal({ type: "reminders" });
    setPermission(notificationSupport() ? Notification.permission : "unsupported");
    load();

    const onHash = () => {
      if (window.location.hash === "#recordatorios") {
        setModal({ type: "reminders" });
        return;
      }
      setView(routeFromHash());
      window.scrollTo(0, 0);
    };
    const openReminders = () => {
      if (!locked.current && !modalRef.current) setModal({ type: "reminders" });
    };
    const onMessage = (event) => {
      if (event.data?.type === "open-reminders") openReminders();
    };
    const refresh = () => {
      setNow(new Date());
      setPermission(notificationSupport() ? Notification.permission : "unsupported");
      if (document.visibilityState === "visible" && !modalRef.current) load(true);
    };
    window.addEventListener("hashchange", onHash);
    window.addEventListener("al-dia-reminders", openReminders);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    const timer = setInterval(() => {
      setNow(new Date());
      if (document.visibilityState === "visible" && !modalRef.current) load(true);
    }, 30000);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
      navigator.serviceWorker.addEventListener("message", onMessage);
    }
    return () => {
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("al-dia-reminders", openReminders);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      clearInterval(timer);
      if ("serviceWorker" in navigator) navigator.serviceWorker.removeEventListener("message", onMessage);
    };
  }, [load]);

  useEffect(() => {
    const show = (event) => setToast({ message: event.detail, error: true });
    window.addEventListener("al-dia-logout-error", show);
    window.addEventListener("al-dia-auth-warning", show);
    return () => {
      window.removeEventListener("al-dia-logout-error", show);
      window.removeEventListener("al-dia-auth-warning", show);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.undo ? 9000 : 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  const commit = useCallback(async (transform, message, options = {}) => {
    if (locked.current) return { error: "Espera un momento mientras guardamos el cambio anterior." };
    if (!store.current) return { error: "Tus pagos aún no se han cargado." };
    locked.current = true;
    sequence.current++;
    setBusy(true);
    try {
      const next = validateData(transform(store.current.data));
      const response = await fetch("/api/data", {
        method: "PUT",
        headers: { "Content-Type": "application/json", "X-AlDia-Account": accountId, "X-AlDia-Activity": "1" },
        body: JSON.stringify({ data: next, version: store.current.version }),
      });
      const body = await response.json();
      if (response.status === 401) {
        window.dispatchEvent(new CustomEvent("al-dia-session-ended", { detail: body.error }));
        return { error: body.error };
      }
      if (response.status === 409 && body.data) {
        apply({ data: body.data, version: body.version });
        setModal(null);
        setToast({ message: body.error, error: true });
        return { error: body.error };
      }
      if (!response.ok) throw new Error(body.error || "No pudimos guardar los cambios.");
      apply(body);
      if (options.close !== false) setModal(null);
      if (message) {
        setToast({
          message,
          undo: options.undo ? (current) => options.undo(current, body.data) : null,
        });
      }
      return { ok: true };
    } catch (error) {
      const message = error instanceof TypeError
        ? "No pudimos conectar con el servidor. Revisa tu conexión e inténtalo de nuevo."
        : error.message || "No pudimos guardar los cambios.";
      return { error: message };
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }, [apply, accountId]);

  const report = useCallback(async (promise) => {
    const result = await promise;
    if (result?.error) setToast((t) => t?.error && t.message === result.error ? t : { message: result.error, error: true });
    return result;
  }, []);

  const timezone = data?.settings.timezone || "America/Bogota";
  const today = now ? todayIn(timezone, now) : "";
  const pending = useMemo(() => data ? activeBills(data) : [], [data]);
  const alerts = useMemo(() => data && today ? reminders(data, today) : [], [data, today]);
  const unread = alerts.filter((a) => !data.read.includes(a.key));

  useEffect(() => {
    if (!data || !now || !data.settings.browserNotifications) return;
    if (!notificationSupport() || Notification.permission !== "granted") return;
    if (timeIn(data.settings.timezone, now) < data.settings.notificationTime) return;

    const eligible = alerts.filter((a) => !a.bill.sample);
    if (!eligible.length) return;
    let cancelled = false;

    const send = async () => {
      if (cancelled) return;
      let sent = { day: today, keys: [] };
      try {
        const saved = JSON.parse(localStorage.getItem("al-dia-notified") || "null");
        if (saved?.day === today && Array.isArray(saved.keys)) sent = saved;
      } catch {}
      const fresh = eligible.filter((a) => !sent.keys.includes(a.key));
      if (!fresh.length) return;
      const title = fresh.length === 1
        ? `${fresh[0].bill.name}: ${dueText(fresh[0].bill.dueDate, today).toLowerCase()}`
        : `Tienes ${fresh.length} pagos por atender`;
      const body = fresh.length === 1
        ? `${money(fresh[0].bill.amount, data.settings.currency)} · Vencimiento: ${formatDate(fresh[0].bill.dueDate)}`
        : fresh.slice(0, 4).map((a) => a.bill.name).join(", ") + (fresh.length > 4 ? ` y ${fresh.length - 4} más` : "");
      try {
        await showNotification(title, { body, tag: `al-dia-${today}` });
        try {
          localStorage.setItem("al-dia-notified", JSON.stringify({
            day: today,
            keys: [...sent.keys, ...fresh.map((a) => a.key)],
          }));
        } catch {}
      } catch {
        // In-app reminders remain available if the browser cannot display notifications.
      }
    };
    if (navigator.locks) navigator.locks.request("al-dia-notifications", send).catch(() => {});
    else send();
    return () => { cancelled = true; };
  }, [data, now, today, alerts]);

  function navigate(next, nextFilter) {
    if (nextFilter) setFilter(nextFilter);
    setView(next);
    if (window.location.hash !== `#${next}`) window.history.pushState(null, "", `#${next}`);
    window.scrollTo(0, 0);
  }

  useEffect(() => {
    const onPop = () => setView(routeFromHash());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  if (!data || !now) {
    return (
      <main className="loading-screen">
        <div className="brand"><span className="brand-mark"><Check size={23} /></span>al día<span className="brand-dot">.</span></div>
        {loadError ? (
          <div className="card loading-card">
            <CircleAlert size={30} />
            <h1>No pudimos abrir tus pagos</h1>
            <p>{loadError}</p>
            <button className="button primary" onClick={() => load()}><RefreshCw size={17} /> Reintentar</button>
          </div>
        ) : <p role="status">Cargando tus pagos…</p>}
      </main>
    );
  }

  const currency = data.settings.currency;
  const fmt = (value) => money(value, currency);
  const samples = hasSamples(data);
  const isEmpty = data.bills.length === 0 && data.history.length === 0;

  const openAdd = (initialDate) => setModal({ type: "bill", initialDate: typeof initialDate === "string" ? initialDate : undefined });
  const openEdit = (bill) => setModal({ type: "bill", bill });
  const openPay = (bill) => setModal({ type: "pay", bill });

  function clearSamples() {
    const removedBills = data.bills.filter((b) => b.sample);
    const removedHistory = data.history.filter((h) => h.sample);
    return report(commit(removeSamples, "Datos de ejemplo eliminados. Tus pagos se conservaron.", {
      undo: (current) => ({
        ...current,
        bills: [...current.bills, ...removedBills.filter((b) => !current.bills.some((c) => c.id === b.id))],
        history: [...current.history, ...removedHistory.filter((h) => !current.history.some((c) => c.id === h.id))],
      }),
    }));
  }

  function loadSamples() {
    if (hasSamples(store.current.data)) return;
    return report(commit((current) => addSamples(current, today), "Datos de ejemplo agregados. Puedes quitarlos cuando quieras."));
  }

  function deleteBill(bill) {
    const count = data.history.filter((h) => h.billId === bill.id).length;
    setModal({
      type: "confirm",
      config: {
        title: "¿Eliminar este pago?",
        message: `Se eliminará «${bill.name}»${bill.frequency !== "once" ? " y todas sus próximas repeticiones" : ""}.${count ? " Su historial se conservará a menos que elijas eliminarlo también." : ""}`,
        checkbox: count ? `Eliminar también sus ${count} ${count === 1 ? "registro" : "registros"} del historial` : null,
        confirm: "Eliminar pago",
        danger: true,
        onConfirm: (removeHistory) => {
          const before = store.current.data;
          const original = before.bills.find((b) => b.id === bill.id);
          const removed = removeHistory ? before.history.filter((h) => h.billId === bill.id) : [];
          return commit(
            (current) => ({
              ...current,
              bills: current.bills.filter((b) => b.id !== bill.id),
              history: removeHistory ? current.history.filter((h) => h.billId !== bill.id) : current.history,
            }),
            "Pago eliminado.",
            {
              undo: (current) => ({
                ...current,
                bills: original && !current.bills.some((b) => b.id === original.id) ? [...current.bills, original] : current.bills,
                history: [...current.history, ...removed.filter((h) => !current.history.some((c) => c.id === h.id))],
              }),
            },
          );
        },
      },
    });
  }

  function undoPayment(entryId) {
    return commit((current) => undoPaid(current, entryId), "El pago volvió a quedar pendiente.");
  }

  function exportCalendar(onlyId = null) {
    const available = activeBills(store.current.data).filter((b) => !onlyId || b.id === onlyId);
    if (!available.length) {
      setToast({ message: "No hay pagos pendientes para exportar al calendario." });
      return;
    }
    download("al-dia-pagos.ics", calendarFile(store.current.data, today, onlyId), "text/calendar;charset=utf-8");
    setToast({ message: "Calendario descargado. Importa el archivo en tu aplicación de calendario." });
  }

  async function enableNotifications() {
    if (!notificationSupport()) {
      setPermission("unsupported");
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result !== "granted") {
        setToast({
          message: result === "denied"
            ? "El navegador bloqueó las notificaciones. Puedes cambiar este permiso en la configuración del sitio."
            : "No se activaron las notificaciones del navegador.",
          error: true,
        });
        return;
      }
      await report(commit(
        (current) => ({ ...current, settings: { ...current.settings, browserNotifications: true } }),
        "Notificaciones del navegador activadas.",
        { close: false },
      ));
    } catch {
      setToast({ message: "No fue posible activar las notificaciones en este navegador.", error: true });
    }
  }

  async function testNotification() {
    try {
      await showNotification("Al día — notificación de prueba", {
        body: "Así se verán tus recordatorios de pago.",
        tag: "al-dia-test",
      });
      setToast({ message: "Notificación de prueba enviada." });
    } catch (error) {
      setToast({ message: error.message || "No fue posible enviar la notificación.", error: true });
    }
  }

  const actions = { onPay: openPay, onEdit: openEdit, onDelete: deleteBill, busy };
  const overdue = pending.filter((b) => b.dueDate < today);
  const soon = pending.filter((b) => b.dueDate >= today && diffDays(b.dueDate, today) <= 7);
  const paidMonth = data.history.filter((h) => h.paidDate.startsWith(today.slice(0, 7)));

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#resumen" onClick={(e) => { e.preventDefault(); navigate("resumen"); }}>
          <span className="brand-mark"><Check size={23} strokeWidth={2.6} /></span>
          <span>al día<span className="brand-dot">.</span></span>
        </a>
        <div className="sidebar-label">MI ORGANIZACIÓN</div>
        <nav aria-label="Navegación principal">
          {NAV.map(({ id, label, mobile, icon: Icon }) => (
            <a
              key={id}
              href={`#${id}`}
              className={`nav-item ${view === id ? "active" : ""}`}
              aria-current={view === id ? "page" : undefined}
              onClick={(e) => { e.preventDefault(); navigate(id, id === "pagos" ? "pending" : undefined); }}
            >
              <Icon size={20} strokeWidth={1.8} />
              <span className="desktop-label">{label}</span>
              <span className="mobile-label">{mobile}</span>
              {id === "pagos" && pending.length > 0 && <span className="nav-count">{pending.length}</span>}
            </a>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-tip">
            <CalendarPlus size={23} />
            <strong>Lleva tus fechas contigo</strong>
            <p>Exporta tus vencimientos a tu calendario para recibir alertas allí también.</p>
            <button type="button" onClick={() => exportCalendar()}>Exportar calendario <ArrowUpRight size={15} /></button>
          </div>
          <div className="private-note"><ShieldCheck size={17} /><span>Tus pagos son personales<br />y se guardan en tu cuenta.</span></div>
        </div>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <a className="brand mobile-brand" href="#resumen" onClick={(e) => { e.preventDefault(); navigate("resumen"); }}>
            <span className="brand-mark"><Check size={19} strokeWidth={2.6} /></span><span>al día<span className="brand-dot">.</span></span>
          </a>
          <div className="topbar-date"><CalendarDays size={17} /><span>{capitalize(formatDate(today, { weekday: "long", day: "numeric", month: "long", year: "numeric" }))}</span></div>
          <div className="topbar-right">
            <span className="save-state" role="status"><CloudCheck size={16} />{busy ? "Guardando…" : "Guardado"}</span>
            <button className="button secondary account-logout" onClick={onLogout} aria-label={account.legacy ? "Ir al inicio de sesión" : "Cerrar sesión"} title={account.legacy ? "Ir al inicio de sesión" : `Cerrar sesión: ${account.email}`}><LogOut size={16} /><span>{account.legacy ? "Crear cuenta" : "Salir"}</span></button>
            <button className="currency-pill" onClick={() => navigate("configuracion")} aria-label={`Moneda: ${currency}. Cambiar configuración`}>{currency}</button>
            <button className="icon-button notification-button" aria-label={`Recordatorios: ${unread.length} sin leer`} onClick={() => setModal({ type: "reminders" })}>
              <Bell size={21} />
              {unread.length > 0 && <span className="notification-count">{unread.length > 99 ? "99+" : unread.length}</span>}
            </button>
          </div>
        </header>

        <main className="content">
          <div className="page-heading">
            <div>
              <h1>{TITLES[view][0]}</h1>
              <p>{TITLES[view][1]}</p>
            </div>
            {view !== "configuracion" && <button className="button primary add-button" onClick={() => openAdd()} disabled={busy}><Plus size={19} /> Agregar pago</button>}
          </div>

          {samples && (
            <div className="sample-banner" role="region" aria-label="Datos de ejemplo">
              <Sparkles size={19} />
              <p><strong>Estás viendo datos de ejemplo.</strong> Son ficticios y están identificados con la etiqueta «Ejemplo».</p>
              <button className="button sample-remove" onClick={clearSamples} disabled={busy}><Trash2 size={16} /> Quitar datos de ejemplo</button>
            </div>
          )}

          {view === "resumen" && (
            <>
              {isEmpty && (
                <section className="welcome">
                  <div className="welcome-icon"><Wallet size={30} /></div>
                  <div>
                    <h2>Empieza a organizar tus pagos</h2>
                    <p>Agrega tu administración, servicios, arriendo o suscripciones. Aquí verás cuánto debes pagar y cuándo vence cada cuenta.</p>
                    <div className="welcome-actions">
                      <button className="button primary" onClick={() => openAdd()} disabled={busy}><Plus size={18} /> Agregar mi primer pago</button>
                      <button className="button secondary" onClick={loadSamples} disabled={busy}><Sparkles size={17} /> Explorar con datos de ejemplo</button>
                    </div>
                  </div>
                </section>
              )}

              <section className="stats" aria-label="Resumen financiero">
                <button className="stat-card featured" onClick={() => navigate("pagos", "pending")}>
                  <span className="stat-top">Total pendiente <span className="stat-icon"><Wallet size={19} /></span></span>
                  <strong>{fmt(sum(pending))}</strong>
                  <span className="stat-bottom">{pending.length} {pending.length === 1 ? "pago pendiente" : "pagos pendientes"}<ArrowUpRight size={16} /></span>
                </button>
                <button className="stat-card" onClick={() => navigate("pagos", "overdue")}>
                  <span className="stat-top">Pagos vencidos <span className="stat-icon red"><CircleAlert size={19} /></span></span>
                  <strong>{fmt(sum(overdue))}</strong>
                  <span className="stat-bottom">{overdue.length ? `${overdue.length} ${overdue.length === 1 ? "pago requiere" : "pagos requieren"} tu atención` : "No tienes pagos vencidos"}<ArrowUpRight size={16} /></span>
                </button>
                <button className="stat-card" onClick={() => navigate("pagos", "soon")}>
                  <span className="stat-top">Próximos 7 días <span className="stat-icon amber"><Clock3 size={19} /></span></span>
                  <strong>{fmt(sum(soon))}</strong>
                  <span className="stat-bottom">{soon.length} {soon.length === 1 ? "pago" : "pagos"}, incluidos los de hoy<ArrowUpRight size={16} /></span>
                </button>
                <button className="stat-card" onClick={() => navigate("historial")}>
                  <span className="stat-top">Pagado este mes <span className="stat-icon green"><CheckCircle2 size={19} /></span></span>
                  <strong>{fmt(sum(paidMonth))}</strong>
                  <span className="stat-bottom">{paidMonth.length} {paidMonth.length === 1 ? "pago registrado" : "pagos registrados"}<ArrowUpRight size={16} /></span>
                </button>
              </section>

              <div className="charts-grid">
                <MonthlyChart data={data} today={today} />
                <CategoryChart data={data} today={today} pending={pending} />
              </div>

              <div className="dashboard-bottom">
                <section className="card">
                  <div className="card-header">
                    <div><h2>Próximos pagos</h2><p>Ordenados por fecha de vencimiento</p></div>
                    <button className="link-button" onClick={() => navigate("pagos", "pending")}>Ver todos <ArrowRight size={16} /></button>
                  </div>
                  {pending.length ? (
                    <BillList bills={pending.slice(0, 5)} data={data} today={today} {...actions} compact />
                  ) : (
                    <Empty icon={CheckCircle2} title="Todo al día" action={<button className="button secondary" onClick={() => openAdd()}><Plus size={17} /> Agregar pago</button>}>
                      No tienes pagos pendientes en este momento.
                    </Empty>
                  )}
                </section>

                <section className="card reminders-card">
                  <div className="card-header">
                    <div><h2>Recordatorios</h2><p>Cuentas que necesitan tu atención</p></div>
                    <span className="reminder-icon"><Bell size={19} /></span>
                  </div>
                  {alerts.length ? (
                    <div className="reminder-list">
                      {alerts.slice(0, 4).map(({ bill, key }) => (
                        <button className="reminder-item" key={key} onClick={() => openPay(bill)} disabled={busy}>
                          <span className={`reminder-dot ${statusOf(bill, today)}`} />
                          <span className="reminder-content">
                            <strong>{bill.name}</strong>
                            <span className={bill.dueDate < today ? "danger-text" : ""}>{dueText(bill.dueDate, today)}</span>
                          </span>
                          <span className="reminder-amount">{fmt(bill.amount)}</span>
                        </button>
                      ))}
                      {alerts.length > 4 && <button className="link-button more-reminders" onClick={() => setModal({ type: "reminders" })}>Ver los {alerts.length} recordatorios <ArrowRight size={15} /></button>}
                    </div>
                  ) : (
                    <Empty icon={Bell} title="Sin recordatorios por ahora">Te avisaremos cuando se acerque un vencimiento.</Empty>
                  )}
                  <div className="reminder-footer">
                    {permission === "granted" && data.settings.browserNotifications ? (
                      <p><CheckCircle2 size={16} /> Notificaciones activadas mientras la app está abierta.</p>
                    ) : (
                      <button className="button secondary full-width" onClick={() => navigate("configuracion")}><Bell size={16} /> Configurar notificaciones</button>
                    )}
                  </div>
                </section>
              </div>
              <p className="dashboard-note"><Info size={15} /> Los totales pendientes incluyen el próximo vencimiento sin pagar de cada cuenta. Valores expresados en {currency}.</p>
            </>
          )}

          {view === "pagos" && <PaymentsView data={data} today={today} filter={filter} setFilter={setFilter} actions={actions} openAdd={openAdd} />}
          {view === "calendario" && <CalendarView data={data} today={today} actions={actions} openAdd={openAdd} exportCalendar={exportCalendar} />}
          {view === "historial" && (
            <HistoryView
              data={data}
              busy={busy}
              onUndo={(entry) => report(undoPayment(entry.id))}
              onDelete={(entry) => setModal({
                type: "confirm",
                config: {
                  title: "¿Eliminar registro del historial?",
                  message: `Se eliminará el registro de «${entry.name}» por ${fmt(entry.amount)}. Esto no cambiará los pagos pendientes. Si quieres volver a dejarlo pendiente, usa la opción Deshacer.`,
                  confirm: "Eliminar registro",
                  danger: true,
                  onConfirm: () => commit(
                    (current) => ({ ...current, history: current.history.filter((h) => h.id !== entry.id) }),
                    "Registro eliminado del historial.",
                  ),
                },
              })}
            />
          )}
          {view === "configuracion" && (
            <>
            <AccountSecurity account={account} data={data} onLogout={onLogout} onAccountChange={onAccountChange} />
            <SettingsView
              key={JSON.stringify(data.settings)}
              data={data}
              today={today}
              busy={busy}
              permission={permission}
              commit={commit}
              report={report}
              enableNotifications={enableNotifications}
              testNotification={testNotification}
              exportCalendar={exportCalendar}
              loadSamples={loadSamples}
              clearSamples={clearSamples}
              setModal={setModal}
              setToast={setToast}
            />
            </>
          )}
        </main>
      </div>

      {modal?.type === "bill" && (
        <BillForm
          bill={modal.bill}
          initialDate={modal.initialDate}
          data={data}
          today={today}
          busy={busy}
          onClose={() => setModal(null)}
          onDelete={deleteBill}
          onCalendar={exportCalendar}
          onSave={(bill, editing) => commit(
            (current) => {
              if (editing && !current.bills.some((b) => b.id === bill.id)) throw new Error("Este pago ya no existe.");
              return {
                ...current,
                bills: editing ? current.bills.map((b) => b.id === bill.id ? bill : b) : [...current.bills, bill],
              };
            },
            editing ? "Cambios guardados." : "Pago agregado correctamente.",
          )}
        />
      )}

      {modal?.type === "pay" && (
        <PayForm
          bill={modal.bill}
          data={data}
          today={today}
          busy={busy}
          onClose={() => setModal(null)}
          onSave={(payment) => {
            let entryId;
            return commit(
              (current) => {
                const next = markPaid(current, modal.bill.id, payment);
                entryId = next.history[0].id;
                return next;
              },
              !followingPaymentDate(modal.bill)
                ? (modal.bill.credit ? "Última cuota registrada. El crédito quedó finalizado." : "Pago registrado en tu historial.")
                : "Pago registrado. El siguiente vencimiento ya está programado.",
              { undo: (current) => undoPaid(current, entryId) },
            );
          }}
        />
      )}

      {modal?.type === "confirm" && <ConfirmDialog config={modal.config} busy={busy} onClose={() => setModal(null)} />}

      {modal?.type === "reminders" && (
        <Modal title="Recordatorios" description="Avisos según la anticipación que elegiste para cada pago." onClose={() => setModal(null)} busy={busy}>
          {alerts.length ? (
            <>
              <div className="notification-toolbar">
                <span>{alerts.length} {alerts.length === 1 ? "recordatorio activo" : "recordatorios activos"}</span>
                <button className="link-button" disabled={busy || unread.length === 0} onClick={() => report(commit(
                  (current) => ({ ...current, read: alerts.map((a) => a.key) }),
                  null,
                  { close: false },
                ))}><Check size={16} /> Marcar todos como leídos</button>
              </div>
              <div className="notification-list">
                {alerts.map(({ bill, key }) => (
                  <div className={`notification-item ${data.read.includes(key) ? "read" : "unread"}`} key={key}>
                    <CategoryIcon category={bill.category} />
                    <div className="notification-content">
                      <div className="bill-name"><strong>{bill.name}</strong>{bill.sample && <SampleTag />}</div>
                      <Status bill={bill} today={today} />
                      <span className="muted small-text">{fmt(bill.amount)} · {formatDate(bill.dueDate)}</span>
                    </div>
                    <button className="button pay-button" disabled={busy} onClick={() => openPay(bill)} aria-label={`Pagar recordatorio: ${bill.name}`}>Pagar</button>
                  </div>
                ))}
              </div>
            </>
          ) : <Empty icon={Bell} title="No tienes recordatorios pendientes">Cuando se acerque un vencimiento, aparecerá aquí.</Empty>}
          <div className="modal-footer">
            <button className="button secondary" onClick={() => { setModal(null); navigate("configuracion"); }}><Settings size={16} /> Configurar notificaciones</button>
          </div>
        </Modal>
      )}

      {toast && (
        <div
          key={toast.id}
          popover="manual"
          ref={(element) => {
            if (element && !element.matches(":popover-open")) {
              try { element.showPopover(); } catch {}
            }
          }}
          className={`toast ${toast.error ? "error" : ""}`}
          role={toast.error ? "alert" : "status"}
        >
          {toast.error ? <CircleAlert size={19} /> : <CheckCircle2 size={19} />}
          <span>{toast.message}</span>
          {toast.undo && (
            <button disabled={busy} onClick={() => {
              const undo = toast.undo;
              setToast(null);
              report(commit(undo, "Cambio deshecho."));
            }}>Deshacer</button>
          )}
          <button className="toast-close" aria-label="Cerrar mensaje" onClick={() => setToast(null)}><X size={17} /></button>
        </div>
      )}
    </div>
  );
}

function PaymentsView({ data, today, filter, setFilter, actions, openAdd }) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const pending = activeBills(data);
  const tabs = [
    ["pending", "Pendientes", pending.length],
    ["overdue", "Vencidos", pending.filter((b) => statusOf(b, today) === "overdue").length],
    ["soon", "Próximos 7 días", pending.filter((b) => ["today", "soon"].includes(statusOf(b, today))).length],
    ["completed", "Finalizados", data.bills.filter((b) => b.completed).length],
    ["all", "Todos", data.bills.length],
  ];
  const filtered = [...data.bills]
    .sort((a, b) => Number(a.completed) - Number(b.completed) || a.dueDate.localeCompare(b.dueDate))
    .filter((b) => {
      const status = statusOf(b, today);
      if (filter === "pending" && b.completed) return false;
      if (filter === "overdue" && status !== "overdue") return false;
      if (filter === "soon" && !["today", "soon"].includes(status)) return false;
      if (filter === "completed" && !b.completed) return false;
      if (category !== "all" && b.category !== category) return false;
      return !search || normalize(`${b.name} ${b.notes} ${CATEGORIES[b.category].label}`).includes(normalize(search));
    });

  return (
    <section className="card">
      <div className="tabs" role="group" aria-label="Filtrar pagos por estado">
        {tabs.map(([key, label, count]) => (
          <button key={key} className={filter === key ? "active" : ""} aria-pressed={filter === key} onClick={() => setFilter(key)}>
            {label}<span>{count}</span>
          </button>
        ))}
      </div>
      <div className="filters">
        <label className="search"><Search size={18} /><input type="search" placeholder="Buscar un pago…" aria-label="Buscar pagos" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
        <select aria-label="Filtrar por categoría" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="all">Todas las categorías</option>
          {Object.entries(CATEGORIES).map(([key, c]) => <option key={key} value={key}>{c.label}</option>)}
        </select>
      </div>
      {filtered.length ? (
        <>
          <BillList bills={filtered} data={data} today={today} {...actions} />
          <div className="list-footer"><span>{filtered.length} {filtered.length === 1 ? "pago" : "pagos"}</span><strong>Total: {money(sum(filtered), data.settings.currency)}</strong></div>
        </>
      ) : (
        <Empty
          title={data.bills.length ? "No hay pagos con estos filtros" : "Aún no has agregado pagos"}
          action={data.bills.length && (search || category !== "all")
            ? <button className="button secondary" onClick={() => { setSearch(""); setCategory("all"); setFilter("all"); }}>Limpiar filtros</button>
            : <button className="button primary" onClick={() => openAdd()}><Plus size={17} /> Agregar pago</button>}
        >
          {data.bills.length ? "Prueba con otro estado, categoría o término de búsqueda." : "Registra tu primera cuenta para empezar a recibir recordatorios."}
        </Empty>
      )}
    </section>
  );
}

function CalendarView({ data, today, actions, openAdd, exportCalendar }) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState(today);
  const first = `${month}-01`;
  const last = addDays(addMonths(first, 1), -1);
  const offset = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const days = Number(last.slice(8));
  const cells = Array.from({ length: Math.ceil((offset + days) / 7) * 7 }, (_, i) => addDays(first, i - offset));

  const events = useMemo(() => {
    const result = [];
    for (const bill of activeBills(data)) result.push(...occurrences(bill, first, last, 62));
    return result.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [data, first, last]);
  const paid = data.history.filter((h) => h.dueDate >= first && h.dueDate <= last);
  const selectedEvents = events.filter((e) => e.dueDate === selected);
  const selectedPaid = paid.filter((h) => h.dueDate === selected);

  function changeMonth(delta) {
    const next = addMonths(first, delta);
    setMonth(next.slice(0, 7));
    setSelected(next.slice(0, 7) === today.slice(0, 7) ? today : next);
  }

  return (
    <div className="calendar-layout">
      <section className="card calendar-card">
        <div className="calendar-header">
          <h2>{monthName(month)}</h2>
          <div className="calendar-controls">
            <button className="button secondary small-button" onClick={() => { setMonth(today.slice(0, 7)); setSelected(today); }}>Hoy</button>
            <button className="icon-button bordered" aria-label="Mes anterior" onClick={() => changeMonth(-1)}><ChevronLeft size={19} /></button>
            <button className="icon-button bordered" aria-label="Mes siguiente" onClick={() => changeMonth(1)}><ChevronRight size={19} /></button>
          </div>
        </div>
        <div className="calendar-grid">
          {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((d) => <div className="weekday" key={d}>{d}</div>)}
          {cells.map((day) => {
            const dayEvents = events.filter((e) => e.dueDate === day);
            const dayPaid = paid.filter((h) => h.dueDate === day);
            const count = dayEvents.length + dayPaid.length;
            return (
              <button
                type="button"
                key={day}
                className={`calendar-day ${day.slice(0, 7) !== month ? "outside" : ""} ${day === today ? "today" : ""} ${day === selected ? "selected" : ""}`}
                aria-label={`${formatDate(day, { day: "numeric", month: "long", year: "numeric" })}, ${count} ${count === 1 ? "pago" : "pagos"}`}
                aria-pressed={day === selected}
                onClick={() => {
                  setSelected(day);
                  if (day.slice(0, 7) !== month) setMonth(day.slice(0, 7));
                }}
              >
                <span className="day-number">{Number(day.slice(8))}</span>
                <span className="day-events">
                  {dayEvents.slice(0, 3).map((e) => (
                    <span key={e.id} className={`calendar-event ${e.dueDate < today ? "overdue" : ""}`} style={{ "--event-color": CATEGORIES[e.category].color }}>
                      <i /><span>{e.name}</span>
                    </span>
                  ))}
                  {dayPaid.slice(0, Math.max(0, 3 - dayEvents.length)).map((h) => (
                    <span key={h.id} className="calendar-event paid"><i /><span>{h.name}</span></span>
                  ))}
                  {count > 3 && <span className="more-events">+{count - 3} más</span>}
                </span>
              </button>
            );
          })}
        </div>
        <div className="calendar-legend">
          <span><i className="legend-pending" />Pendiente</span>
          <span><i className="legend-overdue" />Vencido</span>
          <span><i className="legend-paid" />Pagado</span>
          <strong>Pendiente del mes: {money(sum(events), data.settings.currency)}</strong>
        </div>
      </section>

      <aside className="calendar-side">
        <section className="card">
          <div className="card-header">
            <div><h2>{capitalize(formatDate(selected, { weekday: "long", day: "numeric", month: "long" }))}</h2><p>Vencimientos del día</p></div>
          </div>
          <div className="day-detail">
            {selectedEvents.map((e) => (
              <div className="day-payment" key={e.id}>
                <div className="day-payment-top">
                  <CategoryIcon category={e.category} small />
                      <div><strong>{e.name}</strong><span>{money(e.amount, data.settings.currency)}</span>{e.credit && <span>Cuota {e.installmentNumber} de {e.credit.total}</span>}</div>
                </div>
                {e.sample && <SampleTag />}
                {e.projected ? (
                  <p className="form-hint"><Repeat size={15} /> Próxima repetición. Primero registra el vencimiento pendiente del {formatDate(data.bills.find((b) => b.id === e.id).dueDate)}.</p>
                ) : (
                  <div className="day-payment-actions">
                    <button className="button pay-button" disabled={actions.busy} onClick={() => actions.onPay(data.bills.find((b) => b.id === e.id))}>Pagar</button>
                    <button className="button secondary small-button" disabled={actions.busy} onClick={() => actions.onEdit(data.bills.find((b) => b.id === e.id))}>Editar</button>
                  </div>
                )}
              </div>
            ))}
            {selectedPaid.map((h) => (
              <div className="day-payment" key={h.id}>
                <div className="day-payment-top">
                  <CategoryIcon category={h.category} small />
                  <div><strong>{h.name}</strong><span>{money(h.amount, data.settings.currency)}</span></div>
                </div>
                <span className="status paid">Pagado el {formatDate(h.paidDate)}</span>
              </div>
            ))}
            {!selectedEvents.length && !selectedPaid.length && <p className="muted no-day-events">No hay vencimientos para este día.</p>}
            <button className="button secondary full-width" onClick={() => openAdd(selected)} disabled={actions.busy}><Plus size={17} /> Agregar en esta fecha</button>
          </div>
        </section>
        <section className="card calendar-export">
          <CalendarPlus size={25} />
          <h2>Exportar al calendario</h2>
          <p>Descarga tus vencimientos de los próximos 12 meses con alertas. El archivo es una copia y no se actualiza automáticamente.</p>
          <button className="button primary full-width" onClick={() => exportCalendar()}><Download size={17} /> Descargar calendario</button>
        </section>
      </aside>
    </div>
  );
}

function HistoryView({ data, busy, onUndo, onDelete }) {
  const [search, setSearch] = useState("");
  const [month, setMonth] = useState("all");
  const [category, setCategory] = useState("all");
  const [limit, setLimit] = useState(50);
  const history = sortedHistory(data);
  const months = [...new Set(history.map((h) => h.paidDate.slice(0, 7)))].sort().reverse();
  const filtered = history.filter((h) =>
    (month === "all" || h.paidDate.startsWith(month)) &&
    (category === "all" || h.category === category) &&
    (!search || normalize(`${h.name} ${h.notes} ${CATEGORIES[h.category].label}`).includes(normalize(search)))
  );

  return (
    <section className="card">
      <div className="history-summary">
        <div><span>Total pagado según los filtros</span><strong>{money(sum(filtered), data.settings.currency)}</strong><small>{filtered.length} {filtered.length === 1 ? "registro" : "registros"}</small></div>
        <button className="button secondary" disabled={!filtered.length} onClick={() => download("al-dia-historial.csv", historyCSV(filtered, data.settings.currency), "text/csv;charset=utf-8")}>
          <FileSpreadsheet size={17} /> Exportar CSV
        </button>
      </div>
      <div className="filters">
        <label className="search"><Search size={18} /><input type="search" placeholder="Buscar en el historial…" aria-label="Buscar en el historial" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
        <select aria-label="Filtrar historial por mes" value={month} onChange={(e) => setMonth(e.target.value)}>
          <option value="all">Todos los meses</option>
          {months.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
        </select>
        <select aria-label="Filtrar historial por categoría" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="all">Todas las categorías</option>
          {Object.entries(CATEGORIES).map(([key, c]) => <option key={key} value={key}>{c.label}</option>)}
        </select>
      </div>
      {filtered.length ? (
        <div className="history-list">
          {filtered.slice(0, limit).map((h) => (
            <div className="history-row" key={h.id} data-testid="history-row" data-name={h.name}>
              <div className="bill-main">
                <CategoryIcon category={h.category} />
                <div className="bill-title">
                  <div className="bill-name"><strong>{h.name}</strong>{h.sample && <SampleTag />}</div>
                  <span className="muted small-text">{CATEGORIES[h.category].label} · {METHODS[h.method]}{h.installment ? ` · Cuota ${h.installment.number} de ${h.installment.total}` : ""}</span>
                  {h.notes && <span className="history-notes">{h.notes}</span>}
                </div>
              </div>
              <div className="history-date"><span>Pagado el {formatDate(h.paidDate)}</span><small>Vencía el {formatDate(h.dueDate)}</small></div>
              <strong className="history-amount">{money(h.amount, data.settings.currency)}</strong>
              <div className="history-actions">
                {canUndo(data, h) && <button className="button secondary small-button" disabled={busy} onClick={() => onUndo(h)} aria-label={`Deshacer pago: ${h.name}`}><Undo2 size={15} /> Deshacer</button>}
                <button className="icon-button danger-hover" disabled={busy} onClick={() => onDelete(h)} aria-label={`Eliminar registro: ${h.name}`} title="Eliminar registro"><Trash2 size={17} /></button>
              </div>
            </div>
          ))}
          {filtered.length > limit && <div className="load-more"><button className="button secondary" onClick={() => setLimit(limit + 50)}>Mostrar más registros</button></div>}
        </div>
      ) : (
        <Empty icon={History} title={history.length ? "No encontramos registros" : "Tu historial está vacío"}>
          {history.length ? "Prueba con otros filtros de búsqueda." : "Cuando marques un pago como pagado, aparecerá aquí."}
        </Empty>
      )}
    </section>
  );
}

function SettingsView({
  data, today, busy, permission, commit, report, enableNotifications,
  testNotification, exportCalendar, loadSamples, clearSamples, setModal, setToast,
}) {
  const [settings, setSettings] = useState(data.settings);
  const fileRef = useRef(null);
  const set = (key, value) => setSettings((s) => ({ ...s, [key]: value }));
  const samples = hasSamples(data);

  function save(e) {
    e.preventDefault();
    const applySettings = () => commit(
      (current) => ({
        ...current,
        settings: {
          ...current.settings,
          currency: settings.currency,
          timezone: settings.timezone,
          defaultReminder: Number(settings.defaultReminder),
          notificationTime: settings.notificationTime,
        },
      }),
      "Configuración guardada.",
    );
    if (settings.currency !== data.settings.currency && (data.bills.length || data.history.length)) {
      setModal({
        type: "confirm",
        config: {
          title: "¿Cambiar la moneda?",
          message: `Todos tus valores se mostrarán en ${settings.currency}. Los montos conservarán el mismo número; la aplicación no realiza conversiones entre monedas.`,
          confirm: "Cambiar moneda",
          onConfirm: applySettings,
        },
      });
    } else {
      report(applySettings());
    }
  }

  async function importFile(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      if (file.size > 4 * 1024 * 1024) throw new Error("El archivo es demasiado grande. El máximo es 4 MB.");
      const parsed = JSON.parse(await file.text());
      const restored = validateData(parsed);
      setModal({
        type: "confirm",
        config: {
          title: "¿Restaurar esta copia de seguridad?",
          message: `La copia contiene ${restored.bills.length} pagos y ${restored.history.length} registros del historial. Reemplazará todos los datos actuales de esta aplicación.`,
          confirm: "Restaurar copia",
          danger: true,
          onConfirm: () => commit(() => restored, "Copia de seguridad restaurada."),
        },
      });
    } catch {
      setToast({ message: "No pudimos importar el archivo. Selecciona una copia de seguridad válida de Al día.", error: true });
    }
  }

  const enabled = data.settings.browserNotifications && permission === "granted";

  return (
    <div className="settings-grid">
      <section className="card settings-card">
        <div className="settings-title"><span className="stat-icon green"><Settings size={20} /></span><div><h2>Preferencias generales</h2><p>Moneda, fechas y recordatorios predeterminados.</p></div></div>
        <form onSubmit={save}>
          <fieldset disabled={busy} className="settings-fields">
            <label className="field"><span>Moneda</span>
              <select name="currency" value={settings.currency} onChange={(e) => set("currency", e.target.value)}>
                {Object.entries(CURRENCIES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
              <small>Todos los pagos usan una sola moneda.</small>
            </label>
            <label className="field"><span>Zona horaria</span>
              <select name="timezone" value={settings.timezone} onChange={(e) => set("timezone", e.target.value)}>
                {Object.entries(TIMEZONES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <label className="field"><span>Recordatorio para pagos nuevos</span>
              <select name="defaultReminder" value={settings.defaultReminder} onChange={(e) => set("defaultReminder", Number(e.target.value))}>
                {REMINDERS.map((n) => <option key={n} value={n}>{reminderLabel(n)}</option>)}
              </select>
              <small>Puedes cambiarlo en cada pago.</small>
            </label>
            <label className="field"><span>Hora de las notificaciones</span>
              <input type="time" required value={settings.notificationTime} onChange={(e) => set("notificationTime", e.target.value)} />
              <small>Los avisos del navegador se envían desde esta hora, una vez al día.</small>
            </label>
          </fieldset>
          <div className="settings-save"><button className="button primary" disabled={busy}>Guardar preferencias</button></div>
        </form>
      </section>

      <div className="settings-stack">
        <section className="card settings-card">
          <div className="settings-title"><span className="stat-icon amber"><Bell size={20} /></span><div><h2>Notificaciones</h2><p>Recibe avisos de tus próximos vencimientos.</p></div></div>
          <div className="notification-setting">
            <div><strong>Notificaciones del navegador</strong><p>{enabled ? "Activadas en este navegador." : permission === "denied" ? "Bloqueadas por el navegador." : permission === "unsupported" ? "Este navegador no admite notificaciones." : "Desactivadas."}</p></div>
            {enabled ? (
              <button className="button secondary" disabled={busy} onClick={() => report(commit(
                (current) => ({ ...current, settings: { ...current.settings, browserNotifications: false } }),
                "Notificaciones del navegador desactivadas.",
              ))}>Desactivar</button>
            ) : (
              <button className="button primary" disabled={busy || permission === "unsupported" || permission === "denied"} onClick={enableNotifications}>Activar</button>
            )}
          </div>
          <p className="info-box"><Info size={18} /><span>Las notificaciones solo se envían mientras Al día está abierto en el navegador. Si lo cierras, verás los recordatorios pendientes al volver. Para recibir alertas con la aplicación cerrada, exporta tus pagos a tu calendario.</span></p>
          {permission === "denied" && <p className="muted small-text">Para desbloquearlas, abre los permisos de este sitio en tu navegador y permite las notificaciones.</p>}
          <p className="muted small-text settings-paragraph">Los recordatorios dentro de la aplicación siempre están disponibles. Los datos de ejemplo no envían notificaciones automáticas al navegador.</p>
          {enabled && <button className="button secondary" onClick={testNotification}><Bell size={16} /> Enviar notificación de prueba</button>}
          <div className="setting-row">
            <div><strong>Alertas en tu calendario</strong><p>Exporta los próximos 12 meses a Google Calendar, Outlook o Apple Calendar. Los cambios posteriores requieren exportar de nuevo.</p></div>
            <button className="button secondary" onClick={() => exportCalendar()}><Download size={17} /> Exportar</button>
          </div>
        </section>

        <section className="card settings-card">
          <div className="settings-title"><span className="stat-icon green"><ShieldCheck size={20} /></span><div><h2>Tus datos</h2><p>Se guardan en tu cuenta y están disponibles al iniciar sesión en otro dispositivo.</p></div></div>
          <div className="setting-row">
            <div><strong>Copia de seguridad</strong><p>Descarga todos tus pagos, historial y preferencias.</p></div>
            <button className="button secondary" onClick={() => download(`al-dia-copia-${today}.json`, JSON.stringify(data, null, 2), "application/json")}><Download size={17} /> Descargar</button>
          </div>
          <div className="setting-row">
            <div><strong>Restaurar una copia</strong><p>Importa un archivo de copia de seguridad de Al día.</p></div>
            <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={importFile} aria-label="Importar copia de seguridad" />
            <button className="button secondary" disabled={busy} onClick={() => fileRef.current?.click()}><Upload size={17} /> Importar</button>
          </div>
          <div className="setting-row">
            <div><strong>Datos de ejemplo</strong><p>{samples ? "Quita todos los pagos e historial ficticios y conserva tus datos reales." : "Explora la aplicación con pagos ficticios que puedes quitar en cualquier momento."}</p></div>
            <button className="button secondary" disabled={busy} onClick={samples ? clearSamples : loadSamples}>{samples ? <><Trash2 size={16} /> Quitar ejemplos</> : <><Sparkles size={16} /> Cargar ejemplos</>}</button>
          </div>
          <div className="setting-row">
            <div><strong>Borrar todos los datos</strong><p>Elimina tus pagos, historial y preferencias para empezar de nuevo.</p></div>
            <button className="button secondary danger-text" disabled={busy} onClick={() => setModal({
              type: "confirm",
              config: {
                title: "¿Borrar todos los datos?",
                message: "Se eliminarán todos tus pagos, tu historial y tus preferencias. Esta acción no se puede deshacer. Puedes descargar una copia de seguridad antes de continuar.",
                confirm: "Borrar todo",
                danger: true,
                onConfirm: () => commit(() => initialData(), "Se borraron todos los datos."),
              },
            })}><Trash2 size={16} /> Borrar todo</button>
          </div>
        </section>
      </div>
    </div>
  );
}
