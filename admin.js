/* ==========================================================================
   Blog Admin — Email & Password login (AES-256-GCM + PBKDF2-SHA256) with
   automatic cloud publishing straight to GitHub. Zero external servers,
   zero plain-text secrets in code, and zero local-PC save dialogs.
   ========================================================================== */

const SITE_REPO = {
  owner: "asheekujjaman",
  repo: "asheekujjaman",
  branch: "main",
  postsFile: "posts.js",
  vaultFile: "admin-vault.js",
};

const GITHUB_API = "https://api.github.com";
const VAULT_CACHE_KEY = "asheekujjaman-admin-vault-v2";
const SESSION_KEY = "asheekujjaman-admin-session-v2";
const SESSION_WRAP_KEY = "asheekujjaman-admin-wrap-v2";
const VAULT_VERIFIER = "asheekujjaman-blog-admin-v2";
const PBKDF2_ITERATIONS = 600000;

// Clean up legacy local-only v1 keys so the browser uses the cloud vault.
try {
  localStorage.removeItem("asheekujjaman-admin-vault-v1");
  localStorage.removeItem("asheekujjaman-admin-session-v1");
  sessionStorage.removeItem("asheekujjaman-admin-session-v1");
} catch (error) {
  // Storage restricted.
}

const $ = (selector) => document.querySelector(selector);

const els = {
  setupView: $("#setup-view"),
  setupForm: $("#setup-form"),
  setupEmail: $("#setup-email"),
  setupPassword: $("#setup-password"),
  setupConfirm: $("#setup-confirm"),
  setupGhKey: $("#setup-gh-key"),
  setupButton: $("#setup-button"),
  setupMessage: $("#setup-message"),

  loginView: $("#login-view"),
  loginForm: $("#login-form"),
  loginEmail: $("#login-email"),
  loginPassword: $("#login-password"),
  rememberInput: $("#remember-input"),
  loginButton: $("#login-button"),
  loginMessage: $("#login-message"),

  dashboardView: $("#dashboard-view"),
  dashboardMessage: $("#dashboard-message"),
  userInitial: $("#user-initial"),
  userName: $("#user-name"),
  storageStatus: $("#storage-status"),
  credentialsButton: $("#credentials-button"),
  credentialsPanel: $("#credentials-panel"),
  closeCredentials: $("#close-credentials"),
  credentialsForm: $("#credentials-form"),
  credEmail: $("#cred-email"),
  credCurrent: $("#cred-current"),
  credNew: $("#cred-new"),
  credConfirm: $("#cred-confirm"),
  credGhKey: $("#cred-gh-key"),
  credSaveButton: $("#cred-save-button"),
  credentialsMessage: $("#credentials-message"),
  signoutButton: $("#signout-button"),

  refreshButton: $("#refresh-button"),
  newPostButton: $("#new-post-button"),
  postSearch: $("#post-search"),
  postList: $("#post-list"),
  postCount: $("#post-count"),
  categoryList: $("#category-list"),

  editorEyebrow: $("#editor-eyebrow"),
  editorHeading: $("#editor-heading"),
  unsavedBadge: $("#unsaved-badge"),
  form: $("#post-form"),
  titleInput: $("#title-input"),
  categoryInput: $("#category-input"),
  dateInput: $("#date-input"),
  statusInput: $("#status-input"),
  excerptInput: $("#excerpt-input"),
  excerptCount: $("#excerpt-count"),
  coverInput: $("#cover-input"),
  slugInput: $("#slug-input"),
  slugHint: $("#slug-hint"),
  contentInput: $("#content-input"),
  contentPreview: $("#content-preview"),
  contentStats: $("#content-stats"),
  toolbar: $("#md-toolbar"),
  tabWrite: $("#tab-write"),
  tabPreview: $("#tab-preview"),
  urlInput: $("#url-input"),
  importMdWrap: $("#import-md-wrap"),
  importMdButton: $("#import-md-button"),
  formMessage: $("#form-message"),
  deleteButton: $("#delete-button"),
  resetButton: $("#reset-button"),
  saveButton: $("#save-button"),
  saveLabel: $("#save-label"),
};

const state = {
  authenticated: false,
  email: "",
  githubToken: "",
  posts: Array.isArray(window.PORTFOLIO_POSTS) ? structuredClone(window.PORTFOLIO_POSTS) : [],
  editingIndex: null,
  slugTouched: false,
  dirty: false,
  saving: false,
};

/* ==========================================================================
   Cryptography (Web Crypto API: PBKDF2-SHA256 + AES-256-GCM)
   ========================================================================== */

function toBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function fromBase64(value) {
  const binary = atob(value.replace(/\s/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function encodeUtf8Base64(text) {
  return toBase64(new TextEncoder().encode(text));
}

function decodeUtf8Base64(value) {
  return new TextDecoder().decode(fromBase64(value));
}

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

async function deriveVaultKey(email, password, saltBytes, iterations) {
  if (!window.crypto || !window.crypto.subtle) {
    throw new Error("Web Crypto is unavailable in this browser. Use HTTPS or localhost.");
  }
  const secretBytes = new TextEncoder().encode(`${normalizeEmail(email)}\0${password}`);
  const keyMaterial = await window.crypto.subtle.importKey(
    "raw",
    secretBytes,
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return window.crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: saltBytes,
      iterations,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

async function createEncryptedVault(email, password, githubToken) {
  const normalized = normalizeEmail(email);
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveVaultKey(normalized, password, salt, PBKDF2_ITERATIONS);
  const payload = JSON.stringify({
    verifier: VAULT_VERIFIER,
    email: normalized,
    githubToken: githubToken.trim(),
    updatedAt: new Date().toISOString(),
  });
  const encrypted = await window.crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(payload)
  );
  return {
    version: 2,
    cloud: true,
    iterations: PBKDF2_ITERATIONS,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(encrypted)),
  };
}

async function unlockEncryptedVault(vault, email, password) {
  const normalized = normalizeEmail(email);
  try {
    const salt = fromBase64(vault.salt);
    const iv = fromBase64(vault.iv);
    const ciphertext = fromBase64(vault.ciphertext);
    const iterations = Number(vault.iterations) || PBKDF2_ITERATIONS;
    const key = await deriveVaultKey(normalized, password, salt, iterations);
    const decrypted = await window.crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
    const payload = JSON.parse(new TextDecoder().decode(decrypted));
    if (
      !payload ||
      payload.verifier !== VAULT_VERIFIER ||
      payload.email !== normalized ||
      !payload.githubToken
    ) {
      throw new Error("Invalid credentials");
    }
    return payload;
  } catch (error) {
    throw new Error("Incorrect email or password.");
  }
}

async function vaultTag(vault) {
  const data = new TextEncoder().encode(`${vault.salt}:${vault.iv}:${vault.ciphertext}`);
  const digest = await window.crypto.subtle.digest("SHA-256", data);
  return toBase64(new Uint8Array(digest));
}

function isValidCloudVault(vault) {
  return Boolean(
    vault &&
      typeof vault === "object" &&
      vault.cloud === true &&
      typeof vault.salt === "string" &&
      typeof vault.iv === "string" &&
      typeof vault.ciphertext === "string" &&
      vault.ciphertext.length > 24
  );
}

function getActiveVault() {
  if (isValidCloudVault(window.ADMIN_VAULT)) {
    return window.ADMIN_VAULT;
  }
  try {
    const cached = JSON.parse(localStorage.getItem(VAULT_CACHE_KEY) || "null");
    if (isValidCloudVault(cached)) {
      return cached;
    }
  } catch (error) {
    // Ignore invalid cache.
  }
  return null;
}

function serializeVaultFile(vault) {
  return [
    "// ============================================================================",
    "// Encrypted Admin Login Vault (PBKDF2-SHA256 + AES-256-GCM)",
    "// Generated by admin.html — contains NO plain-text email, password, or key.",
    "// ============================================================================",
    "",
    `window.ADMIN_VAULT = ${JSON.stringify(vault, null, 2)};`,
    "",
  ].join("\n");
}

/* ==========================================================================
   Encrypted Browser Session (never stores password)
   ========================================================================== */

async function saveSession(payload, vault, remember) {
  try {
    clearSession();
    const store = remember ? localStorage : sessionStorage;
    const rawKey = window.crypto.getRandomValues(new Uint8Array(32));
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const aesKey = await window.crypto.subtle.importKey(
      "raw",
      rawKey,
      { name: "AES-GCM" },
      false,
      ["encrypt"]
    );
    const body = JSON.stringify({
      email: payload.email,
      githubToken: payload.githubToken,
      tag: await vaultTag(vault),
    });
    const encrypted = await window.crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      aesKey,
      new TextEncoder().encode(body)
    );
    store.setItem(SESSION_WRAP_KEY, toBase64(rawKey));
    store.setItem(
      SESSION_KEY,
      JSON.stringify({ iv: toBase64(iv), data: toBase64(new Uint8Array(encrypted)) })
    );
  } catch (error) {
    console.warn("Could not store session.", error);
  }
}

async function restoreSession(vault) {
  for (const store of [sessionStorage, localStorage]) {
    try {
      const wrap = store.getItem(SESSION_WRAP_KEY);
      const raw = store.getItem(SESSION_KEY);
      if (!wrap || !raw) {
        continue;
      }
      const parsed = JSON.parse(raw);
      const aesKey = await window.crypto.subtle.importKey(
        "raw",
        fromBase64(wrap),
        { name: "AES-GCM" },
        false,
        ["decrypt"]
      );
      const decrypted = await window.crypto.subtle.decrypt(
        { name: "AES-GCM", iv: fromBase64(parsed.iv) },
        aesKey,
        fromBase64(parsed.data)
      );
      const session = JSON.parse(new TextDecoder().decode(decrypted));
      if (session && session.email && session.githubToken && session.tag === (await vaultTag(vault))) {
        return session;
      }
    } catch (error) {
      // Invalid or expired session.
    }
  }
  clearSession();
  return null;
}

function clearSession() {
  for (const store of [sessionStorage, localStorage]) {
    try {
      store.removeItem(SESSION_KEY);
      store.removeItem(SESSION_WRAP_KEY);
    } catch (error) {
      // Ignore storage error.
    }
  }
}

/* ==========================================================================
   GitHub Cloud API (Direct Commit — No Local Save Dialogs)
   ========================================================================== */

function describeGitHubError(status, data) {
  const detail = data && typeof data.message === "string" ? data.message : "";
  if (status === 401) {
    return "GitHub rejected the key (invalid or expired). Generate a fresh key in Login settings.";
  }
  if (status === 403) {
    return /rate limit/i.test(detail)
      ? "GitHub API rate limit reached. Wait a minute and try again."
      : "This GitHub key does not have write permission to asheekujjaman/asheekujjaman. Click 'Get key in 1 click' and make sure public_repo is checked.";
  }
  if (status === 404) {
    return `Repository ${SITE_REPO.owner}/${SITE_REPO.repo} was not found or key lacks access.`;
  }
  if (status === 409) {
    return "A newer change was just saved on GitHub. Click reload and save again.";
  }
  return `GitHub error (${status})${detail ? `: ${detail}` : "."}`;
}

async function githubRequest(path, { method = "GET", body, token = state.githubToken } = {}) {
  let response;
  try {
    response = await fetch(`${GITHUB_API}${path}`, {
      method,
      cache: "no-store",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    throw new Error("Could not connect to GitHub. Check your internet connection.");
  }

  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    const err = new Error(describeGitHubError(response.status, data));
    err.status = response.status;
    throw err;
  }
  return data;
}

const encodeRepoPath = (path) => path.split("/").map(encodeURIComponent).join("/");

async function getRepoFile(path, token = state.githubToken) {
  const endpoint = `/repos/${SITE_REPO.owner}/${SITE_REPO.repo}/contents/${encodeRepoPath(path)}?ref=${encodeURIComponent(SITE_REPO.branch)}`;
  const data = await githubRequest(endpoint, { token });
  const text = data && data.content ? decodeUtf8Base64(data.content) : "";
  return { sha: data.sha, text };
}

async function putRepoFile(path, content, message, { sha, token = state.githubToken } = {}) {
  let targetSha = sha;
  if (!targetSha) {
    try {
      const existing = await getRepoFile(path, token);
      targetSha = existing.sha;
    } catch (error) {
      if (error.status !== 404) {
        throw error;
      }
    }
  }
  const endpoint = `/repos/${SITE_REPO.owner}/${SITE_REPO.repo}/contents/${encodeRepoPath(path)}`;
  return githubRequest(endpoint, {
    method: "PUT",
    token,
    body: {
      message,
      content: encodeUtf8Base64(content),
      branch: SITE_REPO.branch,
      ...(targetSha ? { sha: targetSha } : {}),
    },
  });
}

/* ==========================================================================
   posts.js Parsing & Serialization
   ========================================================================== */

function parsePostsFile(text) {
  const match = text.match(/window\.PORTFOLIO_POSTS\s*=\s*(\[[\s\S]*\])/);
  if (!match) {
    throw new Error("Could not find window.PORTFOLIO_POSTS in posts.js.");
  }
  const list = new Function(`"use strict"; return (${match[1]});`)();
  if (!Array.isArray(list)) {
    throw new Error("window.PORTFOLIO_POSTS is not an array.");
  }
  return list.filter((item) => item && typeof item === "object");
}

const FIELD_ORDER = [
  "id",
  "url",
  "title",
  "category",
  "date",
  "excerpt",
  "coverImage",
  "type",
  "draft",
  "content",
];

function serializePosts(list) {
  const entries = list.map((entry) => {
    const keys = [
      ...FIELD_ORDER.filter((key) => key in entry),
      ...Object.keys(entry).filter((key) => !FIELD_ORDER.includes(key)),
    ];
    const lines = keys
      .filter(
        (key) =>
          entry[key] !== undefined &&
          entry[key] !== null &&
          entry[key] !== "" &&
          entry[key] !== false
      )
      .map((key) => {
        const name = /^[A-Za-z_$][\w$]*$/.test(key) ? key : JSON.stringify(key);
        return `    ${name}: ${JSON.stringify(entry[key])},`;
      });
    return `  {\n${lines.join("\n")}\n  },`;
  });

  return [
    "// Blog posts shown on blog.html.",
    "// Managed via admin.html (encrypted Email & Password login).",
    "window.PORTFOLIO_POSTS = [",
    ...entries,
    "];",
    "",
  ].join("\n");
}

function getPostKind(post) {
  if (typeof post.content === "string") {
    return "inline";
  }
  if (post.type === "webpage" || post.type === "link") {
    return "webpage";
  }
  if (post.type === "text") {
    return "text";
  }
  try {
    const pathname = new URL(post.url).pathname.toLowerCase();
    if (pathname.endsWith(".md")) {
      return "markdown";
    }
    if (pathname.endsWith(".txt")) {
      return "text";
    }
  } catch (error) {
    // Fallback to webpage.
  }
  return "webpage";
}

function displayTitle(post) {
  if (post.title) {
    return post.title;
  }
  if (post.id) {
    return post.id.replace(/[-_]+/g, " ");
  }
  try {
    const url = new URL(post.url);
    if (getPostKind(post) === "webpage") {
      return url.hostname;
    }
    return decodeURIComponent(url.pathname.split("/").pop())
      .replace(/\.(md|txt)$/i, "")
      .replace(/[-_]+/g, " ");
  } catch (error) {
    return post.url || "Untitled post";
  }
}

function todayISO() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function slugify(text) {
  const slug = String(text || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
    .replace(/-+$/, "");
  return slug || `post-${todayISO().replace(/-/g, "")}`;
}

function uniqueSlug(baseSlug, ignoreIndex = null) {
  let candidate = baseSlug;
  let counter = 2;
  while (state.posts.some((post, idx) => idx !== ignoreIndex && post.id === candidate)) {
    candidate = `${baseSlug}-${counter}`;
    counter += 1;
  }
  return candidate;
}

function toRawGitHubUrl(value) {
  try {
    const url = new URL(value);
    if (url.hostname === "github.com") {
      const parts = url.pathname.split("/").filter(Boolean);
      if (parts.length >= 5 && parts[2] === "blob" && /\.(md|txt)$/i.test(url.pathname)) {
        return `https://raw.githubusercontent.com/${parts[0]}/${parts[1]}/${parts.slice(3).join("/")}`;
      }
    } else if (url.hostname === "raw.githubusercontent.com" && /\.(md|txt)$/i.test(url.pathname)) {
      return url.href;
    }
  } catch (error) {
    // Not a GitHub raw-compatible URL.
  }
  return "";
}

/* ==========================================================================
   UI Helpers
   ========================================================================== */

function showMessage(element, content, type = "info") {
  element.replaceChildren(...(Array.isArray(content) ? content : [content]));
  element.className = `form-message is-${type}`;
  element.hidden = false;
}

function hideMessage(element) {
  element.hidden = true;
  element.replaceChildren();
}

function makeLink(href, label) {
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.target = "_blank";
  anchor.rel = "noreferrer";
  anchor.textContent = label;
  return anchor;
}

function setLoading(button, isLoading) {
  button.disabled = isLoading;
  button.classList.toggle("is-loading", isLoading);
}

function setDirty(isDirty) {
  state.dirty = isDirty;
  els.unsavedBadge.hidden = !isDirty;
}

function confirmDiscard() {
  return !state.dirty || window.confirm("You have unsaved changes. Discard them?");
}

function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(value));
}

function isHttpUrl(value) {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch (error) {
    return false;
  }
}

function getMode() {
  return els.form.querySelector('input[name="mode"]:checked').value;
}

function setMode(mode) {
  els.form.querySelectorAll('input[name="mode"]').forEach((radio) => {
    radio.checked = radio.value === mode;
  });
  els.form.querySelectorAll("[data-mode-panel]").forEach((panel) => {
    panel.hidden = panel.dataset.modePanel !== mode;
  });
  updateImportButtonVisibility();
}

function updateImportButtonVisibility() {
  const show = getMode() === "link" && Boolean(toRawGitHubUrl(els.urlInput.value.trim()));
  els.importMdWrap.hidden = !show;
}

function updateCounts() {
  els.excerptCount.textContent = `${els.excerptInput.value.length} / 280`;
  const words = els.contentInput.value.trim().split(/\s+/).filter(Boolean).length;
  const minutes = Math.max(1, Math.round(words / 200));
  els.contentStats.textContent = `${words} word${words === 1 ? "" : "s"} · ${minutes} min read`;
}

function clearFieldErrors(root = els.form) {
  root.querySelectorAll(".field.is-invalid").forEach((field) => field.classList.remove("is-invalid"));
}

/* ==========================================================================
   Views
   ========================================================================== */

function showSetupView() {
  state.authenticated = false;
  els.loginView.hidden = true;
  els.dashboardView.hidden = true;
  els.setupView.hidden = false;
  els.setupEmail.focus();
}

function showLoginView() {
  state.authenticated = false;
  els.setupView.hidden = true;
  els.dashboardView.hidden = true;
  els.loginView.hidden = false;
  els.loginEmail.focus();
}

async function showDashboardView(email, githubToken) {
  state.authenticated = true;
  state.email = normalizeEmail(email);
  state.githubToken = githubToken;
  els.setupView.hidden = true;
  els.loginView.hidden = true;
  els.dashboardView.hidden = false;
  els.credentialsPanel.hidden = true;
  hideMessage(els.loginMessage);
  hideMessage(els.setupMessage);

  els.userName.textContent = state.email;
  els.userInitial.textContent = (state.email[0] || "A").toUpperCase();
  els.credEmail.value = state.email;
  els.storageStatus.textContent = `Connected to GitHub · ${SITE_REPO.owner}/${SITE_REPO.repo} (${SITE_REPO.branch})`;

  setDirty(false);
  startNewPost();
  await reloadPostsFromGitHub();
}

async function reloadPostsFromGitHub() {
  els.refreshButton.classList.add("is-spinning");
  try {
    const remote = await getRepoFile(SITE_REPO.postsFile);
    state.posts = parsePostsFile(remote.text);
    window.PORTFOLIO_POSTS = structuredClone(state.posts);
    renderPostList();
    renderCategories();
  } catch (error) {
    if (error.status === 404) {
      state.posts = [];
      renderPostList();
      renderCategories();
    } else {
      showMessage(els.dashboardMessage, `Could not load posts from GitHub: ${error.message}`, "error");
    }
  } finally {
    els.refreshButton.classList.remove("is-spinning");
  }
}

/* ==========================================================================
   Setup, Sign In & Login Settings
   ========================================================================== */

async function handleInitialSetup(event) {
  event.preventDefault();
  hideMessage(els.setupMessage);
  const email = normalizeEmail(els.setupEmail.value);
  const password = els.setupPassword.value;
  const confirm = els.setupConfirm.value;
  const ghKey = els.setupGhKey.value.trim();

  if (!isValidEmail(email)) {
    showMessage(els.setupMessage, "Please enter a valid email address.", "error");
    els.setupEmail.focus();
    return;
  }
  if (password.length < 8) {
    showMessage(els.setupMessage, "Choose an admin password with at least 8 characters.", "error");
    els.setupPassword.focus();
    return;
  }
  if (password !== confirm) {
    showMessage(els.setupMessage, "Passwords do not match.", "error");
    els.setupConfirm.focus();
    return;
  }
  if (!ghKey) {
    showMessage(
      els.setupMessage,
      "Click 'Get key in 1 click (pre-filled) ↗', generate the token on GitHub, and paste it once here.",
      "error"
    );
    els.setupGhKey.focus();
    return;
  }

  setLoading(els.setupButton, true);
  try {
    // 1. Verify repository access before saving
    const repoInfo = await githubRequest(`/repos/${SITE_REPO.owner}/${SITE_REPO.repo}`, {
      token: ghKey,
    });
    if (repoInfo && repoInfo.permissions && repoInfo.permissions.push === false) {
      throw new Error(
        "This GitHub key is read-only. Click 'Get key in 1 click (pre-filled) ↗' and make sure public_repo (or Contents: Read and write) is enabled."
      );
    }

    // 2. Encrypt email + GitHub key with AES-256-GCM derived from Email + Password
    const vault = await createEncryptedVault(email, password, ghKey);

    // 3. Save encrypted admin-vault.js STRAIGHT to GitHub (no local PC save popup!)
    const commit = await putRepoFile(
      SITE_REPO.vaultFile,
      serializeVaultFile(vault),
      "Configure encrypted blog admin login vault",
      { token: ghKey }
    );

    window.ADMIN_VAULT = vault;
    try {
      localStorage.setItem(VAULT_CACHE_KEY, JSON.stringify(vault));
    } catch (error) {
      // Ignore storage error.
    }

    await saveSession({ email, githubToken: ghKey }, vault, false);
    els.setupForm.reset();
    await showDashboardView(email, ghKey);

    const parts = [
      "✓ Encrypted Email & Password login saved directly to GitHub! From now on, sign in from any device with only your email and password. ",
    ];
    if (commit?.commit?.html_url) {
      parts.push(makeLink(commit.commit.html_url, "View commit on GitHub ↗"));
    }
    showMessage(els.dashboardMessage, parts, "success");
  } catch (error) {
    showMessage(els.setupMessage, error.message || "Could not complete setup.", "error");
  } finally {
    setLoading(els.setupButton, false);
  }
}

async function handleLogin(event) {
  event.preventDefault();
  hideMessage(els.loginMessage);
  const vault = getActiveVault();
  if (!vault) {
    showSetupView();
    return;
  }

  const email = normalizeEmail(els.loginEmail.value);
  const password = els.loginPassword.value;
  if (!email || !password) {
    showMessage(els.loginMessage, "Enter both your email and password.", "error");
    return;
  }

  setLoading(els.loginButton, true);
  try {
    const payload = await unlockEncryptedVault(vault, email, password);
    await saveSession(payload, vault, els.rememberInput.checked);
    els.loginPassword.value = "";
    await showDashboardView(payload.email, payload.githubToken);
  } catch (error) {
    showMessage(els.loginMessage, error.message || "Incorrect email or password.", "error");
    els.loginPassword.select();
  } finally {
    setLoading(els.loginButton, false);
  }
}

async function handleUpdateCredentials(event) {
  event.preventDefault();
  if (!state.authenticated) {
    return;
  }
  hideMessage(els.credentialsMessage);
  const vault = getActiveVault();
  const nextEmail = normalizeEmail(els.credEmail.value);
  const currentPassword = els.credCurrent.value;
  const newPassword = els.credNew.value;
  const confirmPassword = els.credConfirm.value;
  const replacementKey = els.credGhKey.value.trim();

  if (!isValidEmail(nextEmail)) {
    showMessage(els.credentialsMessage, "Enter a valid email address.", "error");
    return;
  }
  if (!currentPassword) {
    showMessage(els.credentialsMessage, "Enter your current password to confirm.", "error");
    return;
  }
  if (newPassword.length < 8) {
    showMessage(els.credentialsMessage, "New password must be at least 8 characters.", "error");
    return;
  }
  if (newPassword !== confirmPassword) {
    showMessage(els.credentialsMessage, "New passwords do not match.", "error");
    return;
  }

  setLoading(els.credSaveButton, true);
  try {
    const unlocked = await unlockEncryptedVault(vault, state.email, currentPassword);
    const nextGhKey = replacementKey || unlocked.githubToken;
    if (replacementKey) {
      await githubRequest(`/repos/${SITE_REPO.owner}/${SITE_REPO.repo}`, { token: nextGhKey });
    }

    const nextVault = await createEncryptedVault(nextEmail, newPassword, nextGhKey);
    const commit = await putRepoFile(
      SITE_REPO.vaultFile,
      serializeVaultFile(nextVault),
      "Update encrypted blog admin login vault",
      { token: nextGhKey }
    );

    window.ADMIN_VAULT = nextVault;
    try {
      localStorage.setItem(VAULT_CACHE_KEY, JSON.stringify(nextVault));
    } catch (error) {
      // Ignore storage error.
    }
    state.email = nextEmail;
    state.githubToken = nextGhKey;
    els.userName.textContent = nextEmail;
    els.userInitial.textContent = (nextEmail[0] || "A").toUpperCase();
    await saveSession(
      { email: nextEmail, githubToken: nextGhKey },
      nextVault,
      Boolean(localStorage.getItem(SESSION_KEY))
    );

    els.credCurrent.value = "";
    els.credNew.value = "";
    els.credConfirm.value = "";
    els.credGhKey.value = "";
    els.credentialsPanel.hidden = true;

    const parts = ["✓ Encrypted login updated on GitHub! "];
    if (commit?.commit?.html_url) {
      parts.push(makeLink(commit.commit.html_url, "View commit ↗"));
    }
    showMessage(els.dashboardMessage, parts, "success");
  } catch (error) {
    showMessage(els.credentialsMessage, error.message || "Could not update login.", "error");
  } finally {
    setLoading(els.credSaveButton, false);
  }
}

function handleSignOut() {
  if (!confirmDiscard()) {
    return;
  }
  clearSession();
  state.authenticated = false;
  state.email = "";
  state.githubToken = "";
  setDirty(false);
  hideMessage(els.dashboardMessage);
  showLoginView();
}

/* ==========================================================================
   Post List & Editor
   ========================================================================== */

function renderPostList() {
  const query = els.postSearch.value.trim().toLowerCase();
  els.postCount.textContent = String(state.posts.length);

  const items = state.posts
    .map((post, index) => ({ post, index }))
    .filter(
      ({ post }) =>
        !query ||
        [displayTitle(post), post.category, post.excerpt, post.url, post.id]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(query)
    );

  if (items.length === 0) {
    const empty = document.createElement("li");
    empty.className = "post-list-empty";
    empty.textContent = state.posts.length
      ? "No posts match your search."
      : "No posts yet. Write your first one!";
    els.postList.replaceChildren(empty);
    return;
  }

  const kindLabels = {
    inline: "Article",
    markdown: "GitHub MD",
    text: "GitHub TXT",
    webpage: "Web Link",
  };

  els.postList.replaceChildren(
    ...items.map(({ post, index }, position) => {
      const li = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "post-list-item";
      button.style.setProperty("--i", String(Math.min(position, 12)));
      if (index === state.editingIndex) {
        button.setAttribute("aria-current", "true");
      }

      const title = document.createElement("span");
      title.className = "post-list-title";
      title.textContent = displayTitle(post);

      const meta = document.createElement("span");
      meta.className = "post-list-meta";

      const category = document.createElement("span");
      category.className = "badge is-category";
      category.textContent = post.category || "Uncategorized";
      meta.append(category);

      if (post.draft) {
        const draftBadge = document.createElement("span");
        draftBadge.className = "badge is-draft";
        draftBadge.textContent = "Draft";
        meta.append(draftBadge);
      }

      const kind = document.createElement("span");
      kind.className = "badge";
      kind.textContent = kindLabels[getPostKind(post)];
      meta.append(kind);

      if (post.date) {
        const date = document.createElement("span");
        date.textContent = post.date;
        meta.append(date);
      }

      button.append(title, meta);
      button.addEventListener("click", () => editPost(index));
      li.append(button);
      return li;
    })
  );
}

function renderCategories() {
  const categories = [...new Set(state.posts.map((p) => p.category).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b)
  );
  els.categoryList.replaceChildren(
    ...categories.map((category) => {
      const option = document.createElement("option");
      option.value = category;
      return option;
    })
  );
}

function setEditorChrome({ editing, title }) {
  els.editorEyebrow.textContent = editing ? "EDITING POST" : "NEW POST";
  els.editorHeading.textContent = editing ? title || "Edit post" : "Write a new post";
  els.saveLabel.textContent = editing ? "Save changes" : "Publish post";
  els.resetButton.textContent = editing ? "Discard changes" : "Clear form";
  els.deleteButton.hidden = !editing;
}

function startNewPost() {
  if (!confirmDiscard()) {
    return false;
  }
  state.editingIndex = null;
  state.slugTouched = false;
  els.form.reset();
  clearFieldErrors();
  els.dateInput.value = todayISO();
  els.statusInput.value = "published";
  setMode("write");
  setEditorChrome({ editing: false });
  showPreview(false);
  hideMessage(els.formMessage);
  updateCounts();
  setDirty(false);
  renderPostList();
  return true;
}

function editPost(index) {
  if (index === state.editingIndex || !confirmDiscard()) {
    return;
  }
  const post = state.posts[index];
  if (!post) {
    return;
  }
  state.editingIndex = index;
  state.slugTouched = Boolean(post.id);

  els.form.reset();
  clearFieldErrors();
  hideMessage(els.formMessage);
  showPreview(false);

  els.titleInput.value = displayTitle(post);
  els.categoryInput.value = post.category || "";
  els.dateInput.value = /^\d{4}-\d{2}-\d{2}$/.test(post.date || "") ? post.date : "";
  els.statusInput.value = post.draft ? "draft" : "published";
  els.excerptInput.value = post.excerpt || "";
  els.coverInput.value = post.coverImage || "";

  if (typeof post.content === "string") {
    setMode("write");
    els.slugInput.value = post.id || slugify(displayTitle(post));
    els.contentInput.value = post.content;
  } else {
    setMode("link");
    els.urlInput.value = post.url || "";
    els.slugInput.value = slugify(displayTitle(post));
  }

  updateImportButtonVisibility();
  setEditorChrome({ editing: true, title: displayTitle(post) });
  updateCounts();
  setDirty(false);
  renderPostList();
}

async function handleImportGitHubText() {
  const rawUrl = toRawGitHubUrl(els.urlInput.value.trim());
  if (!rawUrl) {
    return;
  }
  setLoading(els.importMdButton, true);
  hideMessage(els.formMessage);
  try {
    const response = await fetch(rawUrl);
    if (!response.ok) {
      throw new Error(`GitHub returned ${response.status}.`);
    }
    let text = await response.text();
    const headingMatch = text.match(/^\uFEFF?\s*#\s+(.+?)[ \t]*#*[ \t]*(?:\r?\n|$)/);
    if (headingMatch) {
      if (!els.titleInput.value.trim()) {
        els.titleInput.value = headingMatch[1].trim();
      }
      text = text.slice(headingMatch[0].length).replace(/^(?:[ \t]*\r?\n)+/, "");
    }
    els.contentInput.value = text;
    if (!els.slugInput.value.trim()) {
      els.slugInput.value = uniqueSlug(slugify(els.titleInput.value), state.editingIndex);
    }
    setMode("write");
    updateCounts();
    setDirty(true);
    showMessage(
      els.formMessage,
      "Imported text into the editor! Review or edit it, then click Save changes.",
      "success"
    );
  } catch (error) {
    showMessage(els.formMessage, `Could not import file: ${error.message}`, "error");
  } finally {
    setLoading(els.importMdButton, false);
  }
}

function showPreview(show) {
  els.tabWrite.setAttribute("aria-selected", String(!show));
  els.tabPreview.setAttribute("aria-selected", String(show));
  els.contentInput.hidden = show;
  els.contentPreview.hidden = !show;
  els.toolbar.classList.toggle("is-disabled", show);
  if (show) {
    renderPreview();
  }
}

function renderPreview() {
  if (!window.marked || !window.DOMPurify) {
    els.contentPreview.textContent = "Preview unavailable: Markdown library failed to load.";
    return;
  }
  const source = els.contentInput.value.trim() || "*Nothing to preview yet.*";
  els.contentPreview.innerHTML = DOMPurify.sanitize(window.marked.parse(source, { gfm: true }), {
    USE_PROFILES: { html: true },
  });
}

/* ---------- Markdown Toolbar ---------- */

function replaceRange(start, end, text, selectStart, selectEnd) {
  const input = els.contentInput;
  input.focus();
  input.setSelectionRange(start, end);
  const inserted =
    typeof document.execCommand === "function" && document.execCommand("insertText", false, text);
  if (!inserted) {
    input.setRangeText(text, start, end, "end");
  }
  input.setSelectionRange(selectStart, selectEnd);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function wrapSelection(before, after, placeholder) {
  const { selectionStart: start, selectionEnd: end, value } = els.contentInput;
  const selected = value.slice(start, end) || placeholder;
  const selectStart = start + before.length;
  replaceRange(start, end, `${before}${selected}${after}`, selectStart, selectStart + selected.length);
}

function prefixLines(prefix) {
  const { selectionStart: start, selectionEnd: end, value } = els.contentInput;
  const lineStart = value.lastIndexOf("\n", start - 1) + 1;
  let lineEnd = value.indexOf("\n", end);
  if (lineEnd === -1) {
    lineEnd = value.length;
  }
  const text = value
    .slice(lineStart, lineEnd)
    .split("\n")
    .map((line, index) => `${typeof prefix === "function" ? prefix(index) : prefix}${line}`)
    .join("\n");
  replaceRange(lineStart, lineEnd, text, lineStart, lineStart + text.length);
}

function insertBlock(text) {
  const { selectionStart: start, selectionEnd: end } = els.contentInput;
  replaceRange(start, end, text, start + text.length, start + text.length);
}

const MARKDOWN_ACTIONS = {
  h2: () => prefixLines("## "),
  h3: () => prefixLines("### "),
  bold: () => wrapSelection("**", "**", "bold text"),
  italic: () => wrapSelection("_", "_", "italic text"),
  ul: () => prefixLines("- "),
  ol: () => prefixLines((index) => `${index + 1}. `),
  quote: () => prefixLines("> "),
  code: () => wrapSelection("`", "`", "code"),
  codeblock: () => wrapSelection("\n```\n", "\n```\n", "your code here"),
  link: () => wrapSelection("[", "](https://)", "link text"),
  image: () => wrapSelection("![", "](https://image-url)", "image description"),
  table: () => insertBlock("\n| Column 1 | Column 2 |\n| --- | --- |\n| Value | Value |\n"),
};

/* ==========================================================================
   Validation, Cloud Save & Delete
   ========================================================================== */

function validatePostForm(mode) {
  clearFieldErrors();
  const problems = [];
  const flag = (input, message) => {
    input.closest(".field").classList.add("is-invalid");
    problems.push({ input, message });
  };

  if (!els.titleInput.value.trim()) {
    flag(els.titleInput, "Add a title.");
  }
  if (!els.categoryInput.value.trim()) {
    flag(els.categoryInput, "Add a category.");
  }
  if (els.coverInput.value.trim() && !isHttpUrl(els.coverInput.value.trim())) {
    flag(els.coverInput, "Cover image must be a full http(s):// URL.");
  }

  if (mode === "write") {
    const rawSlug = els.slugInput.value.trim();
    if (rawSlug && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(rawSlug)) {
      flag(els.slugInput, "Slug can only use lowercase letters, numbers, and single dashes.");
    } else if (
      rawSlug &&
      state.posts.some((post, idx) => idx !== state.editingIndex && post.id === rawSlug)
    ) {
      flag(els.slugInput, "Another post already uses this URL slug. Pick a different slug.");
    }
    if (!els.contentInput.value.trim()) {
      flag(els.contentInput, "Write some content for the post.");
    }
  } else {
    const urlValue = els.urlInput.value.trim();
    if (!isHttpUrl(urlValue)) {
      flag(els.urlInput, "Enter a valid link starting with https://.");
    } else if (
      state.posts.some((post, idx) => idx !== state.editingIndex && post.url === urlValue)
    ) {
      flag(els.urlInput, "A post with this link already exists.");
    }
  }

  return problems;
}

function samePostIdentity(a, b) {
  if (!a || !b) {
    return false;
  }
  if (a.id && b.id) {
    return a.id === b.id;
  }
  if (a.url && b.url) {
    return a.url === b.url;
  }
  return false;
}

async function handleSavePost(event) {
  event.preventDefault();
  if (!state.authenticated || state.saving) {
    return;
  }
  hideMessage(els.formMessage);
  const mode = getMode();
  const problems = validatePostForm(mode);
  if (problems.length > 0) {
    if (problems.some(({ input }) => input === els.contentInput)) {
      showPreview(false);
    }
    showMessage(els.formMessage, problems.map((p) => p.message).join(" "), "error");
    problems[0].input.focus();
    return;
  }

  state.saving = true;
  setLoading(els.saveButton, true);
  els.saveLabel.textContent = "Publishing to GitHub…";

  try {
    const isEditing = state.editingIndex !== null;
    const originalPost = isEditing ? state.posts[state.editingIndex] : null;
    const title = els.titleInput.value.trim();
    const entry = {};

    if (mode === "write") {
      const baseSlug = els.slugInput.value.trim() || slugify(title);
      entry.id = state.slugTouched ? baseSlug : uniqueSlug(baseSlug, state.editingIndex);
      entry.title = title;
      entry.category = els.categoryInput.value.trim();
      if (els.dateInput.value) {
        entry.date = els.dateInput.value;
      }
      if (els.excerptInput.value.trim()) {
        entry.excerpt = els.excerptInput.value.trim();
      }
      if (els.coverInput.value.trim()) {
        entry.coverImage = els.coverInput.value.trim();
      }
      if (els.statusInput.value === "draft") {
        entry.draft = true;
      }
      entry.content = els.contentInput.value.replace(/\s+$/, "");
    } else {
      entry.url = new URL(els.urlInput.value.trim()).href;
      entry.title = title;
      entry.category = els.categoryInput.value.trim();
      if (els.dateInput.value) {
        entry.date = els.dateInput.value;
      }
      if (els.excerptInput.value.trim()) {
        entry.excerpt = els.excerptInput.value.trim();
      }
      if (els.coverInput.value.trim()) {
        entry.coverImage = els.coverInput.value.trim();
      }
      if (els.statusInput.value === "draft") {
        entry.draft = true;
      }
    }

    // Always pull latest posts.js from GitHub right before saving to prevent conflicts
    let remoteSha;
    let remoteList = [];
    try {
      const remote = await getRepoFile(SITE_REPO.postsFile);
      remoteSha = remote.sha;
      remoteList = parsePostsFile(remote.text);
    } catch (error) {
      if (error.status !== 404) {
        throw error;
      }
    }

    let nextIndex = 0;
    if (isEditing && originalPost) {
      const foundIdx = remoteList.findIndex((item) => samePostIdentity(item, originalPost));
      if (foundIdx >= 0) {
        remoteList[foundIdx] = entry;
        nextIndex = foundIdx;
      } else {
        remoteList.unshift(entry);
        nextIndex = 0;
      }
    } else {
      remoteList.unshift(entry);
      nextIndex = 0;
    }

    const commit = await putRepoFile(
      SITE_REPO.postsFile,
      serializePosts(remoteList),
      `${isEditing ? "Update" : "Add"} blog post: ${title}`,
      { sha: remoteSha }
    );

    state.posts = remoteList;
    window.PORTFOLIO_POSTS = structuredClone(remoteList);
    state.editingIndex = nextIndex;
    state.slugTouched = Boolean(entry.id);
    if (entry.id) {
      els.slugInput.value = entry.id;
    }
    setEditorChrome({ editing: true, title });
    setDirty(false);
    renderPostList();
    renderCategories();

    const parts = [
      `✓ ${isEditing ? "Changes saved" : "Post published"} directly to GitHub! Your live blog will show it within ~45–60 seconds. `,
    ];
    if (commit?.commit?.html_url) {
      parts.push(makeLink(commit.commit.html_url, "View commit on GitHub ↗"));
    }
    showMessage(els.formMessage, parts, "success");
  } catch (error) {
    showMessage(els.formMessage, error.message || "Could not publish post.", "error");
  } finally {
    state.saving = false;
    setLoading(els.saveButton, false);
    els.saveLabel.textContent = state.editingIndex !== null ? "Save changes" : "Publish post";
  }
}

async function handleDeletePost() {
  if (!state.authenticated || state.saving || state.editingIndex === null) {
    return;
  }
  const post = state.posts[state.editingIndex];
  const title = displayTitle(post);
  if (!window.confirm(`Remove "${title}" from the live blog?`)) {
    return;
  }

  state.saving = true;
  els.deleteButton.disabled = true;
  hideMessage(els.formMessage);
  try {
    const remote = await getRepoFile(SITE_REPO.postsFile);
    const remoteList = parsePostsFile(remote.text);
    const nextList = remoteList.filter((item) => !samePostIdentity(item, post));
    const commit = await putRepoFile(
      SITE_REPO.postsFile,
      serializePosts(nextList),
      `Remove blog post: ${title}`,
      { sha: remote.sha }
    );

    state.posts = nextList;
    window.PORTFOLIO_POSTS = structuredClone(nextList);
    setDirty(false);
    startNewPost();
    renderCategories();

    const parts = [`✓ Removed "${title}" from GitHub! `];
    if (commit?.commit?.html_url) {
      parts.push(makeLink(commit.commit.html_url, "View commit on GitHub ↗"));
    }
    showMessage(els.dashboardMessage, parts, "success");
  } catch (error) {
    showMessage(els.formMessage, error.message || "Could not remove post.", "error");
  } finally {
    state.saving = false;
    els.deleteButton.disabled = false;
  }
}

/* ==========================================================================
   Event Listeners
   ========================================================================== */

document.querySelectorAll("[data-toggle-password]").forEach((button) => {
  button.addEventListener("click", () => {
    const input = document.getElementById(button.dataset.togglePassword);
    if (!input) {
      return;
    }
    const reveal = input.type === "password";
    input.type = reveal ? "text" : "password";
    button.textContent = reveal ? "Hide" : "Show";
    button.setAttribute("aria-label", reveal ? "Hide" : "Show");
  });
});

els.setupForm.addEventListener("submit", handleInitialSetup);
els.loginForm.addEventListener("submit", handleLogin);
els.signoutButton.addEventListener("click", handleSignOut);
els.refreshButton.addEventListener("click", reloadPostsFromGitHub);

els.credentialsButton.addEventListener("click", () => {
  const willOpen = els.credentialsPanel.hidden;
  els.credentialsPanel.hidden = !willOpen;
  hideMessage(els.credentialsMessage);
  if (willOpen) {
    els.credEmail.value = state.email;
    els.credCurrent.focus();
  }
});
els.closeCredentials.addEventListener("click", () => {
  els.credentialsPanel.hidden = true;
});
els.credentialsForm.addEventListener("submit", handleUpdateCredentials);

els.newPostButton.addEventListener("click", () => {
  if (startNewPost()) {
    els.titleInput.focus();
  }
});
els.postSearch.addEventListener("input", renderPostList);

els.form.addEventListener("submit", handleSavePost);
els.form.addEventListener("input", (event) => {
  setDirty(true);
  const field = event.target.closest(".field");
  if (field) {
    field.classList.remove("is-invalid");
  }
});
els.form.addEventListener("change", (event) => {
  if (event.target.name === "mode") {
    setMode(event.target.value);
    setDirty(true);
  }
});

els.titleInput.addEventListener("input", () => {
  if (!state.slugTouched) {
    els.slugInput.value = els.titleInput.value.trim()
      ? uniqueSlug(slugify(els.titleInput.value), state.editingIndex)
      : "";
  }
});
els.slugInput.addEventListener("input", () => {
  state.slugTouched = els.slugInput.value.trim() !== "";
});
els.urlInput.addEventListener("input", updateImportButtonVisibility);
els.importMdButton.addEventListener("click", handleImportGitHubText);
els.excerptInput.addEventListener("input", updateCounts);
els.contentInput.addEventListener("input", updateCounts);

els.resetButton.addEventListener("click", () => {
  const index = state.editingIndex;
  if (!confirmDiscard()) {
    return;
  }
  setDirty(false);
  if (index === null) {
    startNewPost();
  } else {
    state.editingIndex = null;
    editPost(index);
  }
});
els.deleteButton.addEventListener("click", handleDeletePost);

els.tabWrite.addEventListener("click", () => {
  showPreview(false);
  els.contentInput.focus();
});
els.tabPreview.addEventListener("click", () => showPreview(true));

els.toolbar.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-md]");
  if (button && MARKDOWN_ACTIONS[button.dataset.md]) {
    MARKDOWN_ACTIONS[button.dataset.md]();
  }
});

els.contentInput.addEventListener("keydown", (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) {
    return;
  }
  const key = event.key.toLowerCase();
  if (key === "b" || key === "i") {
    event.preventDefault();
    MARKDOWN_ACTIONS[key === "b" ? "bold" : "italic"]();
  }
});

