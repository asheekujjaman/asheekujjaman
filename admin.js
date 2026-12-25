/* ==========================================================================
   Blog Admin — Pure client-side Email & Password login (AES-256-GCM + PBKDF2)
   and organized post editor. No external backend or GitHub token required.
   ========================================================================== */

const VAULT_BACKUP_KEY = "asheekujjaman-admin-vault-v1";
const SESSION_KEY = "asheekujjaman-admin-session-v1";
const VAULT_VERIFIER = "asheekujjaman-blog-admin-v1";
const PBKDF2_ITERATIONS = 600000;

const $ = (selector) => document.querySelector(selector);

const els = {
  setupView: $("#setup-view"),
  setupForm: $("#setup-form"),
  setupEmail: $("#setup-email"),
  setupPassword: $("#setup-password"),
  setupConfirm: $("#setup-confirm"),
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
  credSaveButton: $("#cred-save-button"),
  credentialsMessage: $("#credentials-message"),
  signoutButton: $("#signout-button"),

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
  posts: Array.isArray(window.PORTFOLIO_POSTS) ? structuredClone(window.PORTFOLIO_POSTS) : [],
  editingIndex: null,
  slugTouched: false,
  dirty: false,
  saving: false,
  postsFileHandle: null,
  vaultFileHandle: null,
};

/* ==========================================================================
   Cryptography (Web Crypto API: PBKDF2-SHA256 + AES-256-GCM)
   ========================================================================== */

function toBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(value) {
  const binary = atob(value.trim());
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

async function deriveVaultKey(email, password, saltBytes, iterations) {
  if (!window.crypto || !window.crypto.subtle) {
    throw new Error("Web Crypto is unavailable in this browser. Open admin.html over localhost or HTTPS.");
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

async function createEncryptedVault(email, password) {
  const normalized = normalizeEmail(email);
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveVaultKey(normalized, password, salt, PBKDF2_ITERATIONS);
  const payload = JSON.stringify({
    verifier: VAULT_VERIFIER,
    email: normalized,
    updatedAt: new Date().toISOString(),
  });
  const encrypted = await window.crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(payload)
  );
  return {
    version: 1,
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
    if (!payload || payload.verifier !== VAULT_VERIFIER || payload.email !== normalized) {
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

function isValidVault(vault) {
  return Boolean(
    vault &&
      typeof vault === "object" &&
      typeof vault.salt === "string" &&
      typeof vault.iv === "string" &&
      typeof vault.ciphertext === "string" &&
      vault.ciphertext.length > 16
  );
}

function getActiveVault() {
  if (isValidVault(window.ADMIN_VAULT)) {
    return window.ADMIN_VAULT;
  }
  try {
    const cached = JSON.parse(localStorage.getItem(VAULT_BACKUP_KEY) || "null");
    if (isValidVault(cached)) {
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
    "// Generated by admin.html — contains NO plain-text email or password.",
    "// ============================================================================",
    "",
    `window.ADMIN_VAULT = ${JSON.stringify(vault, null, 2)};`,
    "",
  ].join("\n");
}

/* ==========================================================================
   Session management (never stores password)
   ========================================================================== */

async function saveSession(email, vault, remember) {
  const record = JSON.stringify({
    email: normalizeEmail(email),
    tag: await vaultTag(vault),
  });
  try {
    clearSession();
    (remember ? localStorage : sessionStorage).setItem(SESSION_KEY, record);
  } catch (error) {
    console.warn("Could not store session.", error);
  }
}

async function restoreSession(vault) {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw);
    const expectedTag = await vaultTag(vault);
    if (parsed && parsed.email && parsed.tag === expectedTag) {
      return parsed.email;
    }
  } catch (error) {
    // Ignore invalid session.
  }
  clearSession();
  return null;
}

function clearSession() {
  try {
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(SESSION_KEY);
  } catch (error) {
    // Storage unavailable.
  }
}

/* ==========================================================================
   Local File Saving (File System Access API + Download fallback)
   ========================================================================== */

async function writeProjectJsFile({ filename, content, handleProp, pickerId }) {
  if ("showSaveFilePicker" in window) {
    try {
      let handle = state[handleProp];
      if (!handle) {
        handle = await window.showSaveFilePicker({
          id: pickerId,
          suggestedName: filename,
          types: [
            {
              description: "JavaScript File",
              accept: { "text/javascript": [".js"] },
            },
          ],
        });
        state[handleProp] = handle;
      }
      const writable = await handle.createWritable();
      await writable.write(content);
      await writable.close();
      return { method: "direct", filename: handle.name || filename };
    } catch (error) {
      if (error && error.name === "AbortError") {
        throw new Error(`Save cancelled. Click save again and select "${filename}" in your project folder.`);
      }
      state[handleProp] = null;
    }
  }

  // Fallback for browsers without showSaveFilePicker (e.g. Firefox / Safari)
  const blob = new Blob([content], { type: "text/javascript;charset=utf-8" });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  return { method: "download", filename };
}

/* ==========================================================================
   posts.js serialization & helpers
   ========================================================================== */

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
      .filter((key) => entry[key] !== undefined && entry[key] !== null && entry[key] !== "" && entry[key] !== false)
      .map((key) => {
        const name = /^[A-Za-z_$][\w$]*$/.test(key) ? key : JSON.stringify(key);
        return `    ${name}: ${JSON.stringify(entry[key])},`;
      });
    return `  {\n${lines.join("\n")}\n  },`;
  });

  return [
    "// Blog posts shown on blog.html.",
    "// Manage posts easily via admin.html (Email & Password login).",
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
  while (
    state.posts.some((post, idx) => idx !== ignoreIndex && post.id === candidate)
  ) {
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

function showMessage(element, text, type = "info") {
  element.textContent = text;
  element.className = `form-message is-${type}`;
  element.hidden = false;
}

function hideMessage(element) {
  element.hidden = true;
  element.textContent = "";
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
   Views (Setup / Login / Dashboard)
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

function showDashboardView(email) {
  state.authenticated = true;
  state.email = normalizeEmail(email);
  els.setupView.hidden = true;
  els.loginView.hidden = true;
  els.dashboardView.hidden = false;
  els.credentialsPanel.hidden = true;
  hideMessage(els.loginMessage);
  hideMessage(els.setupMessage);

  els.userName.textContent = state.email;
  els.userInitial.textContent = (state.email[0] || "A").toUpperCase();
  els.credEmail.value = state.email;
  updateStorageStatusText();

  setDirty(false);
  startNewPost();
  renderPostList();
  renderCategories();
}

function updateStorageStatusText() {
  if (state.postsFileHandle) {
    els.storageStatus.textContent = `Connected to ${state.postsFileHandle.name} — 1-click instant save`;
  } else if ("showSaveFilePicker" in window) {
    els.storageStatus.textContent = "Select posts.js once on first save for instant 1-click updates";
  } else {
    els.storageStatus.textContent = "Saves updated posts.js file to your computer";
  }
}

/* ==========================================================================
   Setup, Sign In & Login Settings Handlers
   ========================================================================== */

async function handleInitialSetup(event) {
  event.preventDefault();
  hideMessage(els.setupMessage);
  const email = normalizeEmail(els.setupEmail.value);
  const password = els.setupPassword.value;
  const confirm = els.setupConfirm.value;

  if (!isValidEmail(email)) {
    showMessage(els.setupMessage, "Please enter a valid email address.", "error");
    els.setupEmail.focus();
    return;
  }
  if (password.length < 8) {
    showMessage(els.setupMessage, "Choose a password with at least 8 characters.", "error");
    els.setupPassword.focus();
    return;
  }
  if (password !== confirm) {
    showMessage(els.setupMessage, "Passwords do not match.", "error");
    els.setupConfirm.focus();
    return;
  }

  setLoading(els.setupButton, true);
  try {
    const vault = await createEncryptedVault(email, password);
    const fileContent = serializeVaultFile(vault);
    const saveResult = await writeProjectJsFile({
      filename: "admin-vault.js",
      content: fileContent,
      handleProp: "vaultFileHandle",
      pickerId: "admin-vault-js",
    });

    window.ADMIN_VAULT = vault;
    try {
      localStorage.setItem(VAULT_BACKUP_KEY, JSON.stringify(vault));
    } catch (error) {
      // Ignore storage restrictions.
    }

    await saveSession(email, vault, false);
    els.setupForm.reset();
    showDashboardView(email);

    const note =
      saveResult.method === "direct"
        ? `✓ Encrypted login saved to ${saveResult.filename}! Next time, sign in using your email and password.`
        : "✓ Encrypted admin-vault.js downloaded! Move it into your project folder (replacing admin-vault.js) so your login works everywhere.";
    showMessage(els.dashboardMessage, note, "success");
  } catch (error) {
    showMessage(els.setupMessage, error.message || "Could not create encrypted login.", "error");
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
    await saveSession(payload.email, vault, els.rememberInput.checked);
    els.loginPassword.value = "";
    showDashboardView(payload.email);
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
    if (vault) {
      await unlockEncryptedVault(vault, state.email, currentPassword);
    }
    const nextVault = await createEncryptedVault(nextEmail, newPassword);
    const saveResult = await writeProjectJsFile({
      filename: "admin-vault.js",
      content: serializeVaultFile(nextVault),
      handleProp: "vaultFileHandle",
      pickerId: "admin-vault-js",
    });

    window.ADMIN_VAULT = nextVault;
    try {
      localStorage.setItem(VAULT_BACKUP_KEY, JSON.stringify(nextVault));
    } catch (error) {
      // Ignore storage error.
    }
    state.email = nextEmail;
    els.userName.textContent = nextEmail;
    els.userInitial.textContent = (nextEmail[0] || "A").toUpperCase();
    await saveSession(nextEmail, nextVault, Boolean(localStorage.getItem(SESSION_KEY)));
    els.credCurrent.value = "";
    els.credNew.value = "";
    els.credConfirm.value = "";
    els.credentialsPanel.hidden = true;

    const note =
      saveResult.method === "direct"
        ? `✓ Login updated and encrypted into ${saveResult.filename}.`
        : "✓ Updated admin-vault.js downloaded—replace admin-vault.js in your project folder.";
    showMessage(els.dashboardMessage, note, "success");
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
    .filter(({ post }) =>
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
   Validation, Save & Delete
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

async function persistPostsList(nextList, successMessage) {
  const fileText = serializePosts(nextList);
  const result = await writeProjectJsFile({
    filename: "posts.js",
    content: fileText,
    handleProp: "postsFileHandle",
    pickerId: "portfolio-posts-js",
  });
  state.posts = nextList;
  window.PORTFOLIO_POSTS = structuredClone(nextList);
  updateStorageStatusText();
  renderPostList();
  renderCategories();
  return result.method === "direct"
    ? `✓ ${successMessage} Saved directly to ${result.filename}.`
    : `✓ ${successMessage} Downloaded updated posts.js — place it in your project folder to update the site.`;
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
  els.saveLabel.textContent = "Saving…";

  try {
    const isEditing = state.editingIndex !== null;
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

    const nextList = [...state.posts];
    if (isEditing) {
      nextList[state.editingIndex] = entry;
    } else {
      nextList.unshift(entry);
    }

    const msg = await persistPostsList(
      nextList,
      isEditing ? "Changes saved!" : "Post published!"
    );

    state.editingIndex = isEditing ? state.editingIndex : 0;
    state.slugTouched = Boolean(entry.id);
    if (entry.id) {
      els.slugInput.value = entry.id;
    }
    setEditorChrome({ editing: true, title });
    setDirty(false);
    renderPostList();
    showMessage(els.formMessage, msg, "success");
  } catch (error) {
    showMessage(els.formMessage, error.message || "Could not save post.", "error");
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
  if (!window.confirm(`Remove "${title}" from the blog?`)) {
    return;
  }

  state.saving = true;
  els.deleteButton.disabled = true;
  hideMessage(els.formMessage);
  try {
    const nextList = state.posts.filter((_, idx) => idx !== state.editingIndex);
    const msg = await persistPostsList(nextList, `Removed "${title}".`);
    setDirty(false);
    startNewPost();
    showMessage(els.dashboardMessage, msg, "success");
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
    button.setAttribute("aria-label", reveal ? "Hide password" : "Show password");
  });
});

els.setupForm.addEventListener("submit", handleInitialSetup);
els.loginForm.addEventListener("submit", handleLogin);
els.signoutButton.addEventListener("click", handleSignOut);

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
   Boot
   ========================================================================== */

(async function initAdmin() {
  const vault = getActiveVault();
  if (!vault) {
    showSetupView();
    return;
  }
  const rememberedEmail = await restoreSession(vault);
  if (rememberedEmail) {
    showDashboardView(rememberedEmail);
  } else {
    showLoginView();
  }
})();
