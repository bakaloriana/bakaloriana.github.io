/* بكالوريانا — لوحة الإدارة: شاشة التفعيل (البحث بالآي دي + كارت الطالب + تفعيل بلس).
   الشاشة الرئيسية بعد الدخول: الطالب بيبعت الآي دي على واتساب، الأدمن يكتبه ويضغط زر واحد. */
(function () {
  'use strict';

  const BK = window.BK;
  const API = window.BKAPI;
  const esc = BK.esc;

  const SCAN_PAGE = 300;

  function A() {
    if (!BK.state.data.act) {
      BK.state.data.act = {
        doc: null, flag: null, duration: 'm1', custom: '', busy: false,
        index: null, // publicId -> doc (كاش بعد أول لفة على الكل)
        scanning: false, scanned: 0
      };
    }
    return BK.state.data.act;
  }

  function pad2(n) { return String(n).padStart(2, '0'); }

  function endOfTerm() {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth() + 1;
    if (m >= 2 && m <= 6) return y + '-06-30';          // الترم التاني
    if (m === 1) return y + '-01-31';                    // لسه في الترم الأول
    return (y + 1) + '-01-31';                           // يوليو–ديسمبر → الترم الأول
  }

  function addMonthsFrom(baseISO, months) {
    const base = baseISO ? new Date(baseISO) : new Date();
    const d = isNaN(base.getTime()) ? new Date() : base;
    const r = new Date(d.getFullYear(), d.getMonth() + months, d.getDate());
    return r.getFullYear() + '-' + pad2(r.getMonth() + 1) + '-' + pad2(r.getDate());
  }

  function daysLeft(expiry) {
    if (!expiry) return null;
    const d = new Date(expiry);
    if (isNaN(d.getTime())) return null;
    const end = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const t = new Date();
    const today = new Date(t.getFullYear(), t.getMonth(), t.getDate());
    return Math.round((end - today) / 86400000);
  }

  /** تاريخ التفعيل النهائي حسب المدة المختارة، مع التمديد من آخر تاريخ لو بلس شغال. */
  function targetDate(fields, duration, custom) {
    const isPlus = String(fields.plan || '').toLowerCase() === 'plus';
    const left = daysLeft(fields.planExpiry);
    const activePlus = isPlus && (left === null || left >= 0);
    if (duration === 'custom') return custom || '';
    const months = MONTHS[duration] || 1;
    const base = activePlus && fields.planExpiry ? fields.planExpiry : null;
    return addMonthsFrom(base, months);
  }

  function durationLabel(key) {
    return {
      m1: 'شهر', term: 'ترم (٣ شهور)', m3: '٣ شهور', m6: '٦ شهور',
      y1: 'سنة', custom: 'تاريخ مخصص'
    }[key] || key;
  }

  /** عدد الشهور لكل مدة. «ترم» = ٣ شهور بالضبط (تعريف ثابت ومفهوم للطالب). */
  const MONTHS = { m1: 1, term: 3, m3: 3, m6: 6, y1: 12 };

  /* ---------------- البحث ---------------- */
  async function scanIndex(onProgress) {
    const st = A();
    if (st.index) return st.index;
    const map = new Map();
    let token = null;
    let n = 0;
    do {
      const res = await API.list('users', { pageSize: SCAN_PAGE, pageToken: token });
      for (const d of res.docs) { map.set(BK.publicIdOf(d.id), d); n++; }
      token = res.nextPageToken;
      if (onProgress) onProgress(n);
    } while (token);
    st.index = map;
    return map;
  }

  async function findByQuery(q) {
    const st = A();
    const clean = q.trim();
    if (!clean) return null;

    // ١) آي دي ٦ أرقام
    if (/^\d{6}$/.test(clean)) {
      const map = await scanIndex((n) => {
        const p = document.getElementById('act-progress');
        if (p) p.textContent = 'بندور في الحسابات… ' + n;
      });
      return map.get(clean) || null;
    }

    // ٢) UID كامل
    if (clean.length >= 20 && clean.indexOf(' ') === -1) {
      const doc = await API.getDoc('users/' + clean).catch(() => null);
      if (doc) return doc;
    }

    // ٣) اسم: مفتاح ASCII أولًا
    const key = BK.aliasKeyOf(clean);
    if (/^[a-z0-9_-]{2,}$/.test(key)) {
      try {
        const docs = await API.runQuery('users', {
          where: {
            compositeFilter: {
              op: 'AND',
              filters: [
                { fieldFilter: { field: { fieldPath: 'aliasLower' }, op: 'GREATER_THAN_OR_EQUAL', value: { stringValue: key } } },
                { fieldFilter: { field: { fieldPath: 'aliasLower' }, op: 'LESS_THAN_OR_EQUAL', value: { stringValue: key + '\uf8ff' } } }
              ]
            }
          },
          orderBy: [{ field: { fieldPath: 'aliasLower' }, direction: 'ASCENDING' }],
          limit: 20
        });
        if (docs.length) {
          const exact = docs.find((d) => String(d.fields.aliasLower) === key);
          return exact || docs[0];
        }
      } catch (_) { /* نكمّل للبحث الشامل */ }
    }

    // ٤) بحث شامل في الأسماء
    const map = await scanIndex((n) => {
      const p = document.getElementById('act-progress');
      if (p) p.textContent = 'ببحث في كل الأسماء… ' + n;
    });
    for (const d of map.values()) {
      if (String(d.fields.alias || '').indexOf(clean) !== -1) return d;
    }
    return null;
  }

  async function doSearch() {
    const input = document.getElementById('act-q');
    const status = document.getElementById('act-status');
    const q = input ? input.value.trim() : '';
    if (!q) return;
    status.innerHTML = '<span class="spinner" style="width:18px;height:18px;border-width:2px"></span> بندور… <span id="act-progress"></span>';
    try {
      const doc = await findByQuery(q);
      if (!doc) {
        status.innerHTML = '<div class="alert warn small mb0">مفيش حساب بالآي دي أو الاسم ده. راجع الرقم مع الطالب.</div>';
        return;
      }
      status.innerHTML = '';
      await selectStudent(doc);
    } catch (e) {
      status.innerHTML = '<div class="alert error small mb0">' + esc(e.message || 'البحث فشل.') + '</div>';
    }
  }

  async function selectStudent(doc) {
    const st = A();
    st.doc = doc;
    st.duration = 'm1';
    st.custom = '';
    st.flag = null;
    try {
      const fdoc = await API.getDoc('user_flags/' + doc.id);
      st.flag = fdoc ? fdoc.fields : null;
    } catch (_) { st.flag = null; }
    renderCard();
  }

  /* ---------------- الكارت ---------------- */
  function renderCard() {
    const host = document.getElementById('act-card');
    if (!host) return;
    const st = A();
    const doc = st.doc;
    if (!doc) { host.innerHTML = ''; return; }
    const f = doc.fields;
    const ps = BK.planState(f);
    const suspended = !!(st.flag && st.flag.suspended);
    const left = daysLeft(f.planExpiry);
    const isPlus = ps.key === 'plus';
    const target = targetDate(f, st.duration, st.custom);

    let statusLine;
    if (suspended) {
      statusLine = '<span class="badge suspended">الحساب موقوف</span>' +
        (st.flag.reason ? ' <span class="small muted">(' + esc(st.flag.reason) + ')</span>' : '');
    } else if (isPlus) {
      statusLine = '<span class="badge plus">بلس</span> ' +
        (f.planExpiry
          ? '<b>لحد ' + esc(BK.fmtDate(f.planExpiry)) + '</b> <span class="small muted">(فاضل ' + left + ' يوم)</span>'
          : '<b>مفتوح بدون تاريخ انتهاء</b>');
    } else if (ps.key === 'expired') {
      statusLine = '<span class="badge expired">بلس منتهي</span> <span class="small muted">انتهى ' + esc(BK.fmtDate(f.planExpiry)) + '</span>';
    } else {
      statusLine = '<span class="badge free">مجاني</span>';
    }

    host.innerHTML =
      '<div class="card" style="border:1px solid var(--line)">' +
        '<div style="display:flex;gap:14px;align-items:flex-start;flex-wrap:wrap">' +
          '<div style="flex:1;min-width:220px">' +
            '<div style="font-size:22px;font-weight:700">' + esc(f.alias || '—') + '</div>' +
            '<div style="display:flex;align-items:baseline;gap:9px;margin-top:8px;flex-wrap:wrap">' +
              '<span class="small muted">الآي دي</span>' +
              '<b class="mono" style="font-size:21px;letter-spacing:3px;color:var(--primary)">' + esc(BK.publicIdOf(doc.id)) + '</b>' +
              '<button class="copy-mini" data-copy-val="' + esc(BK.publicIdOf(doc.id)) + '">نسخ الآي دي</button>' +
              (f.email ? '<button class="copy-mini" data-copy-val="' + esc(f.email) + '">نسخ الإيميل</button>' : '') +
              '<button class="linkbtn small" id="act-adv" style="font-size:12px">تفاصيل متقدمة</button>' +
            '</div>' +
            '<div id="act-adv-box" class="hidden small muted wrap-any mono" style="margin-top:6px;font-size:11.5px">' +
              'UID: ' + esc(doc.id) + '<button class="copy-mini" data-copy-val="' + esc(doc.id) + '">نسخ</button>' +
              (f.email ? '<br>الإيميل: ' + esc(f.email) : '') +
              '<br>آخر فتح: ' + (BK.cairoFull(f.lastOpenAt) ? esc(BK.cairoFull(f.lastOpenAt)) + ' (القاهرة)' : '—') +
              '<br>آخر تحديث للملف: ' + esc(BK.fmtDateTime(f.updatedAt)) +
              '<br>أسبوع النقاط: ' + esc(f.weekId || '—') + ' · أسبوع النهارده: ' + esc(BK.weeklyInfo(f).now) +
            '</div>' +
          '</div>' +
          '<div style="text-align:left">' + statusLine + '</div>' +
        '</div>' +
        '<div class="stat-grid mt14" style="margin-bottom:0">' +
          '<div class="stat" style="box-shadow:none;border:1px solid var(--line)"><div class="k">السنة</div><div class="v" style="font-size:15px">' + esc(BK.YEAR_NAMES[f.year] || f.year || '—') + '</div></div>' +
          '<div class="stat" style="box-shadow:none;border:1px solid var(--line)"><div class="k">المسار</div><div class="v" style="font-size:15px">' + esc(BK.TRACK_NAMES[f.track] || f.track || '—') + '</div></div>' +
          '<div class="stat" style="box-shadow:none;border:1px solid var(--line)"><div class="k">النقاط</div><div class="v" style="font-size:15px">' + (f.points || 0) + ' <span class="small muted">· أسبوعي ' + BK.weeklyInfo(f).value + '</span></div></div>' +
          '<div class="stat" style="box-shadow:none;border:1px solid var(--line)"><div class="k">آخر فتح</div><div class="v" style="font-size:15px">' + (BK.cairoFull(f.lastOpenAt) ? esc(BK.cairoFull(f.lastOpenAt)) : '<span class="muted">—</span>') + '</div></div>' +
        '</div>' +
      '</div>' +

      '<div class="card">' +
        '<h3>' + (isPlus ? 'تمديد بلس' : 'تفعيل بلس') + '</h3>' +
        '<p class="hint">اختار المدة، والتاريخ بيتحسب لوحده. التفعيل بيسري من أول اليوم لحد آخر اليوم المحدد.</p>' +
        '<div class="chip-row" id="act-durations">' +
          ['m1', 'term', 'm6', 'y1', 'custom'].map((k) =>
            '<button class="chip' + (st.duration === k ? ' on' : '') + '" data-dur="' + k + '">' + esc(durationLabel(k)) + '</button>'
          ).join('') +
        '</div>' +
        '<div class="field mt14' + (st.duration === 'custom' ? '' : ' hidden') + '" id="act-custom-wrap">' +
          '<label for="act-custom">التاريخ المطلوب</label>' +
          '<input class="input" type="date" id="act-custom" value="' + esc(st.custom || BK.addMonths(1)) + '">' +
        '</div>' +
        '<div class="alert info small" id="act-target">' +
          (target ? (isPlus ? 'هيتمد لحد ' : 'هيتفعّل لحد ') + '<b>' + esc(BK.fmtDate(target)) + '</b>' : 'اختار تاريخ') +
        '</div>' +
        '<div class="actions">' +
          '<button class="btn gold" id="act-go">' + (isPlus ? 'تمديد لحد ' + esc(BK.fmtDate(target)) : 'تفعيل بلس لحد ' + esc(BK.fmtDate(target))) + '</button>' +
          (isPlus ? '<button class="btn ghost" id="act-cancel">إلغاء التفعيل</button>' : '') +
          (BK.can('students.suspend')
            ? (suspended
                ? '<button class="btn success" id="act-unsuspend">تفعيل الحساب</button>'
                : '<button class="btn danger" id="act-suspend">إيقاف الحساب</button>')
            : '') +
        '</div>' +
      '</div>';

    const advBtn = host.querySelector('#act-adv');
    if (advBtn) {
      advBtn.addEventListener('click', () => {
        const box = host.querySelector('#act-adv-box');
        box.classList.toggle('hidden');
        advBtn.textContent = box.classList.contains('hidden') ? 'تفاصيل متقدمة' : 'إخفاء';
      });
    }

    host.querySelectorAll('[data-copy-val]').forEach((b) => {
      b.addEventListener('click', () => {
        navigator.clipboard.writeText(b.getAttribute('data-copy-val')).then(() => BK.toast('اتنسخ', 'ok'), () => {});
      });
    });

    host.querySelectorAll('[data-dur]').forEach((b) => {
      b.addEventListener('click', () => {
        st.duration = b.getAttribute('data-dur');
        if (st.duration === 'custom' && !st.custom) st.custom = BK.addMonths(1);
        renderCard();
      });
    });

    const custom = host.querySelector('#act-custom');
    if (custom) {
      custom.addEventListener('change', () => { st.custom = custom.value; renderCard(); });
    }

    host.querySelector('#act-go').addEventListener('click', async () => {
      // ضغطتين ورا بعض (خصوصًا لو ظهر تحذير) ميعملوش تمديد مرتين
      if (st.lastWriteAt && Date.now() - st.lastWriteAt < 1200) return;
      const t = targetDate(f, st.duration, st.custom);
      if (!t) { BK.toast('اختار تاريخ.', 'err'); return; }
      const btn = host.querySelector('#act-go');
      btn.disabled = true;
      btn.textContent = 'بنحفظ…';
      try {
        await API.patch('users/' + doc.id, { plan: 'plus', planExpiry: t }, ['plan', 'planExpiry']);
        await BK.logAction(isPlus ? 'plan.extend' : 'plan.activate',
          { uid: doc.id, alias: f.alias },
          { plan: f.plan || 'free', planExpiry: f.planExpiry || '' },
          { plan: 'plus', planExpiry: t },
          isPlus ? 'تمديد ' + durationLabel(st.duration) : durationLabel(st.duration));
        f.plan = 'plus';
        f.planExpiry = t;
        st.lastWriteAt = Date.now();
        BK.toast(isPlus ? 'اتمدد لحد ' + BK.fmtDate(t) : 'اتفعّل بلس لحد ' + BK.fmtDate(t), 'ok');
        renderCard();
      } catch (e) {
        btn.disabled = false;
        BK.toast(e.message || 'مش قادر أفعّل.', 'err');
        renderCard();
      }
    });

    const cancelBtn = host.querySelector('#act-cancel');
    if (cancelBtn) {
      cancelBtn.addEventListener('click', () => {
        BK.confirmDialog('إلغاء التفعيل', 'هيرجع حساب «' + (f.alias || '') + '» مجاني فورًا.', 'إلغاء التفعيل', async () => {
          try {
            await API.patch('users/' + doc.id, { plan: 'free', planExpiry: '' }, ['plan', 'planExpiry']);
            await BK.logAction('plan.cancel', { uid: doc.id, alias: f.alias },
              { plan: f.plan, planExpiry: f.planExpiry || '' }, { plan: 'free', planExpiry: '' });
            f.plan = 'free';
            f.planExpiry = '';
            BK.toast('اتلغى التفعيل.', 'ok');
            renderCard();
          } catch (e) {
            BK.toast(e.message || 'مش قادر ألغي.', 'err');
          }
        }, true);
      });
    }

    const suspBtn = host.querySelector('#act-suspend');
    if (suspBtn) {
      suspBtn.addEventListener('click', () => {
        BK.modal({
          title: 'إيقاف حساب — ' + (f.alias || ''),
          body: '<p class="hint" style="margin:0 0 12px">الحساب هيتعلّم موقوف. الإيقاف بيمنع الكتابة في Firestore بعد نشر سطر القواعد الاختياري.</p>' +
                '<div class="field mb0"><label for="act-reason">السبب (اختياري، بيتسجل)</label>' +
                '<input class="input" id="act-reason" placeholder="مثال: تحايل على النقاط"></div>',
          foot: '<button class="btn danger" id="act-susp-ok">إيقاف</button><button class="btn ghost" data-close="1">إلغاء</button>',
          onMount: (root) => {
            root.querySelector('#act-susp-ok').addEventListener('click', async () => {
              const reason = root.querySelector('#act-reason').value.trim();
              try {
                const now = new Date();
                await API.patch('user_flags/' + doc.id, {
                  suspended: true, reason: reason, at: now.toISOString(), atMs: now.getTime(),
                  byEmail: BK.state.session.email || ''
                });
                await BK.logAction('account.suspend', { uid: doc.id, alias: f.alias }, null, { suspended: true }, reason);
                st.flag = { suspended: true, reason: reason };
                BK.closeModal();
                BK.toast('الحساب اتوقف.', 'ok');
                renderCard();
              } catch (e) {
                BK.toast(e.message || 'مش قادر أوقف.', 'err');
              }
            });
          }
        });
      });
    }

    const unBtn = host.querySelector('#act-unsuspend');
    if (unBtn) {
      unBtn.addEventListener('click', async () => {
        try {
          const now = new Date();
          await API.patch('user_flags/' + doc.id, {
            suspended: false, reason: '', at: now.toISOString(), atMs: now.getTime(),
            byEmail: BK.state.session.email || ''
          });
          await BK.logAction('account.unsuspend', { uid: doc.id, alias: f.alias }, { suspended: true }, { suspended: false });
          st.flag = { suspended: false };
          BK.toast('الحساب رجع نشط.', 'ok');
          renderCard();
        } catch (e) {
          BK.toast(e.message || 'مش قادر أفعّل الحساب.', 'err');
        }
      });
    }
  }

  /* ---------------- الشاشة ---------------- */
  BK.registerRoute({
    id: 'search',
    title: 'التفعيل',
    icon: 'search',
    roles: ['owner', 'admin', 'support'],
    render: async function (content) {
      const st = A();
      content.innerHTML =
        '<div class="page-head"><div><h2>تفعيل بلس</h2>' +
          '<p>اكتب الآي دي اللي الطالب بعته على واتساب، أو اسمه.</p></div></div>' +
        '<div class="card">' +
          '<div class="toolbar" style="margin-bottom:0">' +
            '<div class="search" style="flex:1 1 320px">' +
              '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>' +
              '<input class="input" id="act-q" placeholder="الآي دي (٦ أرقام) أو اسم الطالب" autocomplete="off" style="padding:14px 40px 14px 13px;font-size:16px">' +
            '</div>' +
            '<button class="btn" id="act-find" style="padding:13px 22px">بحث</button>' +
          '</div>' +
          '<div id="act-status" class="mt14 small muted"></div>' +
        '</div>' +
        '<div id="act-card"></div>';

      const input = content.querySelector('#act-q');
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') doSearch(); });
      content.querySelector('#act-find').addEventListener('click', doSearch);
      input.focus();

      if (st.doc) renderCard();
    }
  });
})();
