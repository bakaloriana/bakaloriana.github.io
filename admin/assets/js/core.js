/* بكالوريانا — لوحة الإدارة: النواة (جلسة، صلاحيات، هيكل الصفحة، تنقل). */
(function () {
  'use strict';

  const API = window.BKAPI;

  /* ---------------- ثوابت العرض ---------------- */
  const YEAR_NAMES = { y1: 'أولى بكالوريا', y2: 'تانية بكالوريا', y3: 'تالتة ثانوي' };
  const TRACK_NAMES = {
    loria: 'أولى بكالوريا', business: 'أعمال', engineering: 'هندسة وعلوم حاسب',
    arts: 'آداب وفنون', medical: 'طب وعلوم حياة', aric: 'أدبي',
    sinc: 'علمي علوم', mathic: 'علمي رياضة'
  };
  const TRACKS_BY_YEAR = {
    y1: ['loria'], y2: ['business', 'engineering', 'arts', 'medical'],
    y3: ['aric', 'sinc', 'mathic']
  };
  const ROLE_NAMES = { owner: 'مالك', admin: 'أدمن', support: 'دعم' };
  const ROLE_RANK = { owner: 3, admin: 2, support: 1 };

  const state = {
    session: null,
    admin: null,       // {id, fields:{email,name,role,active,...}}
    route: 'search',
    data: {}           // مساحة كل شاشة
  };

  /* ---------------- أدوات ---------------- */
  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function publicIdOf(uid) {
    if (!uid) return '000000';
    let hash = 0x811c9dc5 >>> 0;
    for (let i = 0; i < uid.length; i++) {
      hash = (hash ^ uid.charCodeAt(i)) >>> 0;
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return String(hash % 1000000).padStart(6, '0');
  }

  /* نفس دالة التطبيق aliasKeyOf بالحرف: بتحوّل الاسم العربي لمفتاح ASCII،
     والبحث بالاسم بيعتمد عليها لأن aliasLower في Firestore مكتوب بالمفتاح ده. */
  const ALIAS_CODES = [
    ['أ', 'ا'], ['إ', 'ا'], ['آ', 'ا'], ['ٱ', 'ا'], ['ة', 'ه'], ['ى', 'ي'], ['ؤ', 'و'], ['ئ', 'ي'],
    ['٠', '0'], ['١', '1'], ['٢', '2'], ['٣', '3'], ['٤', '4'], ['٥', '5'], ['٦', '6'], ['٧', '7'], ['٨', '8'], ['٩', '9'],
    ['ا', '_a'], ['ب', '_b'], ['ت', '_c'], ['ث', '_d'], ['ج', '_e'], ['ح', '_f'], ['خ', '_g'], ['د', '_h'],
    ['ذ', '_i'], ['ر', '_j'], ['ز', '_k'], ['س', '_l'], ['ش', '_m'], ['ص', '_n'], ['ض', '_o'], ['ط', '_p'],
    ['ظ', '_q'], ['ع', '_r'], ['غ', '_s'], ['ف', '_t'], ['ق', '_u'], ['ك', '_v'], ['ل', '_w'], ['م', '_x'],
    ['ن', '_y'], ['ه', '_z'], ['و', '_0'], ['ي', '_1'], ['ء', '_2']
  ];

  function aliasKeyOf(alias) {
    let key = String(alias || '').trim().toLowerCase();
    key = key.split('_').join('_uu').split('-').join('_hh');
    key = key.split(/\s+/).filter((p) => p.length).join('_');
    for (const [src, dst] of ALIAS_CODES) key = key.split(src).join(dst);
    return key;
  }

  function pad2(n) { return String(n).padStart(2, '0'); }

  function todayISO() {
    const d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function addMonths(months) {
    const d = new Date();
    d.setMonth(d.getMonth() + months);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  /** بيقرا التواريخ بشكل موحّد: ISO (Z/offset) أو الشكل القديم 'yyyy-MM-dd HH:mm:ss' (بتوقيت الجهاز). */
  function parseTs(v) {
    if (!v) return null;
    const t = String(v).trim();
    const legacy = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec(t);
    if (legacy) {
      return new Date(+legacy[1], +legacy[2] - 1, +legacy[3], +legacy[4], +legacy[5], +legacy[6]);
    }
    const d = new Date(t);
    return isNaN(d.getTime()) ? null : d;
  }

  /** نفس currentWeekId في التطبيق (auth_service.dart): yyyy + رقم الأسبوع من ١ يناير. */
  function currentWeekId(d) {
    const now = d || new Date();
    const first = new Date(now.getFullYear(), 0, 1);
    const days = Math.floor((now - first) / 86400000);
    const wd = first.getDay() === 0 ? 7 : first.getDay();
    const week = Math.floor((days + wd - 1) / 7) + 1;
    return String(now.getFullYear()) + String(week).padStart(2, '0');
  }

  /** أسبوع الطالب: التطبيق بيعتبر الأسبوعي صفر لو weekId مش أسبوع النهارده. */
  function weeklyInfo(fields) {
    const f = fields || {};
    const now = currentWeekId();
    const storedWeek = String(f.weekId || '');
    const raw = Number(f.weeklyPoints || 0) || 0;
    const hasWeek = storedWeek.length > 0;
    const stale = !hasWeek || storedWeek !== now;
    return {
      now: now,
      storedWeek: storedWeek,
      hasWeek: hasWeek,
      raw: raw,
      stale: stale,
      value: stale ? 0 : raw
    };
  }


  /* ---------- توقيت القاهرة للطوابع الزمنية (Firestore Timestamp) ---------- */
  const TZ = 'Africa/Cairo';
  const ISO_TS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

  /** بيقبل بس Firestore Timestamp (ISO فيه منطقة زمنية). أي شكل تاني = null. */
  function parseTimestampStrict(v) {
    if (!v) return null;
    const t = String(v).trim();
    if (!ISO_TS.test(t)) return null;
    const d = new Date(t);
    return isNaN(d.getTime()) ? null : d;
  }

  function cairoParts(ts) {
    const d = parseTimestampStrict(ts);
    if (!d) return null;
    const f = new Intl.DateTimeFormat('en-GB', {
      timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false
    });
    const p = {};
    f.formatToParts(d).forEach((x) => { p[x.type] = x.value; });
    return {
      day: p.day, month: p.month, year: p.year, hour: p.hour === '24' ? '00' : p.hour, minute: p.minute
    };
  }

  /** نص قصير للعمود: 31/12 · 10:28 (بتوقيت القاهرة). */
  function cairoShort(ts) {
    const p = cairoParts(ts);
    if (!p) return '';
    return p.day + '/' + p.month + ' · ' + p.hour + ':' + p.minute;
  }

  /** نص كامل: 31/12/2026 · 10:28. */
  function cairoFull(ts) {
    const p = cairoParts(ts);
    if (!p) return '';
    return p.day + '/' + p.month + '/' + p.year + ' · ' + p.hour + ':' + p.minute;
  }

  /** للـCSV: 2026-12-31 10:28 (بتوقيت القاهرة). */
  function cairoIso(ts) {
    const p = cairoParts(ts);
    if (!p) return '';
    return p.year + '-' + p.month + '-' + p.day + ' ' + p.hour + ':' + p.minute;
  }

  function fmtDate(iso) {
    if (!iso) return '—';
    const d = parseTs(iso);
    if (!d) return String(iso);
    return pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear();
  }

  function fmtDateTime(iso) {
    if (!iso) return '—';
    const d = parseTs(iso);
    if (!d) return String(iso);
    return fmtDate(iso) + ' · ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function relTime(iso) {
    if (!iso) return '—';
    const d = parseTs(iso);
    if (!d) return '—';
    const diff = Date.now() - d.getTime();
    const m = Math.floor(diff / 60000);
    if (m < 1) return 'دلوقتي';
    if (m < 60) return 'من ' + m + ' دقيقة';
    const h = Math.floor(m / 60);
    if (h < 24) return 'من ' + h + ' ساعة';
    const days = Math.floor(h / 24);
    if (days === 1) return 'امبارح';
    if (days < 30) return 'من ' + days + ' يوم';
    return fmtDate(iso);
  }

  function planState(fields) {
    const plan = String(fields.plan || 'free').toLowerCase();
    if (plan !== 'plus') return { key: 'free', label: 'مجاني' };
    const exp = String(fields.planExpiry || '').trim();
    if (!exp) return { key: 'plus', label: 'بلس' };
    const d = new Date(exp);
    if (isNaN(d.getTime())) return { key: 'plus', label: 'بلس' };
    const today = new Date();
    const end = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const now = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    if (end < now) return { key: 'expired', label: 'بلس منتهي' };
    return { key: 'plus', label: 'بلس' };
  }

  /* ---------------- صلاحيات ---------------- */
  function role() { return (state.admin && state.admin.fields.role) || ''; }

  /** الحساب نشط إلا لو فيه active === false صريح. غياب الحقل = نشط. */
  function isActiveAdmin(doc) {
    if (!doc || !doc.fields) return false;
    return doc.fields.active !== false;
  }
  function can(what) {
    const r = role();
    if (!r) return false;
    switch (what) {
      case 'students.view': return true;
      case 'students.plan': return true;                 // كل الأدوار
      case 'students.suspend': return r === 'owner' || r === 'admin';
      case 'students.export': return r === 'owner' || r === 'admin';
      case 'settings': return r === 'owner' || r === 'admin';
      case 'banner': return r === 'owner' || r === 'admin';
      case 'audit': return r === 'owner' || r === 'admin';
      case 'admins': return r === 'owner';
      default: return false;
    }
  }

  /* ---------------- واجهة: toast + modal ---------------- */
  function toast(msg, kind) {
    const root = document.getElementById('toast-root');
    const el = document.createElement('div');
    el.className = 'toast' + (kind === 'err' ? ' err' : kind === 'ok' ? ' ok' : '');
    el.textContent = msg;
    root.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .25s'; }, 2600);
    setTimeout(() => el.remove(), 3000);
  }

  function closeModal() {
    document.getElementById('modal-root').innerHTML = '';
  }

  function modal(opts) {
    const root = document.getElementById('modal-root');
    const wide = opts.wide ? ' wide' : '';
    root.innerHTML =
      '<div class="modal-back" data-close="1">' +
        '<div class="modal' + wide + '" role="dialog" aria-modal="true">' +
          '<div class="modal-head">' +
            '<h3>' + esc(opts.title || '') + '</h3>' +
            '<button class="close-x" data-close="1" aria-label="إغلاق">×</button>' +
          '</div>' +
          '<div class="modal-body">' + (opts.body || '') + '</div>' +
          (opts.foot ? '<div class="modal-foot">' + opts.foot + '</div>' : '') +
        '</div>' +
      '</div>';
    root.querySelectorAll('[data-close]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (e.target === el) closeModal();
      });
    });
    if (opts.onMount) opts.onMount(root);
    return root;
  }

  function confirmDialog(title, text, okLabel, onOk, danger) {
    modal({
      title: title,
      body: '<p class="small" style="line-height:1.9">' + esc(text) + '</p>',
      foot: '<button class="btn ' + (danger ? 'danger' : '') + '" id="cf-ok">' + esc(okLabel || 'تأكيد') + '</button>' +
            '<button class="btn ghost" data-close="1">إلغاء</button>',
      onMount: (root) => {
        root.querySelector('#cf-ok').addEventListener('click', () => { closeModal(); onOk(); });
      }
    });
  }

  /* ---------------- الشاشات ---------------- */
  const routes = [];
  function registerRoute(def) { routes.push(def); }
  function visibleRoutes() { return routes.filter((r) => !r.roles || r.roles.indexOf(role()) !== -1); }

  function renderNav() {
    const nav = document.getElementById('nav');
    const ver = (window.ADMIN_CONFIG && window.ADMIN_CONFIG.panelVersion) || '';
    nav.innerHTML = visibleRoutes().map((r) =>
      '<button class="nav-item' + (r.id === state.route ? ' active' : '') + '" data-route="' + r.id + '">' +
        icon(r.icon) + '<span>' + esc(r.title) + '</span>' +
      '</button>'
    ).join('') +
    '<div class="nav-sep"></div>' +
    '<button class="nav-item" id="nav-logout">' + icon('logout') + '<span>تسجيل الخروج</span></button>' +
    (ver ? '<div class="small muted" style="padding:10px 12px 4px;font-size:11.5px">إصدار اللوحة ' + esc(ver) + '</div>' : '');
    nav.querySelectorAll('[data-route]').forEach((b) => {
      b.addEventListener('click', () => go(b.getAttribute('data-route')));
    });
    nav.querySelector('#nav-logout').addEventListener('click', logout);
  }

  function go(id) {
    const r = routes.find((x) => x.id === id);
    if (!r) return;
    if (r.roles && r.roles.indexOf(role()) === -1) { toast('مفيش صلاحية للقسم ده.', 'err'); return; }
    state.route = id;
    if (location.hash !== '#/' + id) history.replaceState(null, '', '#/' + id);
    renderNav();
    const content = document.getElementById('content');
    content.innerHTML = '<div class="loading-row"><span class="spinner"></span> بنحمّل…</div>';
    Promise.resolve()
      .then(() => r.render(content))
      .catch((e) => {
        content.innerHTML = '<div class="card"><div class="alert error">' + esc(e && e.message ? e.message : 'حصل خطأ.') + '</div></div>';
      });
  }

  function icon(name) {
    const paths = {
      users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13A4 4 0 0 1 16 11.87"/>',
      search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
      settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9c.14.36.4.66.74.85.3.17.64.26.98.26H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
      megaphone: '<path d="M3 11v2a1 1 0 0 0 1 1h2l4 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M15 8.5a4 4 0 0 1 0 7"/><path d="M18 5a8 8 0 0 1 0 14"/>',
      history: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
      shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
      logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>'
    };
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + (paths[name] || '') + '</svg>';
  }

  /* ---------------- الدخول والخروج ---------------- */
  function showLogin(message) {
    document.getElementById('boot').classList.add('hidden');
    document.getElementById('view-app').classList.add('hidden');
    document.getElementById('view-noaccess').classList.add('hidden');
    document.getElementById('view-login').classList.remove('hidden');
    const alert = document.getElementById('login-alert');
    if (message) { alert.textContent = message; alert.classList.remove('hidden'); }
    else alert.classList.add('hidden');
    const email = document.getElementById('login-email');
    if (!email.value) email.focus();
  }

  function showApp() {
    document.getElementById('boot').classList.add('hidden');
    document.getElementById('view-login').classList.add('hidden');
    document.getElementById('view-noaccess').classList.add('hidden');
    document.getElementById('view-app').classList.remove('hidden');
    document.getElementById('who-email').textContent = state.session.email || '';
    document.getElementById('who-role').textContent = ROLE_NAMES[role()] || role();
    const hash = (location.hash || '').replace('#/', '');
    const start = visibleRoutes().some((r) => r.id === hash) ? hash : (visibleRoutes()[0] || {}).id;
    go(start || 'students');
  }

  function showNoAccess(info) {
    document.getElementById('boot').classList.add('hidden');
    document.getElementById('view-app').classList.add('hidden');
    document.getElementById('view-login').classList.add('hidden');
    document.getElementById('view-noaccess').classList.remove('hidden');
    document.getElementById('na-email').textContent = state.session.email || '';
    document.getElementById('na-uid').textContent = state.session.uid || '';
    const hint = document.getElementById('na-hint');
    if (info && info.inactive) {
      hint.textContent = 'المستند فيه active = false — يعني الحساب متوقف صريح. المالك يرجّعه true من Firebase Console.';
      hint.classList.remove('hidden');
    } else if (info && info.noRole) {
      hint.textContent = 'المستند موجود بس الدور مش مظبوط: role لازم تكون owner أو admin أو support.';
      hint.classList.remove('hidden');
    } else if (info && info.rules) {
      hint.textContent = 'قواعد Firestore لسه مش منشورة، فمفيش قراءة. الصق كتلة اللوحة من rules_patch.txt في Firebase Console ← Firestore ← Rules ← Publish.';
      hint.classList.remove('hidden');
    } else {
      hint.classList.add('hidden');
    }
  }

  async function logout() {
    API.clearSession();
    state.session = null;
    state.admin = null;
    state.data = {};
    history.replaceState(null, '', location.pathname);
    showLogin();
  }

  /* ---------------- جلب صلاحية الحساب ---------------- */
  async function resolveAdmin() {
    const uid = state.session.uid;
    const email = (state.session.email || '').toLowerCase();
    let doc;
    try {
      doc = await API.getDoc('admins/' + uid);
    } catch (e) {
      // 403 هنا معناه إن قواعد Firestore لسه مش منشورة (أو مفيش صلاحية قراءة).
      if (e && (e.status === 403 || String(e.code || '').indexOf('PERMISSION') !== -1)) {
        const err = new Error('قواعد Firestore لسه مش منشورة.');
        err.rulesMissing = true;
        throw err;
      }
      throw e;
    }
    if (doc) return doc;

    // مفيش مستند: نشوف لو فيه دعوة بالإيميل، ونعمل المستند أول مرة.
    let invite = null;
    try { invite = await API.getDoc('admin_invites/' + email); } catch (_) { invite = null; }
    if (!invite) return null;
    const role = String(invite.fields.role || '');
    if (['owner', 'admin', 'support'].indexOf(role) === -1) return null;
    const now = new Date().toISOString();
    try {
      await API.create('admins', {
        uid: uid,
        email: email,
        name: String(invite.fields.name || ''),
        role: role,
        active: true,
        createdAt: now,
        createdBy: String(invite.fields.createdBy || 'invite'),
        lastSeenAt: now
      }, uid);
    } catch (e) {
      // لو المستند اتعمل في نفس اللحظة أو القواعد رفضت، نقرأه تاني.
      doc = await API.getDoc('admins/' + uid).catch(() => null);
      return doc;
    }
    await API.remove('admin_invites/' + email).catch(() => {});
    return await API.getDoc('admins/' + uid).catch(() => null);
  }

  async function enterPanel() {
    const doc = await resolveAdmin();
    if (!doc) { showNoAccess(); return; }
    // المستند اللي بيتعمل من Console ممكن يكون فيه role بس: مفيش email/name/active.
    // بنعتبره مفعّل، والإيميل بييجي من جلسة الدخول نفسها.
    if (!doc.fields.email) doc.fields.email = (state.session.email || '').toLowerCase();
    if (!doc.fields.name) doc.fields.name = '';
    if (['owner', 'admin', 'support'].indexOf(String(doc.fields.role || '')) === -1) {
      showNoAccess({ noRole: true });
      return;
    }
    if (!isActiveAdmin(doc)) { showNoAccess({ inactive: true }); return; }
    state.admin = doc;
    // بصمة آخر ظهور (اختيارية — لو القواعد رفضت مفيش مشكلة)
    API.patch('admins/' + doc.id, { lastSeenAt: new Date().toISOString() }, ['lastSeenAt']).catch(() => {});
    showApp();
  }

  /* ---------------- سجل التعديلات ---------------- */
  function warnBar(msg) {
    const content = document.getElementById('content');
    if (!content) { toast(msg, 'err'); return; }
    const old = document.getElementById('warn-bar');
    if (old) old.remove();
    const el = document.createElement('div');
    el.id = 'warn-bar';
    el.className = 'alert warn small';
    el.style.marginBottom = '12px';
    el.textContent = msg;
    content.insertBefore(el, content.firstChild);
    setTimeout(() => { if (el.parentNode) el.remove(); }, 9000);
  }

  /** شريط تشخيص دائم (لحد ما يتقفل) بيعرض أرقام حقيقية من التوكن والخطأ. */
  function logFailureBar(info) {
    const content = document.getElementById('content');
    if (!content) return;
    const old = document.getElementById('warn-bar');
    if (old) old.remove();
    const el = document.createElement('div');
    el.id = 'warn-bar';
    el.className = 'alert warn';
    el.style.marginBottom = '12px';
    el.style.fontSize = '13px';
    const rows = (info.lines || []).map((l) =>
      '<div class="mono" style="font-size:11.5px;direction:ltr;text-align:left;margin-top:4px;word-break:break-all">' +
      esc(l) + '</div>'
    ).join('');
    el.innerHTML =
      '<div style="display:flex;gap:10px;align-items:flex-start">' +
        '<div style="flex:1">' +
          '<b>' + esc(info.title) + '</b>' +
          '<div style="margin-top:6px;line-height:1.8">' + esc(info.advice) + '</div>' +
          rows +
        '</div>' +
        '<div style="display:flex;flex-direction:column;gap:6px">' +
          '<button class="btn ghost sm" id="warn-copy">نسخ</button>' +
          '<button class="btn ghost sm" id="warn-close">إغلاق</button>' +
        '</div>' +
      '</div>';
    content.insertBefore(el, content.firstChild);
    el.querySelector('#warn-close').addEventListener('click', () => el.remove());
    el.querySelector('#warn-copy').addEventListener('click', () => {
      const text = info.title + '\n' + info.advice + '\n' + (info.lines || []).join('\n');
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast('اتنسخ', 'ok'), () => {});
    });
  }

  async function logAction(action, target, before, after, note) {
    // byUid و byEmail لازم يطابقوا التوكن بالحرف — القواعد بتقارنهم بـ
    // request.auth.uid و request.auth.token.email.lower().
    const c = API.claims();
    const byUid = c.user_id || c.sub || (state.session && state.session.uid) || '';
    const byEmail = String(c.email || (state.session && state.session.email) || '').toLowerCase();
    const now = new Date();
    const base = {
      at: now.toISOString(),
      atMs: now.getTime(),
      byUid: byUid,
      byEmail: byEmail,
      role: role(),
      action: action
    };
    const full = Object.assign({}, base, {
      targetUid: target && target.uid ? target.uid : '',
      targetAlias: target && target.alias ? target.alias : '',
      targetPublicId: target && target.uid ? publicIdOf(target.uid) : '',
      before: before ? JSON.stringify(before) : '',
      after: after ? JSON.stringify(after) : '',
      note: note || ''
    });
    try {
      await API.create('admin_log', full);
      return true;
    } catch (e) {
      // إعادة محاولة هادية بالحقول الأساسية بس
      try {
        await API.create('admin_log', base);
        return true;
      } catch (e2) {
        // تشخيص: لو القراءة نفسها مرفوضة → الكوليكشن مش في القواعد. لو شغالة → الحقول.
        let diag = 'unknown';
        try {
          await API.list('admin_log', { pageSize: 1 });
          diag = 'readable';
        } catch (e3) {
          diag = (e3 && e3.status === 403) ? 'missing' : 'error';
        }
        const c2 = API.claims();
        const errLine = 'error: ' + ((e2 && e2.status) ? e2.status + ' ' : '') + ((e2 && e2.code) ? e2.code : ((e2 && e2.message) || '—'));
        const lines = [
          errLine,
          'sent.byUid=' + byUid + ' (len ' + String(byUid || '').length + ')',
          'sent.byEmail=' + (byEmail || '—'),
          'token.user_id=' + ((c2 && (c2.user_id || c2.sub)) || '—'),
          'token.email=' + ((c2 && c2.email) || '—'),
          'admin_log list=' + diag,
          'attempt=2 (minimal fields)'
        ];
        let advice;
        if (diag === 'missing') {
          advice = 'قواعد admin_log مش موجودة في النسخة المنشورة — الصق ملف القواعد كامل.';
        } else if (diag === 'readable') {
          advice = 'القاعدة موجودة والقراءة شغالة، والكتابة مرفوضة. فوق دي القيم اللي اتبعتت والقيم اللي في التوكن — لو متطابقة، ابعت الصورة دي.';
        } else {
          advice = 'مقدرتش أقرا admin_log كمان (مشكلة اتصال أو صلاحية).';
        }
        logFailureBar({
          title: 'سطر السجل مش اتكتب — العملية نفسها تمت.',
          advice: advice,
          lines: lines
        });
        return false;
      }
    }
  }

  /* ---------------- الإقلاع ---------------- */
  function bindLogin() {
    const form = document.getElementById('login-form');
    const submit = document.getElementById('login-submit');
    const alertBox = document.getElementById('login-alert');
    const pw = document.getElementById('login-password');

    document.getElementById('pw-toggle').addEventListener('click', () => {
      pw.type = pw.type === 'password' ? 'text' : 'password';
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      alertBox.classList.add('hidden');
      const email = document.getElementById('login-email').value.trim();
      const password = pw.value;
      if (!email || !password) {
        alertBox.textContent = 'اكتب الإيميل وكلمة السر.';
        alertBox.classList.remove('hidden');
        return;
      }
      submit.disabled = true;
      submit.textContent = 'بندخل…';
      try {
        const s = await API.signIn(email, password);
        state.session = s;
        await enterPanel();
      } catch (err) {
        if (err && err.rulesMissing) { showNoAccess({ rules: true }); return; }
        alertBox.textContent = err && err.message ? err.message : 'مش قادر أسجل دخول.';
        alertBox.classList.remove('hidden');
      } finally {
        submit.disabled = false;
        submit.textContent = 'دخول';
      }
    });

    document.getElementById('forgot').addEventListener('click', async () => {
      const email = document.getElementById('login-email').value.trim();
      if (!email) {
        alertBox.textContent = 'اكتب الإيميل الأول، وبعدها اضغط «نسيت كلمة السر».';
        alertBox.classList.remove('hidden');
        return;
      }
      try {
        await API.sendPasswordReset(email);
        alertBox.className = 'alert ok';
        alertBox.textContent = 'بعتنالك لينك تغيير كلمة السر على ' + email + '.';
        alertBox.classList.remove('hidden');
      } catch (err) {
        alertBox.className = 'alert error';
        alertBox.textContent = err.message || 'مش قادر أبعت اللينك.';
        alertBox.classList.remove('hidden');
      }
    });

    document.getElementById('logout').addEventListener('click', logout);
    document.getElementById('na-logout').addEventListener('click', logout);
    document.getElementById('na-retry').addEventListener('click', async () => {
      document.getElementById('boot').classList.remove('hidden');
      document.getElementById('view-noaccess').classList.add('hidden');
      try { await enterPanel(); } catch (e) { showNoAccess(); }
    });
    document.querySelectorAll('[data-copy]').forEach((b) => {
      b.addEventListener('click', () => {
        const target = document.getElementById(b.getAttribute('data-copy'));
        const text = target ? target.textContent : '';
        if (navigator.clipboard && text) navigator.clipboard.writeText(text).then(() => toast('اتنسخ', 'ok'), () => {});
      });
    });
  }

  async function boot() {
    bindLogin();
    const saved = API.loadSession();
    if (!saved) { showLogin(); return; }
    state.session = saved;
    try {
      await enterPanel();
    } catch (e) {
      if (e && e.rulesMissing) {
        showNoAccess({ rules: true });
        return;
      }
      if (e && (e.code === 'SESSION' || String(e.code).indexOf('TOKEN') !== -1)) {
        API.clearSession();
        showLogin('الجلسة انتهت. سجّل دخول تاني.');
      } else {
        showLogin(e && e.message ? e.message : 'حصل خطأ في الاتصال.');
      }
    }
  }

  window.BK = {
    state: state,
    api: API,
    esc: esc,
    can: can,
    role: role,
    go: go,
    toast: toast,
    modal: modal,
    closeModal: closeModal,
    confirmDialog: confirmDialog,
    registerRoute: registerRoute,
    logAction: logAction,
    isActiveAdmin: isActiveAdmin,
    warnBar: warnBar,
    publicIdOf: publicIdOf,
    aliasKeyOf: aliasKeyOf,
    planState: planState,
    parseTs: parseTs,
    parseTimestampStrict: parseTimestampStrict,
    cairoShort: cairoShort,
    cairoFull: cairoFull,
    cairoIso: cairoIso,
    currentWeekId: currentWeekId,
    weeklyInfo: weeklyInfo,
    fmtDate: fmtDate,
    fmtDateTime: fmtDateTime,
    relTime: relTime,
    todayISO: todayISO,
    addMonths: addMonths,
    icon: icon,
    YEAR_NAMES: YEAR_NAMES,
    TRACK_NAMES: TRACK_NAMES,
    TRACKS_BY_YEAR: TRACKS_BY_YEAR,
    ROLE_NAMES: ROLE_NAMES
  };

  document.addEventListener('DOMContentLoaded', boot);
})();
