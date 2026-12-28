"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, KeyRound, LogOut, Monitor, ShieldCheck, Trash2 } from "lucide-react";
import { authRequest, PasswordInput, PrivacyNotice } from "./AuthGate.jsx";
import { Modal, download } from "./ui.jsx";

const EVENTS = {
  register: "Cuenta creada",
  login: "Inicio de sesión",
  login_failed: "Intento de inicio de sesión fallido",
  logout: "Cierre de sesión",
  password_reset: "Contraseña recuperada",
  password_changed: "Contraseña cambiada",
  sessions_revoked: "Sesiones cerradas",
  "2fa_enabled": "Verificación en dos pasos activada",
  "2fa_disabled": "Verificación en dos pasos desactivada",
  legacy_linked: "Pagos anteriores vinculados",
};

function dateTime(value) {
  return new Intl.DateTimeFormat("es-CO", {
    dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota",
  }).format(new Date(value));
}

export default function AccountSecurity({ account, data, onLogout, onAccountChange }) {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState(null);
  const [privacy, setPrivacy] = useState(false);

  const load = useCallback(async () => {
    if (account.legacy) return;
    try {
      const response = await fetch("/api/auth?section=security", {
        cache: "no-store",
        headers: { "X-AlDia-Account": account.id },
      });
      const body = await response.json();
      if (response.status === 401) {
        window.dispatchEvent(new CustomEvent("al-dia-session-ended", { detail: body.error }));
        return;
      }
      if (!response.ok) throw new Error(body.error || "No pudimos cargar la seguridad de tu cuenta.");
      setInfo(body);
    } catch (e) {
      setError(e.message);
    }
  }, [account.id, account.legacy]);

  useEffect(() => { load(); }, [load]);

  async function revoke(sessionId) {
    setError("");
    try {
      await authRequest("revoke-sessions", { sessionId }, account.id);
      await load();
    } catch (e) { setError(e.message); }
  }

  if (account.legacy) {
    return (
      <section className="card settings-card account-card">
        <div className="settings-title">
          <span className="stat-icon green"><ShieldCheck size={20} /></span>
          <div><h2>Cuenta y seguridad</h2><p>Estás usando tus pagos anteriores. Cuando el envío de correos esté configurado, podrás crear una cuenta y conservar estos pagos.</p></div>
        </div>
        <button className="button secondary" onClick={onLogout}>Ir al inicio de sesión</button>
      </section>
    );
  }

  return (
    <section className="card settings-card account-card">
      <div className="account-heading">
        <div className="settings-title">
          <span className="stat-icon green"><ShieldCheck size={20} /></span>
          <div><h2>Cuenta y seguridad</h2><p>{account.name} · {account.email}</p></div>
        </div>
        <button className="button secondary" onClick={onLogout}><LogOut size={16} /> Cerrar sesión</button>
      </div>

      {error && <p className="error-box" role="alert">{error}</p>}

      {info?.legacyAvailable && (
        <div className="setting-row">
          <div><strong>Pagos anteriores</strong><p>Tienes pagos guardados antes de crear tu cuenta. Puedes vincularlos aquí para conservarlos.</p></div>
          <button className="button primary" onClick={async () => {
            setError("");
            try {
              await authRequest("link-legacy", {}, account.id);
              window.location.reload();
            } catch (e) { setError(e.message); }
          }}>Vincular pagos anteriores</button>
        </div>
      )}

      <div className="account-grid">
        <div>
          <div className="setting-row">
            <div><strong>Contraseña</strong><p>Al cambiarla se cerrarán tus otras sesiones.</p></div>
            <button className="button secondary" onClick={() => setDialog("password")}><KeyRound size={16} /> Cambiar</button>
          </div>
          <div className="setting-row">
            <div>
              <strong>Verificación en dos pasos</strong>
              <p>{account.twoFactor
                ? `Activada. Te quedan ${info?.recoveryRemaining ?? "…"} códigos de recuperación.`
                : "Agrega un código de una aplicación como Google Authenticator o Microsoft Authenticator al iniciar sesión."}</p>
            </div>
            <button className={`button ${account.twoFactor ? "secondary" : "primary"}`} onClick={() => setDialog(account.twoFactor ? "disable-2fa" : "enable-2fa")}>
              {account.twoFactor ? "Desactivar" : "Activar"}
            </button>
          </div>
          <div className="setting-row">
            <div><strong>Privacidad</strong><p>La sesión se cierra después de 30 minutos sin actividad.</p></div>
            <button className="button secondary" onClick={() => setPrivacy(true)}>Aviso de privacidad</button>
          </div>
          <div className="setting-row">
            <div><strong>Eliminar mi cuenta</strong><p>Elimina permanentemente tu cuenta, tus pagos y tu historial.</p></div>
            <button className="button secondary danger-text" onClick={() => setDialog("delete")}><Trash2 size={16} /> Eliminar cuenta</button>
          </div>
        </div>

        <div>
          <div className="account-subheading">
            <h3>Sesiones activas</h3>
            {info?.sessions.length > 1 && <button className="link-button" onClick={() => revoke("others")}>Cerrar las demás</button>}
          </div>
          {info ? info.sessions.map((s) => (
            <div className="security-item" key={s.id}>
              <Monitor size={17} />
              <div><strong>{s.device}</strong><span>{s.current ? "Esta sesión" : `Última actividad: ${dateTime(s.last_active_at)}`}</span></div>
              {!s.current && <button className="link-button" onClick={() => revoke(s.id)}>Cerrar</button>}
            </div>
          )) : <p className="muted small-text">Cargando sesiones…</p>}

          <div className="account-subheading"><h3>Actividad de seguridad</h3></div>
          <div className="security-events">
            {info?.events.map((e) => (
              <div className="security-item" key={e.id}>
                <div><strong>{EVENTS[e.event] || e.event}</strong><span>{dateTime(e.created_at)} · {e.device}</span></div>
              </div>
            ))}
          </div>
          <p className="credit-note">Horas de Colombia.</p>
        </div>
      </div>

      {dialog && (
        <SecurityDialog
          type={dialog}
          account={account}
          data={data}
          onClose={() => { setDialog(null); load(); }}
          onAccountChange={onAccountChange}
        />
      )}
      {privacy && <PrivacyNotice onClose={() => setPrivacy(false)} />}
    </section>
  );
}

