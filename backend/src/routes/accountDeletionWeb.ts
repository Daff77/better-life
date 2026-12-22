import { Router } from "express";
import helmet from "helmet";
import { env } from "../config/env.js";
import { ACCOUNT_DELETION_POLICY } from "./auth.js";

const KNOWN_ANDROID_GOOGLE_CLIENT_ID =
  "340702974194-jq0tckl1mqlea45rul20694h4r9mg61a.apps.googleusercontent.com";

function getWebGoogleClientId(): string {
  const candidates = (env.GOOGLE_CLIENT_IDS || "")
    .split(",")
    .map((id) => id.trim())
    .filter(
      (id) =>
        Boolean(id) &&
        id !== KNOWN_ANDROID_GOOGLE_CLIENT_ID &&
        /^[a-zA-Z0-9-]+\.apps\.googleusercontent\.com$/.test(id)
    );
  return candidates[0] || "";
}

const DELETION_PAGE_CSS = `
:root {
  color-scheme: light;
  --bg: #f6f8f7;
  --surface: #ffffff;
  --border: #dfe6e2;
  --text: #16221c;
  --muted: #52635a;
  --brand: #1f8e57;
  --brand-soft: #e9f5ee;
  --danger: #b42318;
  --danger-bg: #fef3f2;
  --danger-border: #fecdca;
  --warn-bg: #fff9eb;
  --warn-border: #fde68a;
  --warn-text: #78350f;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  background: var(--bg);
  color: var(--text);
  line-height: 1.55;
}
.wrap {
  max-width: 700px;
  margin: 0 auto;
  padding: 28px 16px 56px;
}
.card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 18px;
  padding: 20px;
  margin-bottom: 16px;
}
.badge {
  display: inline-block;
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--brand-soft);
  color: var(--brand);
  font-size: 12px;
  font-weight: 700;
  margin-bottom: 10px;
}
h1 {
  margin: 0 0 8px;
  font-size: 24px;
  line-height: 1.25;
}
h2 {
  margin: 0 0 10px;
  font-size: 16px;
}
p {
  margin: 0 0 10px;
  color: var(--muted);
  font-size: 14px;
}
ul {
  margin: 0;
  padding-left: 18px;
  color: var(--muted);
  font-size: 14px;
}
li { margin-bottom: 6px; }
.warn {
  background: var(--warn-bg);
  border: 1px solid var(--warn-border);
  color: var(--warn-text);
  border-radius: 12px;
  padding: 12px 14px;
  font-size: 13px;
  margin-top: 12px;
}
.danger-box {
  background: var(--danger-bg);
  border: 1px solid var(--danger-border);
  color: var(--danger);
  border-radius: 12px;
  padding: 12px 14px;
  font-size: 13px;
  margin-bottom: 12px;
}
label {
  display: block;
  font-size: 13px;
  font-weight: 600;
  margin: 12px 0 6px;
}
input[type="email"], input[type="password"], input[type="text"] {
  width: 100%;
  min-height: 44px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--border);
  font-size: 15px;
  background: #fff;
  color: var(--text);
}
.check-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-top: 14px;
  font-size: 13px;
  color: var(--text);
}
.check-row input {
  width: 18px;
  height: 18px;
  margin-top: 2px;
  flex-shrink: 0;
}
.btn {
  margin-top: 16px;
  min-height: 46px;
  width: 100%;
  border: 0;
  border-radius: 999px;
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
}
.btn-primary {
  background: var(--brand);
  color: #fff;
}
.btn-danger {
  background: var(--danger);
  color: #fff;
}
.btn-ghost {
  background: #edf2ef;
  color: var(--text);
}
.btn-google {
  background: #ffffff;
  color: var(--text);
  border: 1px solid var(--border);
}
.divider {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 14px 0 4px;
  color: var(--muted);
  font-size: 12px;
}
.divider::before,
.divider::after {
  content: "";
  flex: 1;
  height: 1px;
  background: var(--border);
}
.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.status {
  margin-top: 12px;
  padding: 12px 14px;
  border-radius: 12px;
  font-size: 13px;
  display: none;
}
.status.error {
  display: block;
  background: var(--danger-bg);
  border: 1px solid var(--danger-border);
  color: var(--danger);
}
.status.ok {
  display: block;
  background: var(--brand-soft);
  border: 1px solid #a7f3d0;
  color: #065f46;
}
.mt-12 { margin-top: 12px; }
.hidden { display: none; }
`.trim();

