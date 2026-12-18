/* ==========================================================================
   Yomi Ajibodu Portfolio — CMS Admin Controller (Hostinger PHP + JSON)
   ========================================================================== */

const API_URL = '../cms/api.php';

const state = {
  authenticated: false,
  setupComplete: true,
  username: 'admin',
  csrfToken: '',
  phpVersion: '',
  writable: true,
  activeTab: 'overview',
  data: null,
  media: [],
  resumeInfo: null,
  backups: [],
  dirty: false,
  pickerCallback: null,
  editingProjectIndex: -1,
};

const TAB_TITLES = {
  overview: 'Overview',
  theme: 'Theme & Design',
  global: 'Global & Brand Settings',
  home: 'Home Page',
  portfolio: 'Portfolio & Process',
  testimonials: 'Testimonials',
  about: 'About & Story',
  expertise: 'Expertise & Toolkit',
  resume: 'Resume & CV',
  contact: 'Contact & FAQs',
  media: 'Media Library',
  settings: 'SEO, Backups & Security',
};

// ── Utility Helpers ─────────────────────────────────────────────────────
function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

function formatDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString(undefined, {
      year: 'numeric', month: 'short', day: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function getInitials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'YA';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function toast(message, type = 'info') {
  const stack = document.getElementById('toastStack');
  const el = document.createElement('div');
  const icon = type === 'success' ? 'bi-check-circle-fill' : type === 'error' ? 'bi-exclamation-triangle-fill' : 'bi-info-circle-fill';
  el.className = `cms-toast ${type}`;
  el.innerHTML = `<i class="bi ${icon}"></i><span>${esc(message)}</span>`;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(8px)';
    el.style.transition = 'all 0.2s ease';
    setTimeout(() => el.remove(), 220);
  }, 3600);
}

function markDirty(isDirty = true) {
  state.dirty = isDirty;
  const pill = document.getElementById('saveStatusPill');
  if (!pill) return;
  if (isDirty) {
    pill.classList.add('dirty');
    pill.innerHTML = `<span class="save-status-dot"></span><span class="status-text">Unsaved changes</span>`;
  } else {
    pill.classList.remove('dirty');
    pill.innerHTML = `<span class="save-status-dot"></span><span class="status-text">All changes saved</span>`;
  }
}

function updateNavBadges() {
  const p = document.getElementById('badgePortfolio');
  const t = document.getElementById('badgeTestimonials');
  if (p && state.data?.portfolio?.projects) p.textContent = state.data.portfolio.projects.length;
  if (t && state.data?.testimonials?.items) t.textContent = state.data.testimonials.items.length;
}

function toggleSidebar(open) {
  document.getElementById('cmsSidebar').classList.toggle('open', open);
  document.getElementById('sidebarOverlay').classList.toggle('open', open);
}

// ── API Client ──────────────────────────────────────────────────────────
async function api(action, options = {}) {
  const url = `${API_URL}?action=${encodeURIComponent(action)}`;
  const headers = options.headers || {};
  if (state.csrfToken && (options.method === 'POST')) {
    headers['X-CSRF-Token'] = state.csrfToken;
  }
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('PHP server is not active here. Upload this site to Hostinger (or run a local PHP server) to use the CMS backend.');
  }
  if (!res.ok || !json.ok) {
    throw new Error(json.error || `Request failed (${res.status})`);
  }
  return json;
}

// ── Auth & Boot ─────────────────────────────────────────────────────────
async function initCms() {
  // Password visibility toggle
  const toggleBtn = document.getElementById('togglePassBtn');
  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      const inp = document.getElementById('authPassword');
      const isPass = inp.type === 'password';
      inp.type = isPass ? 'text' : 'password';
      toggleBtn.innerHTML = isPass ? '<i class="bi bi-eye-slash"></i>' : '<i class="bi bi-eye"></i>';
    });
  }

  // Sidebar navigation
  document.querySelectorAll('.nav-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      switchTab(btn.dataset.tab);
      toggleSidebar(false);
    });
  });

  // Auth form submit
  document.getElementById('authForm').addEventListener('submit', handleAuthSubmit);

  // Ctrl+S / Cmd+S shortcut
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      if (state.authenticated) {
        e.preventDefault();
        saveContent();
      }
    }
  });

  // Unsaved changes guard
  window.addEventListener('beforeunload', (e) => {
    if (state.dirty) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  try {
    const status = await api('status');
    state.setupComplete = status.setupComplete;
    state.authenticated = status.authenticated;
    state.username = status.username || 'admin';
    state.csrfToken = status.csrfToken || '';
    state.phpVersion = status.phpVersion || '';
    state.writable = status.writable;

    if (state.authenticated) {
      await enterDashboard();
    } else {
      showAuthScreen();
    }
  } catch (err) {
    showAuthScreen(err.message);
  }
}

function showAuthScreen(errorMsg = '') {
  document.getElementById('cmsShell').classList.remove('active');
  document.getElementById('authScreen').style.display = 'flex';

  const title = document.getElementById('authTitle');
  const subtitle = document.getElementById('authSubtitle');
  const info = document.getElementById('authInfo');
  const confirmGroup = document.getElementById('confirmPasswordGroup');
  const submitBtn = document.getElementById('authSubmitBtn');
  const errBox = document.getElementById('authError');

  if (!state.setupComplete) {
    title.textContent = 'First-Time CMS Setup';
    subtitle.textContent = 'Create your private admin account to protect your Hostinger CMS dashboard.';
    info.style.display = 'block';
    info.innerHTML = '<i class="bi bi-info-circle-fill me-1"></i> Choose a secure password (at least 8 characters). You can change it anytime in Settings.';
    confirmGroup.style.display = 'flex';
    submitBtn.innerHTML = '<i class="bi bi-check-circle-fill"></i> Create Admin Account';
  } else {
    title.textContent = 'Sign in to CMS';
    subtitle.textContent = "Manage content, portfolio projects, testimonials, resume, and media for Yomi Ajibodu's website.";
    info.style.display = 'none';
    confirmGroup.style.display = 'none';
    submitBtn.innerHTML = '<i class="bi bi-shield-lock-fill"></i> Sign In';
  }

  if (errorMsg) {
    errBox.textContent = errorMsg;
    errBox.style.display = 'block';
  } else {
    errBox.style.display = 'none';
  }
}

async function handleAuthSubmit(e) {
  e.preventDefault();
  const errBox = document.getElementById('authError');
  errBox.style.display = 'none';

  const username = document.getElementById('authUsername').value.trim();
  const password = document.getElementById('authPassword').value;
  const confirm = document.getElementById('authPasswordConfirm').value;

  if (!state.setupComplete && password !== confirm) {
    errBox.textContent = 'Passwords do not match.';
    errBox.style.display = 'block';
    return;
  }

  const btn = document.getElementById('authSubmitBtn');
  btn.disabled = true;

  try {
    const action = state.setupComplete ? 'login' : 'setup';
    const res = await api(action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    state.authenticated = true;
    state.setupComplete = true;
    state.username = res.username || username;
    state.csrfToken = res.csrfToken || '';
    document.getElementById('authPassword').value = '';
    document.getElementById('authPasswordConfirm').value = '';
    await enterDashboard();
    toast(action === 'setup' ? 'Admin account created! Welcome.' : 'Signed in successfully.', 'success');
  } catch (err) {
    errBox.textContent = err.message;
    errBox.style.display = 'block';
  } finally {
    btn.disabled = false;
  }
}

async function enterDashboard() {
  document.getElementById('authScreen').style.display = 'none';
  document.getElementById('cmsShell').classList.add('active');
  document.getElementById('userNameDisplay').textContent = state.username;
  document.getElementById('userAvatar').textContent = state.username.slice(0, 1).toUpperCase();

  await Promise.all([loadContent(), loadMedia(), loadBackups()]);
  markDirty(false);
  switchTab('overview');
}

async function logoutCms() {
  if (state.dirty && !confirm('You have unsaved changes. Sign out anyway?')) return;
  try {
    await api('logout', { method: 'POST' });
  } catch {}
  state.authenticated = false;
  state.dirty = false;
  showAuthScreen();
}

async function loadContent() {
  const res = await api('get_content');
  state.data = res.data;
  updateNavBadges();
}

async function loadMedia() {
  try {
    const res = await api('list_media');
    state.media = res.media || [];
    state.resumeInfo = res.resume || null;
  } catch {}
}

async function loadBackups() {
  try {
    const res = await api('list_backups');
    state.backups = res.backups || [];
  } catch {}
}

async function saveContent() {
  if (!state.data) return;
  const btn = document.getElementById('savePublishBtn');
  btn.disabled = true;
  btn.innerHTML = '<i class="bi bi-arrow-repeat"></i> Saving...';
  try {
    const res = await api('save_content', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: state.data }),
    });
    state.data.meta = res.meta;
    markDirty(false);
    updateNavBadges();
    await loadBackups();
    toast('Changes saved & published live to your website!', 'success');
    if (state.activeTab === 'overview' || state.activeTab === 'settings') {
      renderCurrentTab();
    }
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="bi bi-cloud-check-fill"></i> <span>Save &amp; Publish</span>';
  }
}

// ── Tab Switching ───────────────────────────────────────────────────────
function switchTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll('.nav-tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  document.getElementById('topbarTitle').textContent = TAB_TITLES[tab] || 'Dashboard';
  renderCurrentTab();
}

function renderCurrentTab() {
  const container = document.getElementById('cmsContent');
  if (!state.data) return;
  const renderers = {
    overview: renderOverviewTab,
    theme: renderThemeTab,
    global: renderGlobalTab,
    home: renderHomeTab,
    portfolio: renderPortfolioTab,
    testimonials: renderTestimonialsTab,
    about: renderAboutTab,
    expertise: renderExpertiseTab,
    resume: renderResumeTab,
    contact: renderContactTab,
    media: renderMediaTab,
    settings: renderSettingsTab,
  };
  container.innerHTML = (renderers[state.activeTab] || renderOverviewTab)();
  attachLiveBindings();
}

// ── Live Field Binding (dot-path binding) ───────────────────────────────
function getByPath(obj, path) {
  return path.split('.').reduce((acc, key) => (acc ? acc[key] : undefined), obj);
}

function setByPath(obj, path, value) {
  const parts = path.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i];
    if (cur[k] === undefined) cur[k] = {};
    cur = cur[k];
  }
  cur[parts[parts.length - 1]] = value;
}

function attachLiveBindings() {
  document.querySelectorAll('[data-bind]').forEach(el => {
    const path = el.dataset.bind;
    const mode = el.dataset.bindMode || 'text';
    const handler = () => {
      let val = el.type === 'checkbox' ? el.checked : el.value;
      if (mode === 'lines') {
        val = String(val).split('\n').map(s => s.trim()).filter(Boolean);
      } else if (mode === 'csv') {
        val = String(val).split(',').map(s => s.trim()).filter(Boolean);
      } else if (mode === 'number') {
        val = Number(val) || 0;
      }
      setByPath(state.data, path, val);
      markDirty(true);
      // Update inline image preview if linked
      if (el.dataset.previewId) {
        const img = document.getElementById(el.dataset.previewId);
        if (img) img.src = '../' + val;
      }
    };
    el.addEventListener(el.type === 'checkbox' ? 'change' : 'input', handler);
  });
}

