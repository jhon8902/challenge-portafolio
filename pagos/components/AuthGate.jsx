"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Eye, EyeOff, Mail, ShieldCheck } from "lucide-react";
import PaymentsApp from "./PaymentsApp.jsx";
import { Modal } from "./ui.jsx";

export async function authRequest(action, body = {}, accountId) {
  const headers = { "Content-Type": "application/json" };
  if (accountId) headers["X-AlDia-Account"] = accountId;
  let response;
  try {
    response = await fetch("/api/auth", {
      method: "POST",
      headers,
      body: JSON.stringify({ action, ...body }),
      cache: "no-store",
    });
  } catch {
    throw new Error("No pudimos conectar con el servidor. Revisa tu conexión.");
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error || "No pudimos completar la operación.");
    error.status = response.status;
    throw error;
  }
  return result;
}

function notifyTabs() {
  try { localStorage.setItem("al-dia-auth-change", String(Date.now()) + Math.random()); } catch {}
}

function clearBrowserData() {
  try { localStorage.removeItem("al-dia-notified"); } catch {}
}

export function PasswordInput({ name, label, value, onChange, autoComplete = "current-password", hint }) {
  const [visible, setVisible] = useState(false);
  return (
    <label className="field">
      <span>{label}</span>
      <span className="password-input">
        <input
          name={name}
          type={visible ? "text" : "password"}
          required
          minLength={autoComplete === "new-password" ? 12 : undefined}
          maxLength={128}
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <button type="button" className="icon-button" onClick={() => setVisible(!visible)} aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}>
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </span>
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function PrivacyNotice({ onClose }) {
  return (
    <Modal title="Aviso de privacidad" onClose={onClose}>
      <div className="privacy-content">
        <p>Al día guarda tu nombre, tu correo electrónico, los pagos que registras y tu historial para ofrecerte el servicio de organización y recordatorios.</p>
        <p>También guardamos información de seguridad, como los dispositivos desde los que inicias sesión y los eventos de acceso, para proteger tu cuenta.</p>
        <p>Los pagos se almacenan cifrados en la base de datos. Enviamos tu correo electrónico al servicio de correo únicamente para verificar tu cuenta o recuperar tu contraseña.</p>
        <p>Al día no solicita claves bancarias ni realiza pagos. Puedes descargar tus datos o eliminar tu cuenta y todos tus pagos desde Configuración.</p>
        <p>Si activas las notificaciones del navegador o exportas tu calendario, esos recordatorios quedarán sujetos a la configuración de tu dispositivo o aplicación de calendario.</p>
      </div>
      <div className="modal-footer"><button className="button primary" onClick={onClose}>Entendido</button></div>
    </Modal>
  );
}

export default function AuthGate() {
  const [state, setState] = useState({ loading: true });
  const [mode, setMode] = useState("login");
  const [notice, setNotice] = useState("");
  const [legacy, setLegacy] = useState(false);
  const [warning, setWarning] = useState(false);
  const lastActivity = useRef(Date.now());
  const lastSent = useRef(0);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/auth", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "No pudimos abrir la aplicación.");
      setState({ loading: false, ...body });
    } catch (error) {
      setState({ loading: false, error: error.message });
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const endSession = useCallback((message = "") => {
    clearBrowserData();
    setLegacy(false);
    setWarning(false);
    setNotice(message);
    setMode("login");
    setState((s) => ({ ...s, loading: false, user: null, error: null }));
    refresh();
  }, [refresh]);

  useEffect(() => {
    const expired = (event) => endSession(event.detail || "Tu sesión terminó. Inicia sesión de nuevo.");
    const storage = (event) => {
      if (event.key === "al-dia-auth-change") {
        // Remove the previous account's view before loading the current session.
        setState({ loading: true });
        setLegacy(false);
        refresh();
      }
    };
    window.addEventListener("al-dia-session-ended", expired);
    window.addEventListener("storage", storage);
    return () => {
      window.removeEventListener("al-dia-session-ended", expired);
      window.removeEventListener("storage", storage);
    };
  }, [endSession, refresh]);

  const userId = state.user?.id;
  useEffect(() => {
    if (!userId) return;
    lastActivity.current = Date.now();
    lastSent.current = Date.now();

    const activity = () => {
      const now = Date.now();
      if (now - lastActivity.current >= 30 * 60 * 1000) return;
      lastActivity.current = now;
      setWarning(false);
      if (now - lastSent.current > 60 * 1000) {
        lastSent.current = now;
        authRequest("touch", {}, userId).catch((error) => {
          if (error.status === 401) endSession("Tu sesión terminó. Inicia sesión de nuevo.");
        });
      }
    };
    const timer = setInterval(async () => {
      const idle = Date.now() - lastActivity.current;
      if (idle >= 30 * 60 * 1000) {
        try { await authRequest("logout"); } catch {}
        endSession("Cerramos tu sesión después de 30 minutos sin actividad.");
        notifyTabs();
      } else if (idle >= 28 * 60 * 1000) {
        setWarning(true);
      }
    }, 15000);

    const events = ["pointerdown", "keydown", "scroll", "touchstart"];
    for (const event of events) window.addEventListener(event, activity, { passive: true });
    return () => {
      clearInterval(timer);
      for (const event of events) window.removeEventListener(event, activity);
    };
  }, [userId, endSession]);

  async function logout() {
    try {
      await authRequest("logout");
      endSession("Cerraste sesión correctamente.");
      notifyTabs();
    } catch (error) {
      // Keep the user informed if the server could not revoke the session.
      window.dispatchEvent(new CustomEvent("al-dia-logout-error", { detail: error.message }));
    }
  }

  if (state.loading) {
    return <main className="loading-screen"><Brand /><p role="status">Cargando…</p></main>;
  }
  if (state.error) {
    return (
      <main className="loading-screen">
        <Brand />
        <div className="card loading-card">
          <h1>No pudimos abrir Al día</h1>
          <p>{state.error}</p>
          <button className="button primary" onClick={refresh}>Reintentar</button>
        </div>
      </main>
    );
  }

  if (state.user) {
    return (
      <>
        <PaymentsApp
          key={state.user.id}
          account={state.user}
          onLogout={logout}
          onAccountChange={(user) => setState((s) => ({ ...s, user }))}
        />
        {warning && (
          <Modal title="Tu sesión está por cerrarse" onClose={() => setWarning(false)}>
            <p>Por seguridad, cerraremos tu sesión después de 30 minutos sin actividad.</p>
            <div className="modal-footer">
              <button className="button secondary" onClick={logout}>Cerrar sesión</button>
              <button className="button primary" onClick={async () => {
                try {
                  await authRequest("touch", {}, state.user.id);
                  lastActivity.current = Date.now();
                  setWarning(false);
                } catch {
                  endSession("Tu sesión terminó. Inicia sesión de nuevo.");
                }
              }}>Continuar</button>
            </div>
          </Modal>
        )}
      </>
    );
  }

  if (legacy && state.legacyAccess) {
    return <PaymentsApp key="legacy" account={{ id: "legacy", legacy: true }} onLogout={() => setLegacy(false)} />;
  }

  return (
    <AuthScreen
      state={state}
      mode={mode}
      setMode={setMode}
      notice={notice}
      setNotice={setNotice}
      onLegacy={() => setLegacy(true)}
      onSuccess={(user, message) => {
        clearBrowserData();
        setNotice("");
        setState((s) => ({ ...s, user }));
        notifyTabs();
        if (message) setTimeout(() => window.dispatchEvent(new CustomEvent("al-dia-auth-warning", { detail: message })), 500);
      }}
    />
  );
}

function Brand() {
  return <div className="brand"><span className="brand-mark"><Check size={23} strokeWidth={2.6} /></span><span>al día<span className="brand-dot">.</span></span></div>;
}

function AuthScreen({ state, mode, setMode, notice, setNotice, onSuccess, onLegacy }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [consent, setConsent] = useState(false);
  const [linkLegacy, setLinkLegacy] = useState(true);
  const [challenge, setChallenge] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [privacy, setPrivacy] = useState(false);
  const [devEmails, setDevEmails] = useState(null);

  function go(next, message = "") {
    setMode(next);
    setError("");
    setNotice(message);
    setCode("");
    setDevEmails(null);
  }

  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      if ((mode === "register" || mode === "reset") && password !== confirm) {
        throw new Error("Las contraseñas no coinciden.");
      }
      if (mode === "login") {
        const result = await authRequest("login", { email, password });
        setPassword("");
        if (result.twoFactor) {
          setChallenge(result.challenge);
          go("two-factor");
        } else onSuccess(result.user);
      } else if (mode === "register") {
        const result = await authRequest("register", {
          name, email, password, consent,
          linkLegacy: state.legacyAvailable && linkLegacy,
        });
        setChallenge(result.challenge);
        setPassword("");
        setConfirm("");
        go("verify", result.message);
      } else if (mode === "verify") {
        const result = await authRequest("verify-register", { challenge, code });
        onSuccess(result.user, result.warning);
      } else if (mode === "two-factor") {
        const result = await authRequest("verify-login", { challenge, code });
        onSuccess(result.user);
      } else if (mode === "forgot") {
        const result = await authRequest("forgot", { email });
        setChallenge(result.challenge);
        go("reset", result.message);
      } else if (mode === "reset") {
        const result = await authRequest("reset", { challenge, code, password });
        setPassword("");
        setConfirm("");
        go("login", result.message);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function showDevEmails() {
    try {
      const response = await fetch("/api/auth?section=dev-email", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setDevEmails(body.emails.filter((m) => m.to === email.trim().toLowerCase()));
    } catch {
      setError("No pudimos cargar los correos de prueba.");
    }
  }

  const titles = {
    login: ["Inicia sesión", "Consulta y organiza tus pagos de forma segura."],
    register: ["Crea tu cuenta", "Tus pagos estarán disponibles solo en tu cuenta."],
    verify: ["Verifica tu correo", `Escribe el código de 8 dígitos que enviamos a ${email}.`],
    "two-factor": ["Verificación en dos pasos", "Escribe el código de tu aplicación de autenticación o uno de tus códigos de recuperación."],
    forgot: ["Recupera tu contraseña", "Te enviaremos un código a tu correo electrónico."],
    reset: ["Crea una nueva contraseña", "Escribe el código que recibiste por correo."],
  };

  return (
    <main className="auth-screen">
      <section className="auth-intro">
        <Brand />
        <h1>Tus pagos, organizados y protegidos.</h1>
        <p>Registra tus cuentas, controla tus créditos y recibe recordatorios de cada vencimiento.</p>
        <div className="auth-intro-note"><ShieldCheck size={22} /><span>Cada persona tiene su propia cuenta y solo puede ver sus propios pagos.</span></div>
      </section>

      <section className="card auth-card">
        <div className="auth-mobile-brand"><Brand /></div>
        <h2>{titles[mode][0]}</h2>
        <p className="auth-subtitle">{titles[mode][1]}</p>

        {notice && <p className="info-box" role="status">{notice}</p>}
        {!state.emailAvailable && (mode === "register" || mode === "forgot") && (
          <p className="info-box">El envío de correos aún no está configurado, por lo que esta opción no está disponible por ahora.</p>
        )}

        <form onSubmit={submit} className="auth-form">
          <fieldset disabled={busy}>
            {mode === "register" && (
              <label className="field"><span>Nombre</span>
                <input name="name" autoComplete="name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
              </label>
            )}
            {["login", "register", "forgot"].includes(mode) && (
              <label className="field"><span>Correo electrónico</span>
                <input name="email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
            )}
            {["verify", "reset", "two-factor"].includes(mode) && (
              <label className="field"><span>{mode === "two-factor" ? "Código de verificación" : "Código recibido por correo"}</span>
                <input
                  name="code" required autoComplete="one-time-code"
                  inputMode={mode === "two-factor" ? "text" : "numeric"}
                  maxLength={mode === "two-factor" ? 20 : 8}
                  value={code} onChange={(e) => setCode(e.target.value)}
                />
              </label>
            )}
            {mode === "login" && <PasswordInput name="password" label="Contraseña" value={password} onChange={setPassword} />}
            {(mode === "register" || mode === "reset") && (
              <>
                <PasswordInput name="password" label={mode === "reset" ? "Nueva contraseña" : "Contraseña"} value={password} onChange={setPassword} autoComplete="new-password" hint="Usa al menos 12 caracteres. Puede ser una frase fácil de recordar." />
                <PasswordInput name="confirm" label="Confirmar contraseña" value={confirm} onChange={setConfirm} autoComplete="new-password" />
              </>
            )}
            {mode === "register" && state.legacyAvailable && (
              <label className="checkbox-line auth-check">
                <input type="checkbox" checked={linkLegacy} onChange={(e) => setLinkLegacy(e.target.checked)} />
                <span>Conservar en esta cuenta los pagos que ya guardé en Al día</span>
              </label>
            )}
            {mode === "register" && (
              <div className="checkbox-line auth-check">
                <input id="consent" type="checkbox" required checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                <label htmlFor="consent">Acepto el tratamiento de mis datos según el <button type="button" className="link-button" onClick={() => setPrivacy(true)}>aviso de privacidad</button>.</label>
              </div>
            )}
            {mode === "login" && <button type="button" className="link-button auth-forgot" onClick={() => go("forgot")}>¿Olvidaste tu contraseña?</button>}
            {error && <p className="error-box" role="alert">{error}</p>}
            <button className="button primary full-width" type="submit" disabled={busy || (!state.emailAvailable && (mode === "register" || mode === "forgot"))}>
              {busy ? "Un momento…" : {
                login: "Iniciar sesión",
                register: "Crear cuenta",
                verify: "Verificar y continuar",
                "two-factor": "Verificar",
                forgot: "Enviar código",
                reset: "Guardar nueva contraseña",
              }[mode]}
            </button>
          </fieldset>
        </form>

        {state.localEmail && ["verify", "reset"].includes(mode) && (
          <div className="dev-mail">
            <button type="button" className="link-button" onClick={showDevEmails}><Mail size={15} /> Ver correo de prueba local</button>
            {devEmails && (devEmails.length ? devEmails.map((m) => (
              <div key={m.id}><strong>{m.subject}</strong><p>{m.text}</p></div>
            )) : <p>No hay correos de prueba para esta dirección.</p>)}
          </div>
        )}

        <div className="auth-switch">
          {mode === "login" ? (
            <p>¿Aún no tienes cuenta? <button className="link-button" onClick={() => go("register")}>Crear cuenta</button></p>
          ) : (
            <button className="link-button" onClick={() => { setPassword(""); setConfirm(""); go("login"); }}>Volver a iniciar sesión</button>
          )}
        </div>

        {state.legacyAccess && mode === "login" && (
          <div className="auth-legacy">
            <p>Mientras se configura el envío de correos, puedes seguir usando tus pagos anteriores.</p>
            <button className="button secondary full-width" onClick={onLegacy}>Continuar con mis pagos anteriores</button>
          </div>
        )}
      </section>
      {privacy && <PrivacyNotice onClose={() => setPrivacy(false)} />}
    </main>
  );
}