document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s" && state.authenticated) {
    event.preventDefault();
    els.form.requestSubmit();
  }
});

window.addEventListener("beforeunload", (event) => {
  if (state.dirty) {
    event.preventDefault();
    event.returnValue = "";
  }
});

/* ==========================================================================
   Boot (checks live admin-vault.js on GitHub so new devices find it instantly)
   ========================================================================== */

async function fetchLatestRemoteVault() {
  if (isValidCloudVault(window.ADMIN_VAULT)) {
    return window.ADMIN_VAULT;
  }
  if (/^https?:$/i.test(window.location.protocol)) {
    try {
      const response = await fetch(
        `https://raw.githubusercontent.com/${SITE_REPO.owner}/${SITE_REPO.repo}/${SITE_REPO.branch}/${SITE_REPO.vaultFile}?t=${Date.now()}`,
        { cache: "no-store" }
      );
      if (response.ok) {
        const text = await response.text();
        const match = text.match(/window\.ADMIN_VAULT\s*=\s*(\{[\s\S]*?\})\s*;/);
        if (match) {
          const parsed = JSON.parse(match[1]);
          if (isValidCloudVault(parsed)) {
            window.ADMIN_VAULT = parsed;
            return parsed;
          }
        }
      }
    } catch (error) {
      // Fallback to local cache.
    }
  }
  return getActiveVault();
}

(async function initAdmin() {
  const vault = await fetchLatestRemoteVault();
  if (!vault) {
    showSetupView();
    return;
  }
  const session = await restoreSession(vault);
  if (session) {
    await showDashboardView(session.email, session.githubToken);
  } else {
    showLoginView();
  }
})();