function imagePickerField(label, bindPath, value, hint = '') {
  const previewId = 'prev_' + bindPath.replace(/[^a-z0-9]/gi, '_');
  return `
    <div class="field-group">
      <label class="field-label">${esc(label)}</label>
      <div class="image-field-row">
        <img id="${previewId}" src="../${esc(value)}" class="image-field-preview" onerror="this.src='../image/yomi-profile.png'" alt="Preview">
        <input type="text" class="cms-input" data-bind="${esc(bindPath)}" data-preview-id="${previewId}" value="${esc(value)}">
        <button type="button" class="btn-cms btn-cms-secondary" onclick="openMediaPicker('${esc(bindPath)}', '${previewId}')">
          <i class="bi bi-images"></i> Choose
        </button>
      </div>
      ${hint ? `<span class="field-hint">${esc(hint)}</span>` : ''}
    </div>
  `;
}

// ── 1. OVERVIEW TAB ─────────────────────────────────────────────────────
function renderOverviewTab() {
  const d = state.data;
  const projectCount = d.portfolio?.projects?.length || 0;
  const testCount = d.testimonials?.items?.length || 0;
  const faqCount = d.contact?.faqs?.length || 0;
  const mediaCount = state.media.length;

  return `
    ${!state.writable ? `
      <div class="cms-card" style="border-color:#fca5a5;background:#fef2f2;color:#991b1b;">
        <strong><i class="bi bi-exclamation-triangle-fill me-2"></i>Folder Permission Warning</strong>
        <p style="margin:0.35rem 0 0;font-size:0.88rem;"><code>cms/data/</code> or <code>image/uploads/</code> is not writable by PHP. In Hostinger File Manager, set folder permissions to <code>755</code>.</p>
      </div>
    ` : ''}

    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-icon" style="background:#eff6ff;color:#1a56db;"><i class="bi bi-grid-3x3-gap-fill"></i></div>
        <div>
          <div class="stat-value">${projectCount}</div>
          <div class="stat-label">Portfolio Projects</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background:#ecfdf5;color:#10b981;"><i class="bi bi-chat-quote-fill"></i></div>
        <div>
          <div class="stat-value">${testCount}</div>
          <div class="stat-label">Testimonials</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background:#f5f3ff;color:#7c3aed;"><i class="bi bi-images"></i></div>
        <div>
          <div class="stat-value">${mediaCount}</div>
          <div class="stat-label">Media Images</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background:#fff7ed;color:#ea580c;"><i class="bi bi-question-circle-fill"></i></div>
        <div>
          <div class="stat-value">${faqCount}</div>
          <div class="stat-label">Contact FAQs</div>
        </div>
      </div>
    </div>

    <div class="cms-card">
      <div class="cms-card-header">
        <div>
          <h3 class="cms-card-title"><i class="bi bi-lightning-charge-fill" style="color:var(--cms-primary);"></i> Quick Actions</h3>
          <p class="cms-card-desc">Jump straight to the most common updates on your website.</p>
        </div>
      </div>
      <div class="form-grid-3">
        <button class="btn-cms btn-cms-secondary" style="padding:1rem;justify-content:flex-start;" onclick="switchTab('portfolio');openProjectModal(-1);">
          <i class="bi bi-plus-circle-fill" style="color:#1a56db;font-size:1.15rem;"></i> Add Portfolio Project
        </button>
        <button class="btn-cms btn-cms-secondary" style="padding:1rem;justify-content:flex-start;" onclick="switchTab('testimonials');addTestimonial();">
          <i class="bi bi-star-fill" style="color:#10b981;font-size:1.15rem;"></i> Add Testimonial
        </button>
        <button class="btn-cms btn-cms-secondary" style="padding:1rem;justify-content:flex-start;" onclick="switchTab('resume');">
          <i class="bi bi-file-earmark-arrow-up-fill" style="color:#7c3aed;font-size:1.15rem;"></i> Update Resume PDF
        </button>
        <button class="btn-cms btn-cms-secondary" style="padding:1rem;justify-content:flex-start;" onclick="switchTab('home');">
          <i class="bi bi-house-door-fill" style="color:#0284c7;font-size:1.15rem;"></i> Edit Home Hero &amp; Bio
        </button>
        <button class="btn-cms btn-cms-secondary" style="padding:1rem;justify-content:flex-start;" onclick="switchTab('global');">
          <i class="bi bi-telephone-fill" style="color:#ea580c;font-size:1.15rem;"></i> Update Contact &amp; Socials
        </button>
        <button class="btn-cms btn-cms-secondary" style="padding:1rem;justify-content:flex-start;" onclick="switchTab('theme');">
          <i class="bi bi-palette-fill" style="color:#ec4899;font-size:1.15rem;"></i> Customize Website Theme
        </button>
        <button class="btn-cms btn-cms-secondary" style="padding:1rem;justify-content:flex-start;" onclick="switchTab('media');">
          <i class="bi bi-cloud-arrow-up-fill" style="color:#0f766e;font-size:1.15rem;"></i> Upload Images
        </button>
      </div>
    </div>

    <div class="cms-card">
      <div class="cms-card-header">
        <div>
          <h3 class="cms-card-title"><i class="bi bi-hdd-stack-fill" style="color:#10b981;"></i> System &amp; Publishing Status</h3>
        </div>
      </div>
      <div class="form-grid">
        <div>
          <div class="field-label">Last Published</div>
          <div style="font-size:0.95rem;font-weight:600;margin-top:0.2rem;">${esc(formatDate(d.meta?.lastUpdated))}</div>
          <div class="field-hint">Version #${esc(d.meta?.version || 1)} · Updated by ${esc(d.meta?.updatedBy || 'admin')}</div>
        </div>
        <div>
          <div class="field-label">Hostinger PHP Environment</div>
          <div style="font-size:0.95rem;font-weight:600;margin-top:0.2rem;">PHP ${esc(state.phpVersion || 'Active')} · ${state.backups.length} Auto-Backups Saved</div>
          <div class="field-hint">Tip: Press <strong>Ctrl + S</strong> anytime to save and publish instantly.</div>
        </div>
      </div>
    </div>
  `;
}

// ── 1B. THEME & DESIGN TAB ──────────────────────────────────────────────
const THEME_PRESETS = [
  {
    id: 'royal-indigo',
    name: 'Royal Indigo (Default)',
    desc: 'Signature blue & violet gradient',
    primary: '#1a56db',
    accent: '#7c3aed',
    gradStart: '#3065a1',
    gradEnd: '#ae1ee7',
    lightBg: '#f8fafc',
    lightSectionAlt: '#f1f5f9',
    lightCardBg: '#ffffff',
    lightText: '#0f172a',
    darkBg: '#0b0f19',
    darkSectionAlt: '#121829',
    darkCardBg: '#13192b',
  },
  {
    id: 'emerald-educator',
    name: 'Emerald Educator',
    desc: 'Fresh teal & green academic feel',
    primary: '#059669',
    accent: '#0284c7',
    gradStart: '#059669',
    gradEnd: '#0284c7',
    lightBg: '#f7fbfa',
    lightSectionAlt: '#edf7f4',
    lightCardBg: '#ffffff',
    lightText: '#0f172a',
    darkBg: '#071412',
    darkSectionAlt: '#0c1f1c',
    darkCardBg: '#102622',
  },
  {
    id: 'warm-terracotta',
    name: 'Warm Terracotta & Gold',
    desc: 'Warm, approachable editorial tone',
    primary: '#c2410c',
    accent: '#d97706',
    gradStart: '#ea580c',
    gradEnd: '#b45309',
    lightBg: '#fdfaf6',
    lightSectionAlt: '#f7f1e8',
    lightCardBg: '#ffffff',
    lightText: '#1c1917',
    darkBg: '#16110e',
    darkSectionAlt: '#211914',
    darkCardBg: '#261d17',
  },
  {
    id: 'executive-navy',
    name: 'Executive Navy & Gold',
    desc: 'Authoritative corporate leadership',
    primary: '#1e3a8a',
    accent: '#b45309',
    gradStart: '#1e3a8a',
    gradEnd: '#3730a3',
    lightBg: '#f8fafc',
    lightSectionAlt: '#eef2f7',
    lightCardBg: '#ffffff',
    lightText: '#0f172a',
    darkBg: '#090e1c',
    darkSectionAlt: '#10182e',
    darkCardBg: '#141f3a',
  },
  {
    id: 'berry-studio',
    name: 'Berry & Rose Studio',
    desc: 'Creative, bold & expressive',
    primary: '#be185d',
    accent: '#7c3aed',
    gradStart: '#db2777',
    gradEnd: '#7c3aed',
    lightBg: '#fdfafc',
    lightSectionAlt: '#f8eff5',
    lightCardBg: '#ffffff',
    lightText: '#1f1224',
    darkBg: '#140b16',
    darkSectionAlt: '#1e1021',
    darkCardBg: '#241428',
  },
  {
    id: 'minimal-slate',
    name: 'Minimal Slate Mono',
    desc: 'Ultra-clean modern monochrome',
    primary: '#0f172a',
    accent: '#334155',
    gradStart: '#0f172a',
    gradEnd: '#475569',
    lightBg: '#ffffff',
    lightSectionAlt: '#f8fafc',
    lightCardBg: '#ffffff',
    lightText: '#0f172a',
    darkBg: '#09090b',
    darkSectionAlt: '#18181b',
    darkCardBg: '#18181b',
  },
];

function ensureThemeState() {
  if (!state.data.theme) {
    state.data.theme = { ...THEME_PRESETS[0], preset: 'royal-indigo', fontPair: 'poppins', radiusStyle: 'balanced', defaultMode: 'light', showDarkToggle: true };
  }
  return state.data.theme;
}

function colorField(label, key, value) {
  return `
    <div class="field-group">
      <label class="field-label">${esc(label)}</label>
      <div class="color-input-wrap">
        <input type="color" class="color-picker-box" value="${esc(value)}" oninput="updateThemeColor('${key}', this.value)">
        <input type="text" class="cms-input" id="themeHex_${key}" value="${esc(value)}" oninput="updateThemeColor('${key}', this.value, true)">
      </div>
    </div>
  `;
}

