/* بكالوريانا — لوحة الإدارة: طبقة الاتصال بـ Firebase
   بتستخدم REST APIs الرسمية (Identity Toolkit + Secure Token + Firestore)،
   نفس الطريقة اللي التطبيق بيستخدمها، فمفيش SDK ولا بناء. */
(function () {
  'use strict';

  const CFG = window.ADMIN_CONFIG;
  const IS_LOCAL = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  const DEV_API = IS_LOCAL ? new URLSearchParams(location.search).get('api') : null;

  const HOSTS = {
    auth: DEV_API || 'https://identitytoolkit.googleapis.com/v1',
    token: DEV_API || 'https://securetoken.googleapis.com/v1',
    fs: DEV_API || 'https://firestore.googleapis.com/v1'
  };

  const SESSION_KEY = 'bkadmin.session.v1';
  const DOCS = '/projects/' + CFG.projectId + '/databases/(default)/documents';

  /* ---------------- أخطاء ---------------- */
  class PanelError extends Error {
    constructor(message, code) {
      super(message);
      this.name = 'PanelError';
      this.code = code || '';
    }
  }

  const AUTH_MESSAGES = {
    INVALID_LOGIN_CREDENTIALS: 'الإيميل أو كلمة السر غلط.',
    EMAIL_NOT_FOUND: 'الإيميل أو كلمة السر غلط.',
    INVALID_PASSWORD: 'الإيميل أو كلمة السر غلط.',
    INVALID_EMAIL: 'صيغة الإيميل غلط.',
    MISSING_PASSWORD: 'اكتب كلمة السر.',
    USER_DISABLED: 'الحساب ده موقوف في Firebase.',
    TOO_MANY_ATTEMPTS_TRY_LATER: 'محاولات دخول كتير. استنى شوية وجرّب تاني.',
    PASSWORD_LOGIN_DISABLED: 'الدخول بكلمة السر مقفول للحساب ده.',
    OPERATION_NOT_ALLOWED: 'الدخول بالإيميل مش مفعّل في مشروع Firebase.',
    NETWORK_REQUEST_FAILED: 'النت فصل. جرّب تاني.',
    UNAUTHORIZED_DOMAIN: 'الدومين ده مش مسموح في Firebase Auth.'
  };

  /* ---------------- الجلسة ---------------- */
  let session = null; // {idToken, refreshToken, expiresAt, uid, email}

  function loadSession() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw);
      if (!s || !s.refreshToken || !s.uid) return null;
      return s;
    } catch (_) { return null; }
  }

  function saveSession(s) {
    session = s;
    try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(s)); } catch (_) {}
  }

  function clearSession() {
    session = null;
    try { sessionStorage.removeItem(SESSION_KEY); } catch (_) {}
  }

  async function readJson(res) {
    const text = await res.text();
    if (!text) return null;
    try { return JSON.parse(text); } catch (_) { return { raw: text }; }
  }

  function authErrorOf(data) {
    const raw = data && data.error && data.error.message ? String(data.error.message) : 'UNKNOWN';
    const code = raw.split(' : ')[0].trim();
    return new PanelError(AUTH_MESSAGES[code] || ('مشكلة في الدخول (' + code + ').'), code);
  }

  async function signIn(email, password) {
    let res;
    try {
      res = await fetch(HOSTS.auth + '/accounts:signInWithPassword?key=' + encodeURIComponent(CFG.apiKey), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email, password: password, returnSecureToken: true })
      });
    } catch (_) {
      throw new PanelError(AUTH_MESSAGES.NETWORK_REQUEST_FAILED, 'NETWORK');
    }
    const data = await readJson(res);
    if (!res.ok) throw authErrorOf(data);
    const s = {
      idToken: data.idToken,
      refreshToken: data.refreshToken,
      expiresAt: Date.now() + (parseInt(data.expiresIn, 10) || 3600) * 1000,
      uid: data.localId,
      email: (data.email || email).toLowerCase()
    };
    saveSession(s);
    return s;
  }

  async function refresh() {
    if (!session || !session.refreshToken) throw new PanelError('الجلسة انتهت. سجّل دخول تاني.', 'SESSION');
    let res;
    try {
      res = await fetch(HOSTS.token + '/token?key=' + encodeURIComponent(CFG.apiKey), {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(session.refreshToken)
      });
    } catch (_) {
      throw new PanelError(AUTH_MESSAGES.NETWORK_REQUEST_FAILED, 'NETWORK');
    }
    const data = await readJson(res);
    if (!res.ok) {
      clearSession();
      const code = (data && data.error && (data.error.message || data.error)) || 'SESSION';
      throw new PanelError('الجلسة انتهت. سجّل دخول تاني.', String(code));
    }
    const s = {
      idToken: data.id_token,
      refreshToken: data.refresh_token,
      expiresAt: Date.now() + (parseInt(data.expires_in, 10) || 3600) * 1000,
      uid: data.user_id,
      email: session.email
    };
    saveSession(s);
    return s;
  }

  async function ensureToken() {
    if (!session) throw new PanelError('لازم تسجل دخول.', 'SESSION');
    if (Date.now() > session.expiresAt - 90000) await refresh();
  }

  async function sendPasswordReset(email) {
    const res = await fetch(HOSTS.auth + '/accounts:sendOobCode?key=' + encodeURIComponent(CFG.apiKey), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestType: 'PASSWORD_RESET', email: email })
    });
    const data = await readJson(res);
    if (!res.ok) {
      const raw = data && data.error && data.error.message ? String(data.error.message) : 'UNKNOWN';
      throw new PanelError('مش قادر أبعت لينك الاسترجاع (' + raw.split(' : ')[0] + ').', raw);
    }
    return true;
  }

  /** مطالبات التوكن الحالي (email / user_id) — دي اللي القواعد بتشوفها بالحرف. */
  function claims() {
    if (!session || !session.idToken) return {};
    try {
      const part = String(session.idToken).split('.')[1];
      if (!part) return {};
      let b64 = part.replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return JSON.parse(new TextDecoder('utf-8').decode(bytes));
    } catch (_) { return {}; }
  }

  /* ---------------- Firestore ---------------- */
  const S = (v) => ({ stringValue: v == null ? '' : String(v) });
  const I = (v) => ({ integerValue: String(Math.round(Number(v) || 0)) });
  const B = (v) => ({ booleanValue: !!v });
  const ARR = (arr) => ({ arrayValue: { values: (arr || []).map((x) => (typeof x === 'object' ? M(x) : S(x))) } });
  const M = (obj) => {
    const fields = {};
    Object.keys(obj || {}).forEach((k) => {
      const v = obj[k];
      if (v === null || v === undefined) return;
      if (typeof v === 'boolean') fields[k] = B(v);
      else if (typeof v === 'number') fields[k] = I(v);
      else if (Array.isArray(v)) fields[k] = ARR(v);
      else if (typeof v === 'object') fields[k] = M(v);
      else fields[k] = S(v);
    });
    return { mapValue: { fields: fields } };
  };

  function plain(value) {
    if (!value || typeof value !== 'object') return null;
    if ('stringValue' in value) return value.stringValue;
    if ('integerValue' in value) return parseInt(value.integerValue, 10) || 0;
    if ('doubleValue' in value) return Number(value.doubleValue) || 0;
    if ('booleanValue' in value) return !!value.booleanValue;
    if ('nullValue' in value) return null;
    if ('timestampValue' in value) return value.timestampValue;
    if ('arrayValue' in value) return (value.arrayValue.values || []).map(plain);
    if ('mapValue' in value) return decodeFields(value.mapValue.fields || {});
    if ('referenceValue' in value) return value.referenceValue;
    return null;
  }

  function decodeFields(fields) {
    const out = {};
    Object.keys(fields || {}).forEach((k) => { out[k] = plain(fields[k]); });
    return out;
  }

  function decodeDoc(doc) {
    if (!doc) return null;
    const id = String(doc.name || '').split('/').pop();
    return {
      id: id,
      fields: decodeFields(doc.fields || {}),
      createTime: doc.createTime,
      updateTime: doc.updateTime
    };
  }

  async function fsCall(path, opts) {
    opts = opts || {};
    await ensureToken();
    const url = HOSTS.fs + path;
    const init = {
      method: opts.method || 'GET',
      headers: { 'Authorization': 'Bearer ' + session.idToken }
    };
    if (opts.body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }
    let res;
    try {
      res = await fetch(url, init);
    } catch (_) {
      throw new PanelError('النت فصل. جرّب تاني.', 'NETWORK');
    }
    if (res.status === 401) {
      await refresh();
      init.headers['Authorization'] = 'Bearer ' + session.idToken;
      res = await fetch(url, init);
    }
    const data = await readJson(res);
    if (res.status === 404 && opts.allowMissing) return null;
    if (!res.ok) {
      const msg = (data && data.error && data.error.message) || ('HTTP ' + res.status);
      let human = 'مش قادر أوصل لبيانات Firestore.';
      if (res.status === 403) human = 'مفيش صلاحية على البيانات دي — راجع قواعد Firestore (الملف المرفق في README).';
      else if (res.status === 400) human = 'الطلب مرفوض: ' + msg;
      else if (res.status >= 500) human = 'خدمة Firestore مش متاحة دلوقتي. جرّب تاني.';
      const err = new PanelError(human, msg);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  async function getDoc(path) {
    const data = await fsCall(DOCS + '/' + path, { allowMissing: true });
    return decodeDoc(data);
  }

  async function list(collection, opts) {
    opts = opts || {};
    const qs = new URLSearchParams();
    qs.set('pageSize', String(opts.pageSize || 50));
    if (opts.pageToken) qs.set('pageToken', opts.pageToken);
    if (opts.orderBy) qs.set('orderBy', opts.orderBy);
    const data = await fsCall(DOCS + '/' + collection + '?' + qs.toString());
    const docs = (data && data.documents ? data.documents : []).map(decodeDoc);
    return { docs: docs, nextPageToken: (data && data.nextPageToken) || null };
  }

  async function runQuery(collection, structuredQuery) {
    const data = await fsCall(DOCS + ':runQuery', {
      method: 'POST',
      body: { structuredQuery: Object.assign({ from: [{ collectionId: collection }] }, structuredQuery) }
    });
    const rows = Array.isArray(data) ? data : [];
    return rows.filter((r) => r && r.document).map((r) => decodeDoc(r.document));
  }

  async function patch(path, fields, maskPaths) {
    const mask = (maskPaths && maskPaths.length ? maskPaths : Object.keys(fields))
      .map((p) => 'updateMask.fieldPaths=' + encodeURIComponent(p)).join('&');
    const data = await fsCall(DOCS + '/' + path + '?' + mask, {
      method: 'PATCH',
      body: { fields: encodeFields(fields) }
    });
    return decodeDoc(data);
  }

  function encodeFields(obj) {
    const out = {};
    Object.keys(obj || {}).forEach((k) => {
      const v = obj[k];
      if (v === null || v === undefined) return;
      if (typeof v === 'boolean') out[k] = B(v);
      else if (typeof v === 'number') out[k] = I(v);
      else if (Array.isArray(v)) out[k] = ARR(v);
      else if (typeof v === 'object') out[k] = M(v);
      else out[k] = S(v);
    });
    return out;
  }

  async function create(collection, fields, documentId) {
    const qs = documentId ? '?documentId=' + encodeURIComponent(documentId) : '';
    const data = await fsCall(DOCS + '/' + collection + qs, {
      method: 'POST',
      body: { fields: encodeFields(fields) }
    });
    return decodeDoc(data);
  }

  async function remove(path) {
    await fsCall(DOCS + '/' + path, { method: 'DELETE' });
    return true;
  }

  window.BKAPI = {
    config: CFG,
    isLocal: IS_LOCAL,
    PanelError: PanelError,
    loadSession: loadSession,
    saveSession: saveSession,
    clearSession: clearSession,
    getSession: () => session,
    claims: claims,
    signIn: signIn,
    refresh: refresh,
    sendPasswordReset: sendPasswordReset,
    getDoc: getDoc,
    list: list,
    runQuery: runQuery,
    patch: patch,
    create: create,
    remove: remove,
    decodeDoc: decodeDoc
  };
})();