function SecurityDialog({ type, account, data, onClose, onAccountChange }) {
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [code, setCode] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [setup, setSetup] = useState(null);
  const [recovery, setRecovery] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const titles = {
    password: "Cambiar contraseña",
    "enable-2fa": "Activar verificación en dos pasos",
    "disable-2fa": "Desactivar verificación en dos pasos",
    delete: "Eliminar mi cuenta",
  };

  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (type === "password") {
        if (newPassword !== confirm) throw new Error("Las contraseñas nuevas no coinciden.");
        await authRequest("change-password", { password, newPassword, code }, account.id);
        onClose();
      } else if (type === "enable-2fa" && !setup) {
        const result = await authRequest("2fa-setup", { password }, account.id);
        setSetup(result);
        setPassword("");
        setCode("");
      } else if (type === "enable-2fa") {
        const result = await authRequest("2fa-enable", { code }, account.id);
        setRecovery(result.recoveryCodes);
        onAccountChange(result.user);
      } else if (type === "disable-2fa") {
        await authRequest("2fa-disable", { password, code }, account.id);
        onAccountChange({ ...account, twoFactor: false });
        onClose();
      } else if (type === "delete") {
        await authRequest("delete-account", { password, code, confirmation }, account.id);
        try { localStorage.setItem("al-dia-auth-change", String(Date.now())); } catch {}
        window.dispatchEvent(new CustomEvent("al-dia-session-ended", { detail: "Tu cuenta y tus datos fueron eliminados." }));
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (recovery) {
    return (
      <Modal title="Guarda tus códigos de recuperación" onClose={onClose}>
        <p className="confirm-text">La verificación en dos pasos está activada. Si pierdes acceso a tu aplicación de autenticación, podrás usar cada uno de estos códigos una sola vez. Guárdalos en un lugar seguro; no volveremos a mostrarlos.</p>
        <div className="recovery-codes">{recovery.map((c) => <code key={c}>{c}</code>)}</div>
        <div className="modal-footer">
          <button className="button secondary" onClick={() => download("al-dia-codigos-recuperacion.txt", `Al día — códigos de recuperación\n\n${recovery.join("\n")}\n`, "text/plain")}><Download size={16} /> Descargar códigos</button>
          <button className="button primary" onClick={onClose}>Ya los guardé</button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={titles[type]} onClose={onClose} busy={busy}>
      <form onSubmit={submit} className="auth-form">
        <fieldset disabled={busy}>
          {type === "delete" && (
            <>
              <p className="confirm-text">Se eliminarán permanentemente tu cuenta y todos tus pagos e historial. Descarga una copia de seguridad si quieres conservarlos.</p>
              <button type="button" className="button secondary" onClick={() => download("al-dia-copia.json", JSON.stringify(data, null, 2), "application/json")}><Download size={16} /> Descargar copia de seguridad</button>
            </>
          )}
          {!setup && (
            <>
              <PasswordInput name="password" label="Contraseña actual" value={password} onChange={setPassword} />
              {account.twoFactor && (
                <label className="field"><span>Código de verificación o recuperación</span>
                  <input name="code" required autoComplete="one-time-code" maxLength={20} value={code} onChange={(e) => setCode(e.target.value)} />
                </label>
              )}
            </>
          )}
          {type === "password" && (
            <>
              <PasswordInput name="newPassword" label="Nueva contraseña" value={newPassword} onChange={setNewPassword} autoComplete="new-password" hint="Usa al menos 12 caracteres." />
              <PasswordInput name="confirmPassword" label="Confirmar nueva contraseña" value={confirm} onChange={setConfirm} autoComplete="new-password" />
            </>
          )}
          {type === "delete" && (
            <label className="field"><span>Escribe ELIMINAR para confirmar</span>
              <input name="confirmation" required autoComplete="off" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} />
            </label>
          )}
          {setup && (
            <>
              <p className="confirm-text">Escanea este código con tu aplicación de autenticación y escribe el código de 6 dígitos.</p>
              <img className="totp-qr" src={setup.qr} alt="Código QR para configurar la verificación en dos pasos" width={220} height={220} />
              <div className="field"><span>Clave para ingresar manualmente</span><code className="totp-secret">{setup.secret}</code></div>
              <label className="field"><span>Código de 6 dígitos</span>
                <input name="totp" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} />
              </label>
            </>
          )}
          {error && <p className="error-box" role="alert">{error}</p>}
          <div className="modal-footer">
            <button type="button" className="button secondary" onClick={onClose}>Cancelar</button>
            <button type="submit" className={`button ${type === "delete" || type === "disable-2fa" ? "danger" : "primary"}`}>
              {busy ? "Un momento…" : type === "delete" ? "Eliminar cuenta" : type === "disable-2fa" ? "Desactivar" : type === "enable-2fa" ? (setup ? "Activar" : "Continuar") : "Guardar contraseña"}
            </button>
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}