function renderThemePreviewHtml(t) {
  const radMap = { sharp: '6px', balanced: '14px', soft: '22px' };
  const radius = radMap[t.radiusStyle] || '14px';
  const isDarkPreview = t.defaultMode === 'dark';
  const bg = isDarkPreview ? t.darkBg : t.lightBg;
  const cardBg = isDarkPreview ? t.darkCardBg : t.lightCardBg;
  const textCol = isDarkPreview ? '#f1f5f9' : t.lightText;
  const mutedCol = isDarkPreview ? '#94a3b8' : '#64748b';
  return `
    <div class="theme-live-preview" style="background:${esc(bg)};color:${esc(textCol)};padding:1.35rem;">
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:1rem;margin-bottom:1rem;">
        <div>
          <span style="display:inline-block;font-size:0.72rem;font-weight:700;padding:0.25rem 0.65rem;border-radius:999px;background:${esc(t.primary)}1a;color:${esc(t.primary)};margin-bottom:0.4rem;">LIVE THEME PREVIEW</span>
          <h4 style="margin:0;font-size:1.2rem;font-weight:800;color:${esc(textCol)};">Yomi Ajibodu · <span style="color:${esc(t.accent)};">Curriculum &amp; Learning</span></h4>
          <p style="margin:0.25rem 0 0;font-size:0.84rem;color:${esc(mutedCol)};">Previewing colors, gradient buttons, cards, and ${esc(t.radiusStyle || 'balanced')} corners.</p>
        </div>
        <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
          <span style="padding:0.55rem 1.05rem;border-radius:${radius};background:linear-gradient(135deg,${esc(t.gradStart)},${esc(t.gradEnd)});color:#fff;font-size:0.82rem;font-weight:600;">Primary Button</span>
          <span style="padding:0.55rem 1.05rem;border-radius:${radius};border:1.5px solid ${esc(t.primary)};color:${esc(t.primary)};font-size:0.82rem;font-weight:600;">Outline Button</span>
        </div>
      </div>
      <div style="background:${esc(cardBg)};border:1px solid ${isDarkPreview ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)'};border-radius:${radius};padding:1rem;display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;">
        <div>
          <div style="font-size:0.75rem;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:${esc(t.accent)};">Sample Portfolio Card</div>
          <div style="font-weight:700;font-size:0.95rem;color:${esc(textCol)};margin-top:0.15rem;">Teacher Professional Development</div>
        </div>
        <span style="font-size:0.76rem;font-weight:600;color:${esc(t.primary)};">View Case Study →</span>
      </div>
    </div>
  `;
}

function renderThemeTab() {
  const t = ensureThemeState();
  const presetsHtml = THEME_PRESETS.map(p => `
    <button type="button" class="theme-preset-card ${t.preset === p.id ? 'active' : ''}" onclick="applyThemePreset('${p.id}')">
      <div class="theme-swatch-bar" style="background:linear-gradient(135deg, ${p.gradStart}, ${p.gradEnd});"></div>
      <div style="font-weight:700;font-size:0.9rem;color:#0f172a;">${esc(p.name)}</div>
      <div style="font-size:0.76rem;color:#64748b;margin-top:0.15rem;">${esc(p.desc)}</div>
      <div class="theme-swatch-dots">
        <span class="theme-swatch-dot" style="background:${p.primary};" title="Primary"></span>
        <span class="theme-swatch-dot" style="background:${p.accent};" title="Accent"></span>
        <span class="theme-swatch-dot" style="background:${p.lightBg};" title="Light BG"></span>
        <span class="theme-swatch-dot" style="background:${p.darkBg};" title="Dark BG"></span>
      </div>
    </button>
  `).join('');

  return `
    <div class="cms-card">
      <div class="cms-card-header">
        <div>
          <h3 class="cms-card-title"><i class="bi bi-eye-fill" style="color:var(--cms-primary);"></i> Live Style Preview</h3>
          <p class="cms-card-desc">Pick a preset or customize colors below, then click <strong>Save &amp; Publish</strong> to apply across all pages.</p>
        </div>
        <button type="button" class="btn-cms btn-cms-secondary btn-cms-sm" onclick="resetDefaultTheme()">
          <i class="bi bi-arrow-counterclockwise"></i> Reset Default
        </button>
      </div>
      <div id="themeLivePreviewWrap">${renderThemePreviewHtml(t)}</div>
    </div>

    <div class="cms-card">
      <div class="cms-card-header">
        <div>
          <h3 class="cms-card-title"><i class="bi bi-palette-fill" style="color:var(--cms-accent);"></i> 1-Click Theme Presets</h3>
          <p class="cms-card-desc">Professionally curated color palettes designed for readability in both light and dark modes.</p>
        </div>
      </div>
      <div class="theme-presets-grid">${presetsHtml}</div>
    </div>

    <div class="cms-card">
      <div class="cms-card-header">
        <div>
          <h3 class="cms-card-title"><i class="bi bi-droplet-half" style="color:var(--cms-primary);"></i> Custom Brand &amp; Surface Colors</h3>
        </div>
      </div>
      <div class="form-grid-3">
        ${colorField('Primary Color', 'primary', t.primary)}
        ${colorField('Accent Color', 'accent', t.accent)}
        ${colorField('Gradient Start', 'gradStart', t.gradStart)}
        ${colorField('Gradient End', 'gradEnd', t.gradEnd)}
        ${colorField('Light Page Background', 'lightBg', t.lightBg)}
        ${colorField('Light Alt Section BG', 'lightSectionAlt', t.lightSectionAlt)}
        ${colorField('Light Card Surface', 'lightCardBg', t.lightCardBg)}
        ${colorField('Light Mode Text', 'lightText', t.lightText)}
        ${colorField('Dark Page Background', 'darkBg', t.darkBg)}
      </div>
    </div>

    <div class="cms-card">
      <div class="cms-card-header">
        <div>
          <h3 class="cms-card-title"><i class="bi bi-type" style="color:#10b981;"></i> Typography, Corners &amp; Display Mode</h3>
        </div>
      </div>
      <div class="form-grid-3">
        <div class="field-group">
          <label class="field-label">Font Pairing</label>
          <select class="cms-select" onchange="updateThemeOption('fontPair', this.value)">
            <option value="poppins" ${t.fontPair === 'poppins' ? 'selected' : ''}>Poppins &amp; Inter (Default)</option>
            <option value="jakarta" ${t.fontPair === 'jakarta' ? 'selected' : ''}>Plus Jakarta Sans (Modern)</option>
            <option value="dmsans" ${t.fontPair === 'dmsans' ? 'selected' : ''}>DM Sans &amp; Inter (Clean)</option>
            <option value="playfair" ${t.fontPair === 'playfair' ? 'selected' : ''}>Playfair Display &amp; Inter (Editorial Serif)</option>
            <option value="montserrat" ${t.fontPair === 'montserrat' ? 'selected' : ''}>Montserrat &amp; Open Sans (Corporate)</option>
          </select>
        </div>
        <div class="field-group">
          <label class="field-label">Card &amp; Button Corners</label>
          <select class="cms-select" onchange="updateThemeOption('radiusStyle', this.value)">
            <option value="sharp" ${t.radiusStyle === 'sharp' ? 'selected' : ''}>Sharp &amp; Structured (6px)</option>
            <option value="balanced" ${t.radiusStyle === 'balanced' ? 'selected' : ''}>Balanced Rounded (Default)</option>
            <option value="soft" ${t.radiusStyle === 'soft' ? 'selected' : ''}>Soft &amp; Modern Pill (22px)</option>
          </select>
        </div>
        <div class="field-group">
          <label class="field-label">Default Visitor Mode</label>
          <select class="cms-select" onchange="updateThemeOption('defaultMode', this.value)">
            <option value="light" ${t.defaultMode === 'light' ? 'selected' : ''}>Light Mode (Default)</option>
            <option value="dark" ${t.defaultMode === 'dark' ? 'selected' : ''}>Dark Mode</option>
            <option value="auto" ${t.defaultMode === 'auto' ? 'selected' : ''}>Match Visitor Device (Auto)</option>
          </select>
        </div>
        <div class="field-group col-span-3" style="margin-top:0.25rem;">
          <label style="display:flex;align-items:center;gap:0.5rem;font-size:0.88rem;font-weight:600;cursor:pointer;">
            <input type="checkbox" ${t.showDarkToggle !== false ? 'checked' : ''} onchange="updateThemeOption('showDarkToggle', this.checked)">
            Show floating Light/Dark Mode toggle button on the website
          </label>
        </div>
      </div>
    </div>
  `;
}

function applyThemePreset(presetId) {
  const preset = THEME_PRESETS.find(p => p.id === presetId);
  if (!preset) return;
  const cur = ensureThemeState();
  state.data.theme = {
    ...cur,
    preset: preset.id,
    primary: preset.primary,
    accent: preset.accent,
    gradStart: preset.gradStart,
    gradEnd: preset.gradEnd,
    lightBg: preset.lightBg,
    lightSectionAlt: preset.lightSectionAlt,
    lightCardBg: preset.lightCardBg,
    lightText: preset.lightText,
    darkBg: preset.darkBg,
    darkSectionAlt: preset.darkSectionAlt,
    darkCardBg: preset.darkCardBg,
  };
  markDirty(true);
  renderCurrentTab();
  toast(`Applied "${preset.name}" preset. Click Save & Publish to go live.`, 'info');
}

function updateThemeColor(key, val, fromHex = false) {
  const t = ensureThemeState();
  t[key] = val;
  t.preset = 'custom';
  if (!fromHex) {
    const hexInput = document.getElementById('themeHex_' + key);
    if (hexInput) hexInput.value = val;
  }
  const wrap = document.getElementById('themeLivePreviewWrap');
  if (wrap) wrap.innerHTML = renderThemePreviewHtml(t);
  markDirty(true);
}

function updateThemeOption(key, val) {
  const t = ensureThemeState();
  t[key] = val;
  const wrap = document.getElementById('themeLivePreviewWrap');
  if (wrap) wrap.innerHTML = renderThemePreviewHtml(t);
  markDirty(true);
}

function resetDefaultTheme() {
  state.data.theme = {
    ...THEME_PRESETS[0],
    preset: 'royal-indigo',
    fontPair: 'poppins',
    radiusStyle: 'balanced',
    defaultMode: 'light',
    showDarkToggle: true,
  };
  markDirty(true);
  renderCurrentTab();
  toast('Theme reset to Royal Indigo default.', 'info');
}