const DELETION_PAGE_JS = `
(function () {
  let sessionToken = null;
  let currentUser = null;
  let sessionGoogleIdToken = null;

  const loginSection = document.getElementById("login-section");
  const deleteSection = document.getElementById("delete-section");
  const doneSection = document.getElementById("done-section");
  const userSummary = document.getElementById("user-summary");
  const loginForm = document.getElementById("login-form");
  const deleteForm = document.getElementById("delete-form");
  const passwordGroup = document.getElementById("confirm-password-group");
  const emailConfirmGroup = document.getElementById("confirm-email-group");
  const statusEl = document.getElementById("status-msg");
  const logoutBtn = document.getElementById("switch-account-btn");
  const googleLoginBtn = document.getElementById("google-login-btn");
  const googleReauthBtn = document.getElementById("google-reauth-btn");
  const googleReauthNote = document.getElementById("google-reauth-note");
  const confirmEmailInput = document.getElementById("confirm-email");

  const GOOGLE_STATE_KEY = "bl_del_google_state";
  const GOOGLE_NONCE_KEY = "bl_del_google_nonce";

  function randomHex(bytesLen) {
    const arr = new Uint8Array(bytesLen);
    window.crypto.getRandomValues(arr);
    return Array.from(arr, function (b) { return b.toString(16).padStart(2, "0"); }).join("");
  }

  function decodeJwtPayload(token) {
    try {
      const parts = String(token || "").split(".");
      if (parts.length !== 3) return null;
      const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      const pad = b64 + "===".slice((b64.length + 3) % 4);
      const bin = window.atob(pad);
      const bytes = Uint8Array.from(bin, function (c) { return c.charCodeAt(0); });
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return null;
    }
  }

  function startGoogleAuth() {
    clearStatus();
    const clientId = googleLoginBtn ? googleLoginBtn.getAttribute("data-google-client-id") : "";
    if (!clientId) {
      setStatus("error", "Masuk dengan Google sedang tidak tersedia.");
      return;
    }
    const state = randomHex(16);
    const nonce = randomHex(16);
    try {
      window.sessionStorage.setItem(GOOGLE_STATE_KEY, state);
      window.sessionStorage.setItem(GOOGLE_NONCE_KEY, nonce);
    } catch {}
    const redirectUri = window.location.origin + window.location.pathname;
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "id_token",
      scope: "openid email profile",
      nonce: nonce,
      state: state,
      prompt: "select_account",
    });
    window.location.assign("https://accounts.google.com/o/oauth2/v2/auth?" + params.toString());
  }

  function setStatus(type, text) {
    statusEl.className = "status " + type;
    statusEl.textContent = text;
  }

  function clearStatus() {
    statusEl.className = "status";
    statusEl.textContent = "";
  }

  function renderAuthenticated(user) {
    currentUser = user;
    userSummary.textContent = "Masuk sebagai " + user.name + " (" + user.email + ").";
    const hasPassword = user.hasPassword !== false;
    passwordGroup.classList.toggle("hidden", !hasPassword);
    emailConfirmGroup.classList.toggle("hidden", hasPassword);
    document.getElementById("confirm-password").required = hasPassword;
    confirmEmailInput.required = !hasPassword && !sessionGoogleIdToken;
    if (!hasPassword && sessionGoogleIdToken && user.email) {
      confirmEmailInput.value = user.email;
    }
    if (googleReauthNote) {
      googleReauthNote.classList.toggle("hidden", !sessionGoogleIdToken);
    }
    loginSection.classList.add("hidden");
    deleteSection.classList.remove("hidden");
    doneSection.classList.add("hidden");
  }

  async function handleGoogleHashCallback() {
    const hash = window.location.hash || "";
    if (!hash || hash.indexOf("id_token=") === -1 && hash.indexOf("error=") === -1) {
      return false;
    }
    const params = new URLSearchParams(hash.slice(1));
    try {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    } catch {}
    const authError = params.get("error");
    if (authError) {
      setStatus("error", "Verifikasi Google dibatalkan atau gagal.");
      return true;
    }
    const idToken = params.get("id_token");
    const returnedState = params.get("state");
    let expectedState = null;
    let expectedNonce = null;
    try {
      expectedState = window.sessionStorage.getItem(GOOGLE_STATE_KEY);
      expectedNonce = window.sessionStorage.getItem(GOOGLE_NONCE_KEY);
      window.sessionStorage.removeItem(GOOGLE_STATE_KEY);
      window.sessionStorage.removeItem(GOOGLE_NONCE_KEY);
    } catch {}
    const claims = decodeJwtPayload(idToken);
    if (!idToken || !expectedState || returnedState !== expectedState || !claims || claims.nonce !== expectedNonce) {
      setStatus("error", "Sesi verifikasi Google tidak valid. Silakan coba lagi.");
      return true;
    }
    try {
      const res = await fetch("/api/auth/google", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-Better-Life-Session": "cookie",
        },
        body: JSON.stringify({ idToken: idToken, existingOnly: true }),
      });
      const data = await res.json().catch(function () { return {}; });
      if (!res.ok || !data.user) {
        setStatus("error", data.message || "Gagal memverifikasi akun Google Anda.");
        return true;
      }
      sessionToken = data.token || null;
      sessionGoogleIdToken = idToken;
      renderAuthenticated(data.user);
      return true;
    } catch {
      setStatus("error", "Tidak dapat terhubung ke server Better Life. Coba lagi.");
      return true;
    }
  }

  async function checkExistingSession() {
    try {
      const res = await fetch("/api/auth/me", {
        credentials: "include",
        headers: { "X-Better-Life-Session": "cookie" },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.user) {
        renderAuthenticated(data.user);
      }
    } catch {}
  }

  if (googleLoginBtn) {
    googleLoginBtn.addEventListener("click", startGoogleAuth);
  }
  if (googleReauthBtn) {
    googleReauthBtn.addEventListener("click", startGoogleAuth);
  }

  loginForm.addEventListener("submit", async function (e) {
    e.preventDefault();
    clearStatus();
    const email = document.getElementById("login-email").value.trim();
    const password = document.getElementById("login-password").value;
    const submitBtn = document.getElementById("login-submit");
    submitBtn.disabled = true;
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-Better-Life-Session": "cookie",
        },
        body: JSON.stringify({ email: email, password: password }),
      });
      const data = await res.json().catch(function () { return {}; });
      if (!res.ok || !data.user) {
        setStatus("error", data.message || "Email atau kata sandi tidak valid.");
        return;
      }
      sessionToken = data.token || null;
      sessionGoogleIdToken = null;
      document.getElementById("confirm-password").value = password;
      renderAuthenticated(data.user);
    } catch {
      setStatus("error", "Tidak dapat terhubung ke server Better Life. Coba lagi.");
    } finally {
      submitBtn.disabled = false;
    }
  });

  logoutBtn.addEventListener("click", async function () {
    clearStatus();
    try {
      const headers = sessionToken
        ? { Authorization: "Bearer " + sessionToken }
        : { "X-Better-Life-Session": "cookie" };
      await fetch("/api/auth/logout", { method: "POST", credentials: "include", headers: headers });
    } catch {}
    sessionToken = null;
    sessionGoogleIdToken = null;
    currentUser = null;
    document.getElementById("confirm-password").value = "";
    confirmEmailInput.value = "";
    deleteSection.classList.add("hidden");
    loginSection.classList.remove("hidden");
  });

  deleteForm.addEventListener("submit", async function (e) {
    e.preventDefault();
    clearStatus();
    const phrase = document.getElementById("confirm-phrase").value.trim();
    const ack = document.getElementById("confirm-ack").checked;
    const password = document.getElementById("confirm-password").value;
    const confirmEmail = document.getElementById("confirm-email").value.trim();

    if (!ack) {
      setStatus("error", "Centang pernyataan persetujuan sebelum menghapus akun.");
      return;
    }
    if (phrase.toUpperCase() !== "HAPUS AKUN") {
      setStatus("error", "Ketik persis HAPUS AKUN untuk melanjutkan.");
      return;
    }

    const submitBtn = document.getElementById("delete-submit");
    submitBtn.disabled = true;
    try {
      const headers = { "Content-Type": "application/json" };
      if (sessionToken) {
        headers["Authorization"] = "Bearer " + sessionToken;
      } else {
        headers["X-Better-Life-Session"] = "cookie";
      }
      const body = { confirmation: phrase };
      if (currentUser && currentUser.hasPassword === false) {
        if (sessionGoogleIdToken) body.googleIdToken = sessionGoogleIdToken;
        if (confirmEmail) body.confirmEmail = confirmEmail;
      } else {
        body.password = password;
      }
      const res = await fetch("/api/auth/account", {
        method: "DELETE",
        credentials: "include",
        headers: headers,
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(function () { return {}; });
      if (!res.ok || !data.deleted) {
        setStatus("error", data.message || "Gagal menghapus akun. Periksa kembali kredensial Anda.");
        return;
      }
      sessionToken = null;
      sessionGoogleIdToken = null;
      currentUser = null;
      deleteSection.classList.add("hidden");
      doneSection.classList.remove("hidden");
      document.getElementById("done-message").textContent = data.message;
    } catch {
      setStatus("error", "Koneksi terputus saat menghapus akun. Coba lagi.");
    } finally {
      submitBtn.disabled = false;
    }
  });

  handleGoogleHashCallback().then(function (handled) {
    if (!handled) checkExistingSession();
  });
})();
`.trim();

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderDeletionPageHtml(): string {
  const googleClientId = getWebGoogleClientId();
  const deletedItems = ACCOUNT_DELETION_POLICY.deletedData
    .map((item) => `<li>${escapeHtml(item)}</li>`)
    .join("");
  const retainedItems = ACCOUNT_DELETION_POLICY.retainedData
    .map((item) => `<li>${escapeHtml(item)}</li>`)
    .join("");

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Penghapusan Akun Better Life</title>
  <link rel="stylesheet" href="/hapus-akun-web.css" />
</head>
<body>
  <main class="wrap">
    <section class="card">
      <span class="badge">Better Life</span>
      <h1>Permintaan Penghapusan Akun</h1>
      <p>Halaman web resmi ini tersedia bagi pengguna Better Life untuk menghapus akun dan data pribadi secara permanen, termasuk setelah aplikasi dihapus dari perangkat.</p>
      <p><strong>Waktu penyelesaian:</strong> ${escapeHtml(ACCOUNT_DELETION_POLICY.timeframe)}</p>
      <div class="warn">
        <strong>Catatan langganan:</strong> ${escapeHtml(ACCOUNT_DELETION_POLICY.subscriptionNotice)}
      </div>
    </section>

    <section class="card">
      <h2>Data yang dihapus segera</h2>
      <ul>${deletedItems}</ul>
    </section>

    <section class="card">
      <h2>Data yang tetap disimpan dan alasannya</h2>
      <ul>${retainedItems}</ul>
      <p class="mt-12">Bantuan dan pertanyaan privasi: <strong>support@betterlife.id</strong></p>
    </section>

    <section class="card" id="login-section">
      <h2>1. Masuk untuk memverifikasi kepemilikan akun</h2>
      <p>Masukkan email dan kata sandi akun Better Life Anda untuk melanjutkan penghapusan permanen.</p>
      <form id="login-form">
        <label for="login-email">Email akun</label>
        <input id="login-email" type="email" autocomplete="email" required placeholder="nama@email.com" />
        <label for="login-password">Kata sandi</label>
        <input id="login-password" type="password" autocomplete="current-password" required minlength="6" />
        <button id="login-submit" class="btn btn-primary" type="submit">Verifikasi dan lanjutkan</button>
      </form>
      <div class="divider${googleClientId ? "" : " hidden"}">atau untuk akun Google</div>
      <button id="google-login-btn" class="btn btn-google${googleClientId ? "" : " hidden"}" type="button" data-google-client-id="${escapeHtml(googleClientId)}">Masuk dengan Google</button>
      <p class="mt-12">Akun yang mendaftar lewat Google tanpa kata sandi dapat langsung menggunakan tombol Masuk dengan Google di atas, atau hubungi <strong>support@betterlife.id</strong> bila membutuhkan bantuan.</p>
    </section>

    <section class="card hidden" id="delete-section">
      <h2>2. Konfirmasi penghapusan permanen</h2>
      <p id="user-summary"></p>
      <div class="danger-box">
        Tindakan ini tidak dapat dibatalkan. Semua jurnal makan, profil kesehatan, target, rencana makan, pengingat, obrolan asisten, dan postingan akan dihapus.
      </div>
      <form id="delete-form">
        <div id="confirm-password-group">
          <label for="confirm-password">Kata sandi akun</label>
          <input id="confirm-password" type="password" autocomplete="current-password" />
        </div>
        <div id="confirm-email-group" class="hidden">
          <div id="google-reauth-note" class="status ok hidden">Identitas Google telah terverifikasi untuk penghapusan akun.</div>
          <label for="confirm-email">Ketik ulang email akun untuk konfirmasi</label>
          <input id="confirm-email" type="email" autocomplete="email" />
          <button id="google-reauth-btn" class="btn btn-ghost${googleClientId ? "" : " hidden"}" type="button">Verifikasi ulang lewat Google</button>
        </div>
        <label for="confirm-phrase">Ketik HAPUS AKUN untuk konfirmasi</label>
        <input id="confirm-phrase" type="text" autocomplete="off" required placeholder="HAPUS AKUN" />
        <label class="check-row" for="confirm-ack">
          <input id="confirm-ack" type="checkbox" required />
          <span>Saya memahami bahwa penghapusan bersifat permanen dan tidak membatalkan langganan Google Play atau Apple App Store secara otomatis.</span>
        </label>
        <button id="delete-submit" class="btn btn-danger" type="submit">Hapus akun secara permanen</button>
        <button id="switch-account-btn" class="btn btn-ghost" type="button">Ganti akun</button>
      </form>
    </section>

    <section class="card hidden" id="done-section">
      <h2>Akun telah dihapus</h2>
      <div class="status ok" id="done-message"></div>
    </section>

    <div id="status-msg" class="status" role="alert"></div>
  </main>
  <script src="/hapus-akun-web.js" defer></script>
</body>
</html>`;
}

export const webAccountDeletionRouter = Router();

const WEB_DELETION_PATHS = [
  "/hapus-akun",
  "/delete-account",
  "/hapus-akun-web.css",
  "/hapus-akun-web.js",
];

webAccountDeletionRouter.use(
  WEB_DELETION_PATHS,
  helmet.contentSecurityPolicy({
    directives: {
      defaultSrc: ["'none'"],
      styleSrc: ["'self'"],
      scriptSrc: ["'self'"],
      connectSrc: ["'self'"],
      imgSrc: ["'self'", "data:"],
      frameAncestors: ["'none'"],
      formAction: ["'self'"],
      baseUri: ["'none'"],
    },
  })
);

webAccountDeletionRouter.get("/hapus-akun-web.css", (_req, res) => {
  res.setHeader("Content-Type", "text/css; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.send(DELETION_PAGE_CSS);
});

webAccountDeletionRouter.get("/hapus-akun-web.js", (_req, res) => {
  res.setHeader("Content-Type", "application/javascript; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.send(DELETION_PAGE_JS);
});

webAccountDeletionRouter.get(["/hapus-akun", "/delete-account"], (_req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  res.send(renderDeletionPageHtml());
});