// ── 2. GLOBAL & BRAND TAB ───────────────────────────────────────────────
function renderGlobalTab() {
  const g = state.data.global;
  return `
    <div class="cms-card">
      <div class="cms-card-header">
        <div>
          <h3 class="cms-card-title"><i class="bi bi-bookmark-heart-fill" style="color:var(--cms-primary);"></i> Brand Identity</h3>
          <p class="cms-card-desc">Changes here update your navbar, footer, resume header, and contact cards across every page.</p>
        </div>
      </div>
      <div class="form-grid">
        <div class="field-group">
          <label class="field-label">Brand Name (Navbar &amp; Footer)</label>
          <input class="cms-input" data-bind="global.brandName" value="${esc(g.brandName)}">
        </div>
        <div class="field-group">
          <label class="field-label">Full Name with Credentials</label>
          <input class="cms-input" data-bind="global.fullName" value="${esc(g.fullName)}">
        </div>
        <div class="field-group">
          <label class="field-label">Primary Tagline</label>
          <input class="cms-input" data-bind="global.tagline" value="${esc(g.tagline)}">
        </div>
        <div class="field-group">
          <label class="field-label">Secondary Role</label>
          <input class="cms-input" data-bind="global.secondaryRole" value="${esc(g.secondaryRole)}">
        </div>
        <div class="field-group col-span-2">
          <label class="field-label">Footer Copyright Text</label>
          <input class="cms-input" data-bind="global.copyright" value="${esc(g.copyright)}">
        </div>
      </div>
    </div>

    <div class="cms-card">
      <div class="cms-card-header">
        <div>
          <h3 class="cms-card-title"><i class="bi bi-envelope-fill" style="color:var(--cms-primary);"></i> Contact Details &amp; Availability</h3>
        </div>
      </div>
      <div class="form-grid">
        <div class="field-group">
          <label class="field-label">Email Address</label>
          <input type="email" class="cms-input" data-bind="global.email" value="${esc(g.email)}">
        </div>
        <div class="field-group">
          <label class="field-label">Display Phone Number</label>
          <input class="cms-input" data-bind="global.phone" value="${esc(g.phone)}">
        </div>
        <div class="field-group">
          <label class="field-label">WhatsApp Number (Digits Only w/ Country Code)</label>
          <input class="cms-input" data-bind="global.whatsappNumber" value="${esc(g.whatsappNumber)}" placeholder="e.g. 2348027748585">
        </div>
        <div class="field-group">
          <label class="field-label">Short Location</label>
          <input class="cms-input" data-bind="global.location" value="${esc(g.location)}">
        </div>
        <div class="field-group">
          <label class="field-label">Full Location Label</label>
          <input class="cms-input" data-bind="global.locationFull" value="${esc(g.locationFull)}">
        </div>
        <div class="field-group">
          <label class="field-label">Availability Badge Text</label>
          <input class="cms-input" data-bind="global.availability" value="${esc(g.availability)}">
        </div>
        <div class="field-group col-span-2">
          <label class="field-label">Detailed Availability (Contact Page)</label>
          <input class="cms-input" data-bind="global.availabilityDetail" value="${esc(g.availabilityDetail)}">
        </div>
        <div class="field-group col-span-2">
          <label class="field-label">Floating WhatsApp Chat Greeting</label>
          <input class="cms-input" data-bind="global.chatGreeting" value="${esc(g.chatGreeting)}">
        </div>
      </div>
    </div>

    <div class="cms-card">
      <div class="cms-card-header">
        <div>
          <h3 class="cms-card-title"><i class="bi bi-share-fill" style="color:var(--cms-accent);"></i> Social Links &amp; Integrations</h3>
        </div>
      </div>
      <div class="form-grid">
        <div class="field-group">
          <label class="field-label">LinkedIn URL</label>
          <input type="url" class="cms-input" data-bind="global.socials.linkedin" value="${esc(g.socials.linkedin)}">
        </div>
        <div class="field-group">
          <label class="field-label">YouTube URL</label>
          <input type="url" class="cms-input" data-bind="global.socials.youtube" value="${esc(g.socials.youtube)}">
        </div>
        <div class="field-group">
          <label class="field-label">TikTok URL</label>
          <input type="url" class="cms-input" data-bind="global.socials.tiktok" value="${esc(g.socials.tiktok)}">
        </div>
        <div class="field-group">
          <label class="field-label">Facebook URL</label>
          <input type="url" class="cms-input" data-bind="global.socials.facebook" value="${esc(g.socials.facebook)}">
        </div>
        <div class="field-group">
          <label class="field-label">Calendly Booking URL</label>
          <input type="url" class="cms-input" data-bind="global.calendlyUrl" value="${esc(g.calendlyUrl)}">
        </div>
        <div class="field-group">
          <label class="field-label">Formspree Form Endpoint</label>
          <input type="url" class="cms-input" data-bind="global.formspreeUrl" value="${esc(g.formspreeUrl)}">
        </div>
      </div>
    </div>
  `;
}

// ── 3. HOME PAGE TAB ────────────────────────────────────────────────────
function renderHomeTab() {
  const h = state.data.home;
  return `
    <div class="cms-card">
      <div class="cms-card-header">
        <div>
          <h3 class="cms-card-title"><i class="bi bi-stars" style="color:var(--cms-primary);"></i> Hero Section</h3>
        </div>
      </div>
      <div class="form-grid">
        <div class="field-group">
          <label class="field-label">Top Badge</label>
          <input class="cms-input" data-bind="home.heroBadge" value="${esc(h.heroBadge)}">
        </div>
        <div class="field-group">
          <label class="field-label">Eyebrow Name Label</label>
          <input class="cms-input" data-bind="home.heroEyebrow" value="${esc(h.heroEyebrow)}">
        </div>
        <div class="field-group">
          <label class="field-label">Highlighted Headline Phrase</label>
          <input class="cms-input" data-bind="home.heroHighlight" value="${esc(h.heroHighlight)}">
        </div>
        <div class="field-group">
          <label class="field-label">Headline Suffix</label>
          <input class="cms-input" data-bind="home.heroTitleSuffix" value="${esc(h.heroTitleSuffix)}">
        </div>
        <div class="field-group col-span-2">
          <label class="field-label">Hero Description</label>
          <textarea class="cms-textarea" data-bind="home.heroDescription">${esc(h.heroDescription)}</textarea>
        </div>
        <div class="col-span-2">
          ${imagePickerField('Hero Portrait Image', 'home.heroPortrait', h.heroPortrait)}
        </div>
        <div class="field-group">
          <label class="field-label">Typing Animation Lines (one per line)</label>
          <textarea class="cms-textarea" data-bind="home.typingWords" data-bind-mode="lines">${esc((h.typingWords || []).join('\n'))}</textarea>
        </div>
        <div class="field-group">
          <label class="field-label">Desktop Trust Bar Items (one per line)</label>
          <textarea class="cms-textarea" data-bind="home.trustItems" data-bind-mode="lines">${esc((h.trustItems || []).join('\n'))}</textarea>
        </div>
      </div>
    </div>

    <div class="cms-card">
      <div class="cms-card-header">
        <div>
          <h3 class="cms-card-title"><i class="bi bi-person-lines-fill" style="color:var(--cms-accent);"></i> My Story (Home Excerpt)</h3>
        </div>
      </div>
      <div class="form-grid">
        <div class="col-span-2">
          ${imagePickerField('Profile Photo', 'home.aboutExcerpt.image', h.aboutExcerpt.image)}
        </div>
        <div class="field-group">
          <label class="field-label">Section Label</label>
          <input class="cms-input" data-bind="home.aboutExcerpt.label" value="${esc(h.aboutExcerpt.label)}">
        </div>
        <div class="field-group">
          <label class="field-label">Section Heading</label>
          <input class="cms-input" data-bind="home.aboutExcerpt.heading" value="${esc(h.aboutExcerpt.heading)}">
        </div>
        <div class="field-group col-span-2">
          <label class="field-label">Bio Paragraphs (separate paragraphs with a new line)</label>
          <textarea class="cms-textarea" style="min-height:130px;" data-bind="home.aboutExcerpt.paragraphs" data-bind-mode="lines">${esc((h.aboutExcerpt.paragraphs || []).join('\n'))}</textarea>
        </div>
        <div class="field-group col-span-2">
          <label class="field-label">Featured Quote</label>
          <input class="cms-input" data-bind="home.aboutExcerpt.quote" value="${esc(h.aboutExcerpt.quote)}">
        </div>
      </div>
    </div>

    <div class="cms-card">
      <div class="cms-card-header">
        <div>
          <h3 class="cms-card-title"><i class="bi bi-megaphone-fill" style="color:#10b981;"></i> Home Section Headers &amp; CTA Banner</h3>
        </div>
      </div>
      <div class="form-grid">
        <div class="field-group">
          <label class="field-label">Portfolio Section Heading</label>
          <input class="cms-input" data-bind="home.portfolioSection.heading" value="${esc(h.portfolioSection.heading)}">
        </div>
        <div class="field-group">
          <label class="field-label">Expertise Section Heading</label>
          <input class="cms-input" data-bind="home.expertiseSection.heading" value="${esc(h.expertiseSection.heading)}">
        </div>
        <div class="field-group col-span-2">
          <label class="field-label">Portfolio Section Subtitle</label>
          <input class="cms-input" data-bind="home.portfolioSection.subtitle" value="${esc(h.portfolioSection.subtitle)}">
        </div>
        <div class="field-group col-span-2">
          <label class="field-label">Bottom CTA Heading</label>
          <input class="cms-input" data-bind="home.cta.heading" value="${esc(h.cta.heading)}">
        </div>
        <div class="field-group col-span-2">
          <label class="field-label">Bottom CTA Subtitle</label>
          <textarea class="cms-textarea" style="min-height:70px;" data-bind="home.cta.subtitle">${esc(h.cta.subtitle)}</textarea>
        </div>
      </div>
    </div>
  `;
}

// ── 4. PORTFOLIO TAB ────────────────────────────────────────────────────
function renderPortfolioTab() {
  const p = state.data.portfolio;
  const projectsHtml = (p.projects || []).map((proj, idx) => `
    <div class="project-admin-card">
      <img src="../${esc(proj.image)}" class="project-admin-thumb" onerror="this.src='../image/portfolio/teacher-pd.jpg'" alt="${esc(proj.title)}">
      <div>
        <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.35rem;">
          <strong style="font-size:1rem;">${esc(proj.title)}</strong>
          <span class="tag-pill">${esc(proj.categoryLabel)}</span>
          ${proj.featuredOnHome ? '<span class="tag-pill tag-pill-green"><i class="bi bi-star-fill"></i> Home</span>' : ''}
        </div>
        <p style="margin:0 0 0.45rem;font-size:0.84rem;color:var(--cms-muted);">${esc(proj.description)}</p>
        <div style="font-size:0.78rem;color:#475569;">
          <strong>Audience:</strong> ${esc(proj.audience || '—')} · <strong>Link:</strong> <code>${esc(proj.caseStudyUrl)}</code>
        </div>
      </div>
      <div class="repeater-actions" style="flex-direction:column;align-items:stretch;">
        <button class="btn-cms btn-cms-primary btn-cms-sm" onclick="openProjectModal(${idx})"><i class="bi bi-pencil-fill"></i> Edit</button>
        <div style="display:flex;gap:0.3rem;">
          <button class="btn-cms btn-cms-secondary btn-cms-icon" title="Move Up" onclick="moveItem(state.data.portfolio.projects, ${idx}, -1)" ${idx === 0 ? 'disabled' : ''}><i class="bi bi-arrow-up"></i></button>
          <button class="btn-cms btn-cms-secondary btn-cms-icon" title="Move Down" onclick="moveItem(state.data.portfolio.projects, ${idx}, 1)" ${idx === p.projects.length - 1 ? 'disabled' : ''}><i class="bi bi-arrow-down"></i></button>
          <button class="btn-cms btn-cms-danger btn-cms-icon" title="Delete" onclick="deleteItem(state.data.portfolio.projects, ${idx}, 'project')"><i class="bi bi-trash"></i></button>
        </div>
      </div>
    </div>
  `).join('');

  const stepsHtml = (p.process?.steps || []).map((st, idx) => `
    <div class="repeater-item">
      <div class="form-grid">
        <div class="field-group">
          <label class="field-label">Step Title</label>
          <input class="cms-input" data-bind="portfolio.process.steps.${idx}.title" value="${esc(st.title)}">
        </div>
        <div class="field-group">
          <label class="field-label">Bootstrap Icon Class</label>
          <input class="cms-input" data-bind="portfolio.process.steps.${idx}.icon" value="${esc(st.icon)}">
        </div>
        <div class="field-group col-span-2">
          <label class="field-label">Description</label>
          <textarea class="cms-textarea" style="min-height:66px;" data-bind="portfolio.process.steps.${idx}.description">${esc(st.description)}</textarea>
        </div>
      </div>
    </div>
  `).join('');

  return `
    <div class="cms-card">
      <div class="cms-card-header">
        <div>
          <h3 class="cms-card-title"><i class="bi bi-grid-3x3-gap-fill" style="color:var(--cms-primary);"></i> Portfolio Projects (${p.projects.length})</h3>
          <p class="cms-card-desc">Add, edit, reorder, or feature portfolio case studies on both your Home page and Portfolio page.</p>
        </div>
        <button class="btn-cms btn-cms-primary" onclick="openProjectModal(-1)"><i class="bi bi-plus-lg"></i> Add Project</button>
      </div>
      <div class="repeater-list">${projectsHtml || '<p style="color:var(--cms-muted);">No projects yet. Click "Add Project" to create one.</p>'}</div>
    </div>

    <div class="cms-card">
      <div class="cms-card-header">
        <div>
          <h3 class="cms-card-title"><i class="bi bi-diagram-3-fill" style="color:var(--cms-accent);"></i> Portfolio Hero &amp; 4-Step Process</h3>
        </div>
      </div>
      <div class="form-grid" style="margin-bottom:1.25rem;">
        <div class="field-group">
          <label class="field-label">Page Hero Title</label>
          <input class="cms-input" data-bind="portfolio.heroTitle" value="${esc(p.heroTitle)}">
        </div>
        <div class="field-group">
          <label class="field-label">Process Heading</label>
          <input class="cms-input" data-bind="portfolio.process.heading" value="${esc(p.process.heading)}">
        </div>
        <div class="field-group col-span-2">
          <label class="field-label">Page Hero Subtitle</label>
          <textarea class="cms-textarea" style="min-height:68px;" data-bind="portfolio.heroSubtitle">${esc(p.heroSubtitle)}</textarea>
        </div>
      </div>
      <div class="repeater-list">${stepsHtml}</div>
    </div>
  `;
}

function openProjectModal(index) {
  state.editingProjectIndex = index;
  const isNew = index < 0;
  const proj = isNew ? {
    id: 'project-' + Date.now(),
    title: '',
    category: 'teacher-pd',
    categoryLabel: 'Teacher Training',
    audience: '',
    description: '',
    image: 'image/portfolio/teacher-pd.jpg',
    lightboxTitle: '',
    lightboxCaption: '',
    tags: [],
    caseStudyUrl: 'portfolio/teacher-pd.html',
    featuredOnHome: true,
  } : { ...state.data.portfolio.projects[index] };

  document.getElementById('projectModalTitle').textContent = isNew ? 'Add New Portfolio Project' : 'Edit Portfolio Project';
  document.getElementById('projectModalBody').innerHTML = `
    <div class="form-grid">
      <div class="field-group col-span-2">
        <label class="field-label">Project Title *</label>
        <input id="pm_title" class="cms-input" value="${esc(proj.title)}" placeholder="e.g. Teacher Professional Development">
      </div>
      <div class="field-group">
        <label class="field-label">Category Filter Slug</label>
        <select id="pm_category" class="cms-select">
          <option value="teacher-pd" ${proj.category === 'teacher-pd' ? 'selected' : ''}>Teacher PD (teacher-pd)</option>
          <option value="corporate" ${proj.category === 'corporate' ? 'selected' : ''}>Corporate Learning (corporate)</option>
          <option value="publishing" ${proj.category === 'publishing' ? 'selected' : ''}>Educational Publishing (publishing)</option>
          <option value="curriculum" ${proj.category === 'curriculum' ? 'selected' : ''}>Curriculum Design (curriculum)</option>
          <option value="elearning" ${proj.category === 'elearning' ? 'selected' : ''}>Digital / eLearning (elearning)</option>
        </select>
      </div>
      <div class="field-group">
        <label class="field-label">Display Category Badge</label>
        <input id="pm_categoryLabel" class="cms-input" value="${esc(proj.categoryLabel)}" placeholder="e.g. Corporate Learning">
      </div>
      <div class="field-group">
        <label class="field-label">Target Audience</label>
        <input id="pm_audience" class="cms-input" value="${esc(proj.audience)}" placeholder="e.g. K–12 Educators & School Leaders">
      </div>
      <div class="field-group">
        <label class="field-label">Case Study URL</label>
        <input id="pm_caseStudyUrl" class="cms-input" value="${esc(proj.caseStudyUrl)}" placeholder="portfolio/teacher-pd.html">
      </div>
      <div class="field-group col-span-2">
        <label class="field-label">Cover Image</label>
        <div class="image-field-row">
          <img id="pm_imgPreview" src="../${esc(proj.image)}" class="image-field-preview" onerror="this.src='../image/portfolio/teacher-pd.jpg'">
          <input id="pm_image" class="cms-input" value="${esc(proj.image)}" oninput="document.getElementById('pm_imgPreview').src='../'+this.value">
          <button type="button" class="btn-cms btn-cms-secondary" onclick="openMediaPickerCustom((path)=>{document.getElementById('pm_image').value=path;document.getElementById('pm_imgPreview').src='../'+path;})">
            <i class="bi bi-images"></i> Choose
          </button>
        </div>
      </div>
      <div class="field-group col-span-2">
        <label class="field-label">Short Description</label>
        <textarea id="pm_description" class="cms-textarea">${esc(proj.description)}</textarea>
      </div>
      <div class="field-group col-span-2">
        <label class="field-label">Tags (comma-separated)</label>
        <input id="pm_tags" class="cms-input" value="${esc((proj.tags || []).join(', '))}" placeholder="ADDIE, Adult Learning, Onboarding">
      </div>
      <div class="field-group col-span-2">
        <label class="field-label">Lightbox Preview Caption</label>
        <input id="pm_lightboxCaption" class="cms-input" value="${esc(proj.lightboxCaption || '')}">
      </div>
      <div class="field-group col-span-2">
        <label style="display:flex;align-items:center;gap:0.5rem;font-size:0.9rem;font-weight:600;cursor:pointer;">
          <input type="checkbox" id="pm_featured" ${proj.featuredOnHome ? 'checked' : ''}> Feature this project on the Home Page
        </label>
      </div>
    </div>
  `;
  document.getElementById('projectModal').classList.add('open');
}

function closeProjectModal() {
  document.getElementById('projectModal').classList.remove('open');
}

function saveProjectModal() {
  const title = document.getElementById('pm_title').value.trim();
  if (!title) {
    toast('Project title is required.', 'error');
    return;
  }
  const updated = {
    id: state.editingProjectIndex >= 0 ? state.data.portfolio.projects[state.editingProjectIndex].id : 'proj-' + Date.now(),
    title,
    category: document.getElementById('pm_category').value,
    categoryLabel: document.getElementById('pm_categoryLabel').value.trim() || 'Learning Design',
    audience: document.getElementById('pm_audience').value.trim(),
    description: document.getElementById('pm_description').value.trim(),
    image: document.getElementById('pm_image').value.trim(),
    lightboxTitle: title,
    lightboxCaption: document.getElementById('pm_lightboxCaption').value.trim(),
    tags: document.getElementById('pm_tags').value.split(',').map(s => s.trim()).filter(Boolean),
    caseStudyUrl: document.getElementById('pm_caseStudyUrl').value.trim() || 'portfolio.html',
    featuredOnHome: document.getElementById('pm_featured').checked,
  };

  if (state.editingProjectIndex >= 0) {
    state.data.portfolio.projects[state.editingProjectIndex] = updated;
  } else {
    state.data.portfolio.projects.push(updated);
  }
  closeProjectModal();
  markDirty(true);
  updateNavBadges();
  renderCurrentTab();
  toast('Project updated. Click "Save & Publish" to go live.', 'info');
}

// ── 5. TESTIMONIALS TAB ─────────────────────────────────────────────────
function renderTestimonialsTab() {
  const t = state.data.testimonials;
  const itemsHtml = (t.items || []).map((item, idx) => `
    <div class="repeater-item">
      <div class="repeater-item-header">
        <div class="repeater-item-title">
          <span style="width:30px;height:30px;border-radius:50%;background:var(--cms-grad);color:#fff;display:inline-flex;align-items:center;justify-content:center;font-size:0.75rem;">${esc(item.initials || getInitials(item.author))}</span>
          <span>${esc(item.author || 'New Reviewer')}</span>
          ${item.visible === false ? '<span class="tag-pill" style="background:#fee2e2;color:#991b1b;">Hidden</span>' : ''}
        </div>
        <div class="repeater-actions">
          <button class="btn-cms btn-cms-secondary btn-cms-icon" title="Move Up" onclick="moveItem(state.data.testimonials.items, ${idx}, -1)" ${idx === 0 ? 'disabled' : ''}><i class="bi bi-arrow-up"></i></button>
          <button class="btn-cms btn-cms-secondary btn-cms-icon" title="Move Down" onclick="moveItem(state.data.testimonials.items, ${idx}, 1)" ${idx === t.items.length - 1 ? 'disabled' : ''}><i class="bi bi-arrow-down"></i></button>
          <button class="btn-cms btn-cms-danger btn-cms-icon" title="Delete" onclick="deleteItem(state.data.testimonials.items, ${idx}, 'testimonial')"><i class="bi bi-trash"></i></button>
        </div>
      </div>
      <div class="form-grid-3">
        <div class="field-group">
          <label class="field-label">Author Name</label>
          <input class="cms-input" data-bind="testimonials.items.${idx}.author" value="${esc(item.author)}">
        </div>
        <div class="field-group">
          <label class="field-label">Role / Organization</label>
          <input class="cms-input" data-bind="testimonials.items.${idx}.role" value="${esc(item.role)}">
        </div>
        <div class="field-group">
          <label class="field-label">Initials &amp; Star Rating</label>
          <div style="display:flex;gap:0.5rem;">
            <input class="cms-input" style="max-width:76px;" data-bind="testimonials.items.${idx}.initials" value="${esc(item.initials)}" placeholder="PV">
            <select class="cms-select" data-bind="testimonials.items.${idx}.rating" data-bind-mode="number">
              ${[5,4,3,2,1].map(n => `<option value="${n}" ${(item.rating || 5) === n ? 'selected' : ''}>${n} Stars</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="field-group col-span-3">
          <label class="field-label">Testimonial Quote</label>
          <textarea class="cms-textarea" data-bind="testimonials.items.${idx}.quote">${esc(item.quote)}</textarea>
        </div>
        <div class="field-group col-span-3">
          <label style="display:flex;align-items:center;gap:0.45rem;font-size:0.84rem;font-weight:600;cursor:pointer;">
            <input type="checkbox" data-bind="testimonials.items.${idx}.visible" ${item.visible !== false ? 'checked' : ''}> Visible on Home &amp; About pages
          </label>
        </div>
      </div>
    </div>
  `).join('');

  return `
    <div class="cms-card">
      <div class="cms-card-header">
        <div>
          <h3 class="cms-card-title"><i class="bi bi-chat-quote-fill" style="color:#10b981;"></i> Testimonials Section</h3>
          <p class="cms-card-desc">Automatically syncs across both the Home page and About page.</p>
        </div>
        <button class="btn-cms btn-cms-primary" onclick="addTestimonial()"><i class="bi bi-plus-lg"></i> Add Testimonial</button>
      </div>
      <div class="form-grid" style="margin-bottom:1.25rem;">
        <div class="field-group">
          <label class="field-label">Section Heading</label>
          <input class="cms-input" data-bind="testimonials.heading" value="${esc(t.heading)}">
        </div>
        <div class="field-group">
          <label class="field-label">Section Subtitle</label>
          <input class="cms-input" data-bind="testimonials.subtitle" value="${esc(t.subtitle)}">
        </div>
      </div>
      <div class="repeater-list">${itemsHtml}</div>
    </div>
  `;
}

function addTestimonial() {
  state.data.testimonials.items.push({
    id: 't' + Date.now(),
    author: 'New Client Name',
    role: 'Title · Organization',
    initials: 'NC',
    rating: 5,
    quote: 'Write the endorsement or peer review here...',
    visible: true,
  });
  markDirty(true);
  updateNavBadges();
  renderCurrentTab();
}

// ── 6. ABOUT & STORY TAB ────────────────────────────────────────────────
function renderAboutTab() {
  const a = state.data.about;
  const credsHtml = (a.credentials || []).map((c, idx) => `
    <div class="repeater-item">
      <div class="repeater-item-header">
        <div class="repeater-item-title">${esc(c.title || 'Credential')}</div>
        <div class="repeater-actions">
          <button class="btn-cms btn-cms-secondary btn-cms-icon" onclick="moveItem(state.data.about.credentials, ${idx}, -1)" ${idx === 0 ? 'disabled' : ''}><i class="bi bi-arrow-up"></i></button>
          <button class="btn-cms btn-cms-secondary btn-cms-icon" onclick="moveItem(state.data.about.credentials, ${idx}, 1)" ${idx === a.credentials.length - 1 ? 'disabled' : ''}><i class="bi bi-arrow-down"></i></button>
          <button class="btn-cms btn-cms-danger btn-cms-icon" onclick="deleteItem(state.data.about.credentials, ${idx}, 'credential')"><i class="bi bi-trash"></i></button>
        </div>
      </div>
      <div class="form-grid-3">
        <div class="field-group">
          <label class="field-label">Meta Label</label>
          <input class="cms-input" data-bind="about.credentials.${idx}.meta" value="${esc(c.meta)}">
        </div>
        <div class="field-group">
          <label class="field-label">Title</label>
          <input class="cms-input" data-bind="about.credentials.${idx}.title" value="${esc(c.title)}">
        </div>
        <div class="field-group">
          <label class="field-label">Icon Class</label>
          <input class="cms-input" data-bind="about.credentials.${idx}.icon" value="${esc(c.icon)}">
        </div>
        <div class="field-group col-span-3">
          <label class="field-label">Description</label>
          <textarea class="cms-textarea" style="min-height:66px;" data-bind="about.credentials.${idx}.description">${esc(c.description)}</textarea>
        </div>
      </div>
    </div>
  `).join('');

  const valuesHtml = (a.values || []).map((v, idx) => `
    <div class="repeater-item">
      <div class="form-grid">
        <div class="field-group">
          <label class="field-label">Value Title</label>
          <input class="cms-input" data-bind="about.values.${idx}.title" value="${esc(v.title)}">
        </div>
        <div class="field-group">
          <label class="field-label">Icon Class</label>
          <input class="cms-input" data-bind="about.values.${idx}.icon" value="${esc(v.icon)}">
        </div>
        <div class="field-group col-span-2">
          <label class="field-label">Description</label>
          <textarea class="cms-textarea" style="min-height:66px;" data-bind="about.values.${idx}.description">${esc(v.description)}</textarea>
        </div>
      </div>
    </div>
  `).join('');

  return `
    <div class="cms-card">
      <div class="cms-card-header">
        <div><h3 class="cms-card-title"><i class="bi bi-person-badge-fill" style="color:var(--cms-primary);"></i> About Hero &amp; Biography</h3></div>
      </div>
      <div class="form-grid">
        <div class="field-group">
          <label class="field-label">Page Hero Title</label>
          <input class="cms-input" data-bind="about.heroTitle" value="${esc(a.heroTitle)}">
        </div>
        <div class="field-group">
          <label class="field-label">Page Hero Subtitle</label>
          <input class="cms-input" data-bind="about.heroSubtitle" value="${esc(a.heroSubtitle)}">
        </div>
        <div class="col-span-2">
          ${imagePickerField('About Profile Photo', 'about.profileImage', a.profileImage)}
        </div>
        <div class="field-group col-span-2">
          <label class="field-label">Pullquote</label>
          <input class="cms-input" data-bind="about.pullquote" value="${esc(a.pullquote)}">
        </div>
        <div class="field-group col-span-2">
          <label class="field-label">Full Biography Paragraphs (one paragraph per line)</label>
          <textarea class="cms-textarea" style="min-height:180px;" data-bind="about.bioParagraphs" data-bind-mode="lines">${esc((a.bioParagraphs || []).join('\n'))}</textarea>
        </div>
      </div>
    </div>

    <div class="cms-card">
      <div class="cms-card-header">
        <div><h3 class="cms-card-title"><i class="bi bi-mortarboard-fill" style="color:var(--cms-accent);"></i> Credentials &amp; Education Timeline</h3></div>
        <button class="btn-cms btn-cms-primary btn-cms-sm" onclick="addCredential()"><i class="bi bi-plus-lg"></i> Add Credential</button>
      </div>
      <div class="repeater-list">${credsHtml}</div>
    </div>

    <div class="cms-card">
      <div class="cms-card-header">
        <div><h3 class="cms-card-title"><i class="bi bi-heart-fill" style="color:#ec4899;"></i> Values &amp; Approach</h3></div>
      </div>
      <div class="repeater-list">${valuesHtml}</div>
    </div>
  `;
}

function addCredential() {
  state.data.about.credentials.push({
    icon: 'bi-award-fill',
    meta: 'Qualification',
    title: 'New Credential',
    description: 'Describe this qualification or leadership milestone.',
  });
  markDirty(true);
  renderCurrentTab();
}

// ── 7. EXPERTISE TAB ────────────────────────────────────────────────────
function renderExpertiseTab() {
  const ex = state.data.expertise;
  const areasHtml = (ex.areas || []).map((ar, idx) => `
    <div class="repeater-item">
      <div class="repeater-item-header">
        <div class="repeater-item-title">${esc(ar.title)}</div>
        <div class="repeater-actions">
          <button class="btn-cms btn-cms-secondary btn-cms-icon" onclick="moveItem(state.data.expertise.areas, ${idx}, -1)" ${idx === 0 ? 'disabled' : ''}><i class="bi bi-arrow-up"></i></button>
          <button class="btn-cms btn-cms-secondary btn-cms-icon" onclick="moveItem(state.data.expertise.areas, ${idx}, 1)" ${idx === ex.areas.length - 1 ? 'disabled' : ''}><i class="bi bi-arrow-down"></i></button>
          <button class="btn-cms btn-cms-danger btn-cms-icon" onclick="deleteItem(state.data.expertise.areas, ${idx}, 'expertise area')"><i class="bi bi-trash"></i></button>
        </div>
      </div>
      <div class="form-grid">
        <div class="field-group">
          <label class="field-label">Title</label>
          <input class="cms-input" data-bind="expertise.areas.${idx}.title" value="${esc(ar.title)}">
        </div>
        <div class="field-group">
          <label class="field-label">Bootstrap Icon</label>
          <input class="cms-input" data-bind="expertise.areas.${idx}.icon" value="${esc(ar.icon)}">
        </div>
        <div class="field-group col-span-2">
          <label class="field-label">Description</label>
          <input class="cms-input" data-bind="expertise.areas.${idx}.description" value="${esc(ar.description)}">
        </div>
        <div class="field-group col-span-2">
          <label class="field-label">Bullet Points (one per line)</label>
          <textarea class="cms-textarea" style="min-height:95px;" data-bind="expertise.areas.${idx}.bullets" data-bind-mode="lines">${esc((ar.bullets || []).join('\n'))}</textarea>
        </div>
      </div>
    </div>
  `).join('');

  return `
    <div class="cms-card">
      <div class="cms-card-header">
        <div><h3 class="cms-card-title"><i class="bi bi-award-fill" style="color:var(--cms-primary);"></i> Expertise Hero &amp; Toolkit</h3></div>
      </div>
      <div class="form-grid">
        <div class="field-group">
          <label class="field-label">Hero Badge</label>
          <input class="cms-input" data-bind="expertise.heroBadge" value="${esc(ex.heroBadge)}">
        </div>
        <div class="field-group">
          <label class="field-label">Hero Title</label>
          <input class="cms-input" data-bind="expertise.heroTitle" value="${esc(ex.heroTitle)}">
        </div>
        <div class="field-group col-span-2">
          <label class="field-label">Hero Subtitle</label>
          <textarea class="cms-textarea" style="min-height:66px;" data-bind="expertise.heroSubtitle">${esc(ex.heroSubtitle)}</textarea>
        </div>
        <div class="field-group">
          <label class="field-label">Software &amp; Platforms (comma-separated)</label>
          <textarea class="cms-textarea" style="min-height:76px;" data-bind="expertise.softwareTools" data-bind-mode="csv">${esc((ex.softwareTools || []).join(', '))}</textarea>
        </div>
        <div class="field-group">
          <label class="field-label">Design Frameworks (comma-separated)</label>
          <textarea class="cms-textarea" style="min-height:76px;" data-bind="expertise.frameworks" data-bind-mode="csv">${esc((ex.frameworks || []).join(', '))}</textarea>
        </div>
        <div class="field-group col-span-2">
          <label class="field-label">Philosophy Quote</label>
          <input class="cms-input" data-bind="expertise.philosophyQuote" value="${esc(ex.philosophyQuote)}">
        </div>
      </div>
    </div>

    <div class="cms-card">
      <div class="cms-card-header">
        <div><h3 class="cms-card-title"><i class="bi bi-grid-fill" style="color:var(--cms-accent);"></i> Core Expertise Areas (${ex.areas.length})</h3></div>
        <button class="btn-cms btn-cms-primary btn-cms-sm" onclick="addExpertiseArea()"><i class="bi bi-plus-lg"></i> Add Area</button>
      </div>
      <div class="repeater-list">${areasHtml}</div>
    </div>
  `;
}

function addExpertiseArea() {
  state.data.expertise.areas.push({
    icon: 'bi-star-fill',
    title: 'New Expertise Domain',
    description: 'Brief summary of this capability.',
    bullets: ['Key skill 1', 'Key skill 2'],
  });
  markDirty(true);
  renderCurrentTab();
}

// ── 8. RESUME & CV TAB ──────────────────────────────────────────────────
function renderResumeTab() {
  const r = state.data.resume;
  const expHtml = (r.experience || []).map((ex, idx) => `
    <div class="repeater-item">
      <div class="repeater-item-header">
        <div class="repeater-item-title">${esc(ex.role || 'Experience Role')}</div>
        <div class="repeater-actions">
          <button class="btn-cms btn-cms-secondary btn-cms-icon" onclick="moveItem(state.data.resume.experience, ${idx}, -1)" ${idx === 0 ? 'disabled' : ''}><i class="bi bi-arrow-up"></i></button>
          <button class="btn-cms btn-cms-secondary btn-cms-icon" onclick="moveItem(state.data.resume.experience, ${idx}, 1)" ${idx === r.experience.length - 1 ? 'disabled' : ''}><i class="bi bi-arrow-down"></i></button>
          <button class="btn-cms btn-cms-danger btn-cms-icon" onclick="deleteItem(state.data.resume.experience, ${idx}, 'experience item')"><i class="bi bi-trash"></i></button>
        </div>
      </div>
      <div class="form-grid">
        <div class="field-group">
          <label class="field-label">Role / Title</label>
          <input class="cms-input" data-bind="resume.experience.${idx}.role" value="${esc(ex.role)}">
        </div>
        <div class="field-group">
          <label class="field-label">Period / Badge</label>
          <input class="cms-input" data-bind="resume.experience.${idx}.period" value="${esc(ex.period)}">
        </div>
        <div class="field-group col-span-2">
          <label class="field-label">Organization / Location</label>
          <input class="cms-input" data-bind="resume.experience.${idx}.organization" value="${esc(ex.organization)}">
        </div>
        <div class="field-group col-span-2">
          <label class="field-label">Achievements / Bullets (one per line)</label>
          <textarea class="cms-textarea" data-bind="resume.experience.${idx}.bullets" data-bind-mode="lines">${esc((ex.bullets || []).join('\n'))}</textarea>
        </div>
      </div>
    </div>
  `).join('');

  const eduHtml = (r.education || []).map((ed, idx) => `
    <div class="repeater-item">
      <div class="form-grid">
        <div class="field-group">
          <label class="field-label">Degree / Certification</label>
          <input class="cms-input" data-bind="resume.education.${idx}.degree" value="${esc(ed.degree)}">
        </div>
        <div class="field-group">
          <label class="field-label">Focus / Institution</label>
          <div style="display:flex;gap:0.4rem;">
            <input class="cms-input" data-bind="resume.education.${idx}.institution" value="${esc(ed.institution)}">
            <button class="btn-cms btn-cms-danger btn-cms-icon" onclick="deleteItem(state.data.resume.education, ${idx}, 'education item')"><i class="bi bi-trash"></i></button>
          </div>
        </div>
      </div>
    </div>
  `).join('');

  return `
    <div class="cms-card">
      <div class="cms-card-header">
        <div>
          <h3 class="cms-card-title"><i class="bi bi-file-earmark-pdf-fill" style="color:#dc2626;"></i> Resume PDF Upload</h3>
          <p class="cms-card-desc">Replace the downloadable <code>resume.pdf</code> file on your live Hostinger site in one click.</p>
        </div>
        <label class="btn-cms btn-cms-primary" style="cursor:pointer;">
          <i class="bi bi-cloud-arrow-up-fill"></i> Upload New PDF
          <input type="file" accept="application/pdf" style="display:none;" onchange="handleResumeUpload(this)">
        </label>
      </div>
      <div class="form-grid">
        <div>
          <div class="field-label">Current PDF on Server</div>
          <div style="margin-top:0.3rem;font-size:0.88rem;">
            ${state.resumeInfo?.exists
              ? `<a href="../resume.pdf" target="_blank" style="font-weight:600;color:var(--cms-primary);">resume.pdf</a> (${formatBytes(state.resumeInfo.size)} · Updated ${formatDate(state.resumeInfo.modified)})`
              : '<span style="color:var(--cms-muted);">No resume.pdf detected</span>'}
          </div>
        </div>
        <div class="field-group">
          <label class="field-label">Updated Label (shown below download button)</label>
          <input class="cms-input" data-bind="global.resumeUpdatedLabel" value="${esc(state.data.global.resumeUpdatedLabel)}">
        </div>
        <div class="field-group col-span-2">
          <label class="field-label">Google Docs / PDF Preview Embed URL</label>
          <input class="cms-input" data-bind="resume.embedUrl" value="${esc(r.embedUrl)}">
        </div>
      </div>
    </div>

    <div class="cms-card">
      <div class="cms-card-header">
        <div><h3 class="cms-card-title"><i class="bi bi-file-text-fill" style="color:var(--cms-primary);"></i> Executive Summary &amp; Competencies</h3></div>
      </div>
      <div class="form-grid">
        <div class="field-group col-span-2">
          <label class="field-label">Executive Summary</label>
          <textarea class="cms-textarea" style="min-height:110px;" data-bind="resume.summary">${esc(r.summary)}</textarea>
        </div>
        <div class="field-group col-span-2">
          <label class="field-label">Core Competencies (comma-separated)</label>
          <textarea class="cms-textarea" style="min-height:70px;" data-bind="resume.competencies" data-bind-mode="csv">${esc((r.competencies || []).join(', '))}</textarea>
        </div>
      </div>
    </div>

    <div class="cms-card">
      <div class="cms-card-header">
        <div><h3 class="cms-card-title"><i class="bi bi-briefcase-fill" style="color:var(--cms-accent);"></i> Professional Experience</h3></div>
        <button class="btn-cms btn-cms-primary btn-cms-sm" onclick="addExperience()"><i class="bi bi-plus-lg"></i> Add Role</button>
      </div>
      <div class="repeater-list">${expHtml}</div>
    </div>

    <div class="cms-card">
      <div class="cms-card-header">
        <div><h3 class="cms-card-title"><i class="bi bi-mortarboard-fill" style="color:#10b981;"></i> Education &amp; Credentials</h3></div>
        <button class="btn-cms btn-cms-primary btn-cms-sm" onclick="addEducation()"><i class="bi bi-plus-lg"></i> Add Credential</button>
      </div>
      <div class="repeater-list">${eduHtml}</div>
    </div>
  `;
}

function addExperience() {
  state.data.resume.experience.push({
    role: 'New Role Title',
    period: '2024 – Present',
    organization: 'Organization Name',
    bullets: ['Key responsibility or outcome'],
  });
  markDirty(true);
  renderCurrentTab();
}

function addEducation() {
  state.data.resume.education.push({
    degree: 'New Degree / Certification',
    institution: 'Institution or Specialization',
  });
  markDirty(true);
  renderCurrentTab();
}

async function handleResumeUpload(input) {
  const file = input.files?.[0];
  if (!file) return;
  const fd = new FormData();
  fd.append('file', file);
  fd.append('target', 'resume');
  try {
    toast('Uploading resume PDF...', 'info');
    await api('upload_media', { method: 'POST', body: fd });
    await loadMedia();
    renderCurrentTab();
    toast('Resume PDF replaced on live site!', 'success');
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    input.value = '';
  }
}

// ── 9. CONTACT & FAQS TAB ───────────────────────────────────────────────
function renderContactTab() {
  const c = state.data.contact;
  const faqsHtml = (c.faqs || []).map((f, idx) => `
    <div class="repeater-item">
      <div class="repeater-item-header">
        <div class="repeater-item-title">FAQ #${idx + 1}</div>
        <div class="repeater-actions">
          <button class="btn-cms btn-cms-secondary btn-cms-icon" onclick="moveItem(state.data.contact.faqs, ${idx}, -1)" ${idx === 0 ? 'disabled' : ''}><i class="bi bi-arrow-up"></i></button>
          <button class="btn-cms btn-cms-secondary btn-cms-icon" onclick="moveItem(state.data.contact.faqs, ${idx}, 1)" ${idx === c.faqs.length - 1 ? 'disabled' : ''}><i class="bi bi-arrow-down"></i></button>
          <button class="btn-cms btn-cms-danger btn-cms-icon" onclick="deleteItem(state.data.contact.faqs, ${idx}, 'FAQ')"><i class="bi bi-trash"></i></button>
        </div>
      </div>
      <div class="field-group" style="margin-bottom:0.75rem;">
        <label class="field-label">Question</label>
        <input class="cms-input" data-bind="contact.faqs.${idx}.question" value="${esc(f.question)}">
      </div>
      <div class="field-group">
        <label class="field-label">Answer</label>
        <textarea class="cms-textarea" data-bind="contact.faqs.${idx}.answer">${esc(f.answer)}</textarea>
      </div>
    </div>
  `).join('');

  return `
    <div class="cms-card">
      <div class="cms-card-header">
        <div><h3 class="cms-card-title"><i class="bi bi-envelope-paper-fill" style="color:var(--cms-primary);"></i> Contact Page Copy &amp; Form Topics</h3></div>
      </div>
      <div class="form-grid">
        <div class="field-group">
          <label class="field-label">Page Hero Title</label>
          <input class="cms-input" data-bind="contact.heroTitle" value="${esc(c.heroTitle)}">
        </div>
        <div class="field-group">
          <label class="field-label">Connect Heading</label>
          <input class="cms-input" data-bind="contact.connectHeading" value="${esc(c.connectHeading)}">
        </div>
        <div class="field-group col-span-2">
          <label class="field-label">Page Hero Subtitle</label>
          <textarea class="cms-textarea" style="min-height:66px;" data-bind="contact.heroSubtitle">${esc(c.heroSubtitle)}</textarea>
        </div>
        <div class="field-group col-span-2">
          <label class="field-label">Inquiry Dropdown Options (one per line)</label>
          <textarea class="cms-textarea" style="min-height:110px;" data-bind="contact.inquiryTopics" data-bind-mode="lines">${esc((c.inquiryTopics || []).join('\n'))}</textarea>
        </div>
      </div>
    </div>

    <div class="cms-card">
      <div class="cms-card-header">
        <div><h3 class="cms-card-title"><i class="bi bi-question-circle-fill" style="color:var(--cms-accent);"></i> Frequently Asked Questions (${c.faqs.length})</h3></div>
        <button class="btn-cms btn-cms-primary btn-cms-sm" onclick="addFaq()"><i class="bi bi-plus-lg"></i> Add FAQ</button>
      </div>
      <div class="repeater-list">${faqsHtml}</div>
    </div>
  `;
}

function addFaq() {
  state.data.contact.faqs.push({
    question: 'New frequently asked question?',
    answer: 'Write a clear, helpful answer here.',
  });
  markDirty(true);
  renderCurrentTab();
}

// ── 10. MEDIA LIBRARY TAB ───────────────────────────────────────────────
function renderMediaTab() {
  const tiles = state.media.map(m => `
    <div class="media-tile">
      <img src="../${esc(m.path)}" class="media-tile-img" loading="lazy" alt="${esc(m.name)}">
      <div class="media-tile-body">
        <div class="media-tile-name" title="${esc(m.path)}">${esc(m.name)}</div>
        <div class="media-tile-meta">${esc(m.folder)} · ${formatBytes(m.size)}</div>
        <div style="display:flex;gap:0.35rem;">
          <button class="btn-cms btn-cms-secondary btn-cms-sm" style="flex:1;" onclick="copyPath('${esc(m.path)}')"><i class="bi bi-clipboard"></i> Copy</button>
          ${m.deletable ? `<button class="btn-cms btn-cms-danger btn-cms-icon" title="Delete" onclick="deleteMediaFile('${esc(m.path)}')"><i class="bi bi-trash"></i></button>` : ''}
        </div>
      </div>
    </div>
  `).join('');

  return `
    <div class="cms-card">
      <div class="cms-card-header">
        <div>
          <h3 class="cms-card-title"><i class="bi bi-cloud-arrow-up-fill" style="color:var(--cms-primary);"></i> Upload Images</h3>
          <p class="cms-card-desc">Uploaded filenames are automatically cleaned to web-safe lowercase kebab-case for Hostinger.</p>
        </div>
        <select id="uploadTargetFolder" class="cms-select" style="max-width:220px;">
          <option value="uploads">Save to image/uploads/</option>
          <option value="portfolio">Save to image/portfolio/</option>
        </select>
      </div>
      <label class="media-upload-zone" style="display:block;">
        <i class="bi bi-images" style="font-size:2rem;color:var(--cms-primary);display:block;margin-bottom:0.5rem;"></i>
        <strong>Click to upload an image</strong>
        <p style="margin:0.25rem 0 0;font-size:0.82rem;color:var(--cms-muted);">JPG, PNG, WebP, or GIF · Max 8 MB</p>
        <input type="file" accept="image/*" style="display:none;" onchange="handleMediaUpload(this)">
      </label>
    </div>

    <div class="cms-card">
      <div class="cms-card-header">
        <div><h3 class="cms-card-title"><i class="bi bi-collection-fill" style="color:var(--cms-accent);"></i> All Site Images (${state.media.length})</h3></div>
      </div>
      <div class="media-grid">${tiles}</div>
    </div>
  `;
}

async function handleMediaUpload(input) {
  const file = input.files?.[0];
  if (!file) return;
  const target = document.getElementById('uploadTargetFolder')?.value || 'uploads';
  const fd = new FormData();
  fd.append('file', file);
  fd.append('target', target);
  try {
    toast('Uploading image...', 'info');
    const res = await api('upload_media', { method: 'POST', body: fd });
    await loadMedia();
    renderCurrentTab();
    toast(`Uploaded: ${res.path}`, 'success');
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    input.value = '';
  }
}

async function deleteMediaFile(path) {
  if (!confirm(`Delete ${path} permanently?`)) return;
  try {
    await api('delete_media', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    });
    await loadMedia();
    renderCurrentTab();
    toast('Image deleted.', 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
}

function copyPath(path) {
  navigator.clipboard?.writeText(path);
  toast(`Copied path: ${path}`, 'success');
}

// ── Media Picker Modal ──────────────────────────────────────────────────
function openMediaPicker(bindPath, previewId) {
  state.pickerCallback = (selectedPath) => {
    setByPath(state.data, bindPath, selectedPath);
    const input = document.querySelector(`[data-bind="${bindPath}"]`);
    if (input) input.value = selectedPath;
    const prev = document.getElementById(previewId);
    if (prev) prev.src = '../' + selectedPath;
    markDirty(true);
  };
  document.getElementById('pickerSearchInput').value = '';
  renderMediaPickerGrid();
  document.getElementById('mediaPickerModal').classList.add('open');
}

function openMediaPickerCustom(cb) {
  state.pickerCallback = cb;
  document.getElementById('pickerSearchInput').value = '';
  renderMediaPickerGrid();
  document.getElementById('mediaPickerModal').classList.add('open');
}

function closeMediaPicker() {
  document.getElementById('mediaPickerModal').classList.remove('open');
}

function renderMediaPickerGrid() {
  const q = (document.getElementById('pickerSearchInput')?.value || '').toLowerCase();
  const filtered = state.media.filter(m => m.path.toLowerCase().includes(q));
  document.getElementById('mediaPickerGrid').innerHTML = filtered.map(m => `
    <div class="media-tile" style="cursor:pointer;" onclick="selectPickedImage('${esc(m.path)}')">
      <img src="../${esc(m.path)}" class="media-tile-img" loading="lazy" alt="${esc(m.name)}">
      <div class="media-tile-body">
        <div class="media-tile-name">${esc(m.name)}</div>
        <div class="media-tile-meta">${esc(m.folder)}</div>
      </div>
    </div>
  `).join('') || '<p style="color:var(--cms-muted);">No matching images found.</p>';
}

function selectPickedImage(path) {
  if (state.pickerCallback) state.pickerCallback(path);
  closeMediaPicker();
  toast(`Selected: ${path}`, 'info');
}

async function handlePickerUpload(input) {
  const file = input.files?.[0];
  if (!file) return;
  const fd = new FormData();
  fd.append('file', file);
  fd.append('target', 'uploads');
  try {
    toast('Uploading image...', 'info');
    const res = await api('upload_media', { method: 'POST', body: fd });
    await loadMedia();
    selectPickedImage(res.path);
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    input.value = '';
  }
}

// ── 11. SEO, BACKUPS & SECURITY TAB ─────────────────────────────────────
function renderSettingsTab() {
  const seo = state.data.seo || {};
  const pages = ['home', 'portfolio', 'expertise', 'about', 'resume', 'contact'];
  const seoHtml = pages.map(p => `
    <div class="repeater-item">
      <div class="repeater-item-title" style="text-transform:capitalize;margin-bottom:0.65rem;">${p} Page SEO</div>
      <div class="form-grid">
        <div class="field-group">
          <label class="field-label">Page Title (&lt;title&gt;)</label>
          <input class="cms-input" data-bind="seo.${p}.title" value="${esc(seo[p]?.title || '')}">
        </div>
        <div class="field-group">
          <label class="field-label">Meta Description</label>
          <input class="cms-input" data-bind="seo.${p}.description" value="${esc(seo[p]?.description || '')}">
        </div>
      </div>
    </div>
  `).join('');

  const backupsHtml = state.backups.length
    ? state.backups.map(b => `
      <div style="display:flex;align-items:center;justify-content:space-between;padding:0.7rem 0.9rem;border:1px solid var(--cms-border);border-radius:8px;background:var(--cms-surface-alt);">
        <div>
          <div style="font-size:0.86rem;font-weight:600;">${esc(b.name)}</div>
          <div style="font-size:0.76rem;color:var(--cms-muted);">${formatDate(b.modified)} · ${formatBytes(b.size)}</div>
        </div>
        <button class="btn-cms btn-cms-secondary btn-cms-sm" onclick="restoreBackup('${esc(b.name)}')"><i class="bi bi-arrow-counterclockwise"></i> Restore</button>
      </div>
    `).join('')
    : '<p style="color:var(--cms-muted);font-size:0.88rem;">Automatic backups are created every time you click Save &amp; Publish.</p>';

  return `
    <div class="cms-card">
      <div class="cms-card-header">
        <div>
          <h3 class="cms-card-title"><i class="bi bi-search" style="color:var(--cms-primary);"></i> SEO Metadata</h3>
          <p class="cms-card-desc">Control how each page appears in Google search results and browser tabs.</p>
        </div>
      </div>
      <div class="repeater-list">${seoHtml}</div>
    </div>

    <div class="cms-card">
      <div class="cms-card-header">
        <div>
          <h3 class="cms-card-title"><i class="bi bi-clock-history" style="color:var(--cms-accent);"></i> Version History &amp; JSON Export</h3>
          <p class="cms-card-desc">Restore any previous snapshot in one click, or download a JSON backup to your computer.</p>
        </div>
        <div style="display:flex;gap:0.5rem;">
          <button class="btn-cms btn-cms-secondary btn-cms-sm" onclick="exportJsonBackup()"><i class="bi bi-download"></i> Export JSON</button>
        </div>
      </div>
      <div class="repeater-list">${backupsHtml}</div>
    </div>

    <div class="cms-card">
      <div class="cms-card-header">
        <div>
          <h3 class="cms-card-title"><i class="bi bi-shield-lock-fill" style="color:#10b981;"></i> Change Admin Credentials</h3>
        </div>
      </div>
      <div class="form-grid-3">
        <div class="field-group">
          <label class="field-label">Username</label>
          <input id="secUsername" class="cms-input" value="${esc(state.username)}">
        </div>
        <div class="field-group">
          <label class="field-label">Current Password</label>
          <input id="secCurrentPass" type="password" class="cms-input" placeholder="Current password">
        </div>
        <div class="field-group">
          <label class="field-label">New Password (min 8 chars)</label>
          <input id="secNewPass" type="password" class="cms-input" placeholder="New strong password">
        </div>
      </div>
      <div style="margin-top:1rem;">
        <button class="btn-cms btn-cms-primary" onclick="changeAdminPassword()"><i class="bi bi-key-fill"></i> Update Password</button>
      </div>
    </div>
  `;
}

async function restoreBackup(name) {
  if (!confirm(`Restore content from ${name}? Your current version will be backed up automatically first.`)) return;
  try {
    const res = await api('restore_backup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    state.data = res.data;
    markDirty(false);
    updateNavBadges();
    await loadBackups();
    renderCurrentTab();
    toast('Backup restored and published live!', 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
}

function exportJsonBackup() {
  const blob = new Blob([JSON.stringify(state.data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `yomi-site-data-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  toast('JSON backup downloaded.', 'success');
}

async function changeAdminPassword() {
  const username = document.getElementById('secUsername').value.trim();
  const currentPassword = document.getElementById('secCurrentPass').value;
  const newPassword = document.getElementById('secNewPass').value;
  if (!currentPassword || !newPassword) {
    toast('Enter both current and new passwords.', 'error');
    return;
  }
  try {
    const res = await api('change_password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, currentPassword, newPassword }),
    });
    state.username = res.username;
    document.getElementById('userNameDisplay').textContent = state.username;
    document.getElementById('secCurrentPass').value = '';
    document.getElementById('secNewPass').value = '';
    toast('Admin credentials updated!', 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
}

// ── Shared List Helpers ─────────────────────────────────────────────────
function moveItem(arr, index, delta) {
  const target = index + delta;
  if (target < 0 || target >= arr.length) return;
  const tmp = arr[index];
  arr[index] = arr[target];
  arr[target] = tmp;
  markDirty(true);
  renderCurrentTab();
}

function deleteItem(arr, index, label) {
  if (!confirm(`Remove this ${label}?`)) return;
  arr.splice(index, 1);
  markDirty(true);
  updateNavBadges();
  renderCurrentTab();
}

// Boot
document.addEventListener('DOMContentLoaded', initCms);
