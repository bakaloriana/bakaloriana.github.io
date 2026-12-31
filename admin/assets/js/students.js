/* بكالوريانا — لوحة الإدارة: شاشة الطلبة. */
(function () {
  'use strict';

  const BK = window.BK;
  const API = window.BKAPI;
  const esc = BK.esc;

  const PAGE = 50;
  const SCAN_PAGE = 300;
  const SCAN_CAP = 20000;

  function S() {
    if (!BK.state.data.students) {
      BK.state.data.students = {
        rows: [], pageToken: null, nextToken: null, mode: 'recent', query: '',
        loading: false, scanned: 0, total: 0, done: true
      };
    }
    return BK.state.data.students;
  }

  function flagsOf(uid) {
    return (BK.state.data.flags || {})[uid] || null;
  }

  /* ---------------- جلب البيانات ---------------- */
  async function loadRecent(reset) {
    const st = S();
    if (st.loading) return;
    st.loading = true;
    renderTable();
    try {
      const res = await API.list('users', {
        pageSize: PAGE,
        pageToken: reset ? null : st.nextToken,
        orderBy: 'updatedAt desc'
      });
      st.rows = reset ? res.docs : st.rows.concat(res.docs);
      st.nextToken = res.nextPageToken;
      st.mode = 'recent';
      st.query = '';
      st.total = st.rows.length;
      st.done = !res.nextPageToken;
    } catch (e) {
      BK.toast(e.message || 'مش قادر أجيب الطلبة.', 'err');
    } finally {
      st.loading = false;
      renderTable();
    }
  }

  function prefixQuery(q) {
    return {
      where: {
        compositeFilter: {
          op: 'AND',
          filters: [
            { fieldFilter: { field: { fieldPath: 'aliasLower' }, op: 'GREATER_THAN_OR_EQUAL', value: { stringValue: q } } },
            { fieldFilter: { field: { fieldPath: 'aliasLower' }, op: 'LESS_THAN_OR_EQUAL', value: { stringValue: q + '\uf8ff' } } }
          ]
        }
      },
      orderBy: [{ field: { fieldPath: 'aliasLower' }, direction: 'ASCENDING' }],
      limit: 40
    };
  }

  async function searchByName(raw) {
    const st = S();
    // aliasLower في Firestore مفتاح ASCII (aliasKeyOf)، فبنحوّل الاسم العربي قبل البحث.
    const key = BK.aliasKeyOf(raw);
    const q = /^[a-z0-9_-]{2,}$/.test(key) ? key : String(raw).toLowerCase();
    st.loading = true;
    renderTable();
    try {
      let docs = [];
      try {
        docs = await API.runQuery('users', prefixQuery(q));
      } catch (e) {
        // لو Firebase طلب فهرس مركّب: نلف على الكل ونفلتر محليًا.
        docs = await scanAll((d) => String(d.fields.aliasLower || '').indexOf(q) === 0);
      }
      st.rows = docs;
      st.nextToken = null;
      st.mode = 'search';
      st.query = raw;
      st.total = docs.length;
      st.done = true;
      if (!docs.length) BK.toast('مفيش طالب بالاسم ده. جرّب Enter للبحث في كل الأسماء.', 'err');
    } catch (e) {
      BK.toast(e.message || 'البحث فشل.', 'err');
    } finally {
      st.loading = false;
      renderTable();
    }
  }

  /** يلف على كل الطلبة (ترتيب المستندات) ويرجّع اللي يطابق الشرط. */
  async function scanAll(match, onProgress) {
    let token = null;
    let count = 0;
    const out = [];
    do {
      const res = await API.list('users', { pageSize: SCAN_PAGE, pageToken: token });
      for (const d of res.docs) {
        count++;
        if (match(d)) out.push(d);
      }
      token = res.nextPageToken;
      if (onProgress) onProgress(count, out.length);
    } while (token && count < SCAN_CAP);
    return out;
  }

  async function searchById(id) {
    const st = S();
    st.loading = true;
    st.scanning = true;
    st.scanned = 0;
    renderTable();
    try {
      const docs = await scanAll(
        (d) => BK.publicIdOf(d.id) === id || d.id === id,
        (n, hits) => {
          st.scanned = n;
          const p = document.getElementById('scan-progress');
          if (p) p.textContent = 'بندور… اتفحص ' + n + ' حساب، لقينا ' + hits;
        }
      );
      st.rows = docs;
      st.nextToken = null;
      st.mode = 'search';
      st.query = id;
      st.total = docs.length;
      st.done = true;
      if (!docs.length) BK.toast('مفيش حساب بالآي دي ' + id + '.', 'err');
    } catch (e) {
      BK.toast(e.message || 'البحث بالآي دي فشل.', 'err');
    } finally {
      st.loading = false;
      st.scanning = false;
      renderTable();
    }
  }

  async function searchSubstring(q) {
    const st = S();
    st.loading = true;
    st.scanning = true;
    renderTable();
    try {
      const docs = await scanAll(
        (d) => String(d.fields.alias || '').indexOf(q) !== -1 || String(d.fields.aliasLower || '').indexOf(q) !== -1,
        (n) => {
          const p = document.getElementById('scan-progress');
          if (p) p.textContent = 'بندور في كل الأسماء… اتفحص ' + n;
        }
      );
      st.rows = docs;
      st.nextToken = null;
      st.mode = 'search';
      st.query = q;
      st.total = docs.length;
      st.done = true;
      if (!docs.length) BK.toast('مفيش نتائج.', 'err');
    } catch (e) {
      BK.toast(e.message || 'البحث الشامل فشل.', 'err');
    } finally {
      st.loading = false;
      st.scanning = false;
      renderTable();
    }
  }

  /* ---------------- عرض ---------------- */
  function filteredRows() {
    const st = S();
    const f = st.filters || (st.filters = { plan: 'all', year: 'all', track: 'all' });
    return st.rows.filter((d) => {
      const fld = d.fields;
      if (f.year !== 'all' && fld.year !== f.year) return false;
      if (f.track !== 'all' && fld.track !== f.track) return false;
      if (f.plan !== 'all') {
        const ps = BK.planState(fld);
        const flag = flagsOf(d.id);
        if (f.plan === 'suspended') return !!(flag && flag.suspended);
        if (f.plan !== ps.key) return false;
      }
      return true;
    });
  }

  /** الأسبوعي زي ما التطبيق بيعرضه: صفر لو الأسبوع المسجل مش أسبوع النهارده. */
  function weeklyCell(f) {
    const w = BK.weeklyInfo(f);
    if (!w.hasWeek) return 'أسبوعي 0 <span class="muted">· مفيش أسبوع مسجل</span>';
    if (w.stale) {
      return 'أسبوعي 0 <span class="muted">· آخر أسبوع ' + esc(w.storedWeek) + ' (' + w.raw + ')</span>';
    }
    return 'أسبوعي ' + w.value + ' <span class="muted">· أسبوع ' + esc(w.storedWeek) + '</span>';
  }

  function renderTable() {
    const host = document.getElementById('students-table');
    if (!host) return;
    const st = S();
    if (st.loading && !st.rows.length) {
      host.innerHTML = '<div class="loading-row"><span class="spinner"></span> بنجيب الطلبة…</div>' +
        (st.scanning ? '<div class="loading-row" id="scan-progress">بندور…</div>' : '');
      return;
    }
    const rows = filteredRows();
    if (!rows.length) {
      host.innerHTML = '<div class="empty"><b>مفيش طلبة هنا</b>جرّب بحث تاني، أو غيّر الفلاتر.</div>';
      updateMeta();
      return;
    }
    const canSuspend = BK.can('students.suspend');
    host.innerHTML =
      '<div class="table-wrap"><table><thead><tr>' +
        '<th>الطالب</th><th>السنة</th><th>المسار</th><th>النقاط</th><th>الخطة</th><th>آخر فتح</th><th>آخر تحديث للملف</th><th>إجراءات</th>' +
      '</tr></thead><tbody>' +
      rows.map((d) => {
        const f = d.fields;
        const ps = BK.planState(f);
        const flag = flagsOf(d.id);
        const suspended = !!(flag && flag.suspended);
        const badge = suspended
          ? '<span class="badge suspended">موقوف</span>'
          : '<span class="badge ' + ps.key + '">' + esc(ps.label) + '</span>';
        const exp = ps.key === 'plus' && f.planExpiry ? '<div class="cell-sub">لحد ' + esc(BK.fmtDate(f.planExpiry)) + '</div>' : '';
        return '<tr data-uid="' + esc(d.id) + '">' +
          '<td><div class="cell-main">' + esc(f.alias || '—') + '</div>' +
            '<div class="cell-sub mono">الآي دي ' + esc(BK.publicIdOf(d.id)) + '</div></td>' +
          '<td class="nowrap">' + esc(BK.YEAR_NAMES[f.year] || f.year || '—') + '</td>' +
          '<td class="nowrap">' + esc(BK.TRACK_NAMES[f.track] || f.track || '—') + '</td>' +
          '<td class="nowrap"><b>' + (f.points || 0) + '</b><div class="cell-sub">' + weeklyCell(f) + '</div></td>' +
          '<td class="nowrap">' + badge + exp + '</td>' +
          '<td class="nowrap">' + (BK.cairoShort(f.lastOpenAt)
            ? '<span title="' + esc(BK.cairoFull(f.lastOpenAt)) + ' (بتوقيت القاهرة)">' + esc(BK.cairoShort(f.lastOpenAt)) + '</span>'
            : '<span class="muted">—</span>') + '</td>' +
          '<td class="nowrap">' + esc(BK.relTime(f.updatedAt)) + '</td>' +
          '<td><div class="actions">' +
            '<button class="btn ghost sm" data-act="details" data-uid="' + esc(d.id) + '">تفاصيل</button>' +
            (ps.key === 'free' || ps.key === 'expired'
              ? '<button class="btn gold sm" data-act="plan" data-uid="' + esc(d.id) + '">تفعيل بلس</button>'
              : '<button class="btn ghost sm" data-act="cancel" data-uid="' + esc(d.id) + '">إلغاء بلس</button>') +
            (canSuspend
              ? '<button class="btn ' + (suspended ? 'success' : 'danger') + ' sm" data-act="' + (suspended ? 'unsuspend' : 'suspend') + '" data-uid="' + esc(d.id) + '">' + (suspended ? 'تفعيل' : 'إيقاف') + '</button>'
              : '') +
          '</div></td>' +
        '</tr>';
      }).join('') +
      '</tbody></table></div>';

    host.querySelectorAll('[data-act]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        const uid = b.getAttribute('data-uid');
        const act = b.getAttribute('data-act');
        const doc = st.rows.find((r) => r.id === uid);
        if (!doc) return;
        if (act === 'details') openDetails(doc);
        else if (act === 'plan') openPlan(doc);
        else if (act === 'cancel') cancelPlan(doc);
        else if (act === 'suspend') openSuspend(doc);
        else if (act === 'unsuspend') unsuspend(doc);
      });
    });
    updateMeta();
  }

  function updateMeta() {
    const el = document.getElementById('students-meta');
    if (!el) return;
    const st = S();
    const shown = filteredRows().length;
    let text = 'معروض ' + shown + ' حساب';
    if (st.mode === 'recent') text += ' · مرتبين بآخر تحديث للملف';
    if (st.mode === 'search') text += ' · نتيجة بحث';
    el.textContent = text;
  }

  /* ---------------- النوافذ ---------------- */
  async function loadFlag(uid) {
    try {
      const doc = await API.getDoc('user_flags/' + uid);
      BK.state.data.flags = BK.state.data.flags || {};
      BK.state.data.flags[uid] = doc ? doc.fields : null;
      return doc ? doc.fields : null;
    } catch (_) { return null; }
  }

  async function openDetails(doc) {
    const f = doc.fields;
    const flag = await loadFlag(doc.id);
    const ps = BK.planState(f);
    const suspended = !!(flag && flag.suspended);
    BK.modal({
      title: 'بيانات الطالب',
      wide: true,
      body:
        '<div class="kv">' +
          '<div class="k">الاسم</div><div class="v">' + esc(f.alias || '—') + '</div>' +
          '<div class="k">الآي دي</div><div class="v mono">' + esc(BK.publicIdOf(doc.id)) + '<button class="copy-mini" data-copyv="' + esc(BK.publicIdOf(doc.id)) + '">نسخ</button></div>' +
          '<div class="k">UID</div><div class="v mono" style="font-size:12px">' + esc(doc.id) + '<button class="copy-mini" data-copyv="' + esc(doc.id) + '">نسخ</button></div>' +
          '<div class="k">السنة</div><div class="v">' + esc(BK.YEAR_NAMES[f.year] || f.year || '—') + '</div>' +
          '<div class="k">المسار</div><div class="v">' + esc(BK.TRACK_NAMES[f.track] || f.track || '—') + '</div>' +
          '<div class="k">النقاط</div><div class="v">' + (f.points || 0) + '</div>' +
          '<div class="k">نقاط الأسبوع</div><div class="v">' + BK.weeklyInfo(f).value +
            (BK.weeklyInfo(f).stale
              ? ' <span class="small muted">(أسبوع ' + esc(BK.weeklyInfo(f).storedWeek || '—') + ' فيه ' + BK.weeklyInfo(f).raw + ' — مش أسبوع النهارده ' + esc(BK.weeklyInfo(f).now) + ')</span>'
              : ' <span class="small muted">(أسبوع ' + esc(BK.weeklyInfo(f).now) + ')</span>') + '</div>' +
          '<div class="k">الخطة</div><div class="v">' + esc(ps.label) + (f.planExpiry ? ' · لحد ' + esc(BK.fmtDate(f.planExpiry)) : (ps.key === 'plus' ? ' · مفتوح' : '')) + '</div>' +
          '<div class="k">الحالة</div><div class="v">' + (suspended ? '<span class="badge suspended">موقوف</span>' + (flag.reason ? ' <span class="small muted">(' + esc(flag.reason) + ')</span>' : '') : '<span class="badge ok">نشط</span>') + '</div>' +
          '<div class="k">آخر فتح</div><div class="v">' + (BK.cairoFull(f.lastOpenAt)
            ? esc(BK.cairoFull(f.lastOpenAt)) + ' <span class="small muted">(بتوقيت القاهرة)</span>'
            : '<span class="muted">—</span>') + '</div>' +
          '<div class="k">آخر تحديث للملف</div><div class="v">' + esc(BK.fmtDateTime(f.updatedAt)) + '</div>' +
        '</div>',
      foot:
        (ps.key === 'plus'
          ? '<button class="btn ghost" id="d-cancel">إلغاء بلس</button>'
          : '<button class="btn gold" id="d-plan">تفعيل بلس</button>') +
        (BK.can('students.suspend')
          ? (suspended
              ? '<button class="btn success" id="d-unsuspend">تفعيل الحساب</button>'
              : '<button class="btn danger" id="d-suspend">إيقاف الحساب</button>')
          : '') +
        '<button class="btn ghost" data-close="1">إغلاق</button>',
      onMount: (root) => {
        root.querySelectorAll('[data-copyv]').forEach((b) => {
          b.addEventListener('click', () => {
            navigator.clipboard.writeText(b.getAttribute('data-copyv')).then(() => BK.toast('اتنسخ', 'ok'), () => {});
          });
        });
        const bind = (id, fn) => { const el = root.querySelector('#' + id); if (el) el.addEventListener('click', fn); };
        bind('d-plan', () => { BK.closeModal(); openPlan(doc); });
        bind('d-cancel', () => { BK.closeModal(); cancelPlan(doc); });
        bind('d-suspend', () => { BK.closeModal(); openSuspend(doc); });
        bind('d-unsuspend', () => { BK.closeModal(); unsuspend(doc); });
      }
    });
  }

  function openPlan(doc) {
    const f = doc.fields;
    BK.modal({
      title: 'تفعيل بلس — ' + (f.alias || ''),
      body:
        '<p class="hint" style="margin:0 0 12px">اختار المدة. التاريخ بيتحسب من النهارده، والتطبيق بيفتح بلس لحد آخر اليوم ده.</p>' +
        '<div class="chip-row" id="plan-presets">' +
          '<button class="chip on" data-m="1">شهر</button>' +
          '<button class="chip" data-m="3">٣ شهور</button>' +
          '<button class="chip" data-m="6">٦ شهور</button>' +
          '<button class="chip" data-m="12">سنة</button>' +
          '<button class="chip" data-m="0">بدون تاريخ انتهاء</button>' +
        '</div>' +
        '<div class="field mt14"><label for="plan-date">تاريخ الانتهاء</label>' +
          '<input class="input" type="date" id="plan-date" value="' + esc(BK.addMonths(1)) + '"></div>' +
        '<div class="alert info small" id="plan-preview"></div>',
      foot: '<button class="btn gold" id="plan-ok">تفعيل</button><button class="btn ghost" data-close="1">إلغاء</button>',
      onMount: (root) => {
        const dateInput = root.querySelector('#plan-date');
        const preview = root.querySelector('#plan-preview');
        const chips = Array.from(root.querySelectorAll('#plan-presets .chip'));
        function setPreview() {
          const v = dateInput.value;
          preview.textContent = v
            ? 'بلس شغال لحد ' + BK.fmtDate(v) + ' (آخر يوم كامل).'
            : 'بلس مفتوح بدون تاريخ انتهاء — هيفضل شغال لحد ما تلغيه.';
        }
        chips.forEach((c) => {
          c.addEventListener('click', () => {
            chips.forEach((x) => x.classList.remove('on'));
            c.classList.add('on');
            const m = parseInt(c.getAttribute('data-m'), 10);
            dateInput.value = m === 0 ? '' : BK.addMonths(m);
            setPreview();
          });
        });
        dateInput.addEventListener('input', () => { chips.forEach((x) => x.classList.remove('on')); setPreview(); });
        setPreview();
        root.querySelector('#plan-ok').addEventListener('click', async () => {
          const btn = root.querySelector('#plan-ok');
          btn.disabled = true;
          btn.textContent = 'بنفعّل…';
          try {
            await API.patch('users/' + doc.id, { plan: 'plus', planExpiry: dateInput.value || '' }, ['plan', 'planExpiry']);
            await BK.logAction('plan.activate', { uid: doc.id, alias: f.alias },
              { plan: f.plan || 'free', planExpiry: f.planExpiry || '' },
              { plan: 'plus', planExpiry: dateInput.value || '' });
            BK.closeModal();
            BK.toast('اتفعّل بلس لـ ' + (f.alias || 'الطالب'), 'ok');
            doc.fields.plan = 'plus';
            doc.fields.planExpiry = dateInput.value || '';
            renderTable();
          } catch (e) {
            btn.disabled = false;
            btn.textContent = 'تفعيل';
            BK.toast(e.message || 'مش قادر أفعّل.', 'err');
          }
        });
      }
    });
  }

  function cancelPlan(doc) {
    const f = doc.fields;
    BK.confirmDialog('إلغاء بلس', 'هيترجع حساب «' + (f.alias || '') + '» مجاني فورًا.', 'إلغاء بلس', async () => {
      try {
        await API.patch('users/' + doc.id, { plan: 'free', planExpiry: '' }, ['plan', 'planExpiry']);
        await BK.logAction('plan.cancel', { uid: doc.id, alias: f.alias },
          { plan: f.plan || 'free', planExpiry: f.planExpiry || '' }, { plan: 'free', planExpiry: '' });
        doc.fields.plan = 'free';
        doc.fields.planExpiry = '';
        renderTable();
        BK.toast('اتلغى بلس.', 'ok');
      } catch (e) {
        BK.toast(e.message || 'مش قادر ألغي.', 'err');
      }
    }, true);
  }

  function openSuspend(doc) {
    const f = doc.fields;
    BK.modal({
      title: 'إيقاف حساب — ' + (f.alias || ''),
      body:
        '<p class="hint" style="margin:0 0 12px">الحساب هيتعلّم «موقوف» في اللوحة. الإيقاف بيمنع الكتابة في Firestore بعد ما تنشر سطر القواعد الاختياري (README).</p>' +
        '<div class="field"><label for="susp-reason">السبب (اختياري، بيتسجل)</label>' +
          '<input class="input" id="susp-reason" placeholder="مثال: تحايل على النقاط"></div>',
      foot: '<button class="btn danger" id="susp-ok">إيقاف الحساب</button><button class="btn ghost" data-close="1">إلغاء</button>',
      onMount: (root) => {
        root.querySelector('#susp-ok').addEventListener('click', async () => {
          const reason = root.querySelector('#susp-reason').value.trim();
          const btn = root.querySelector('#susp-ok');
          btn.disabled = true;
          try {
            const now = new Date();
            await API.patch('user_flags/' + doc.id, {
              suspended: true,
              reason: reason,
              at: now.toISOString(),
              atMs: now.getTime(),
              byEmail: BK.state.session.email || ''
            });
            await BK.logAction('account.suspend', { uid: doc.id, alias: f.alias }, null, { suspended: true }, reason);
            BK.state.data.flags = BK.state.data.flags || {};
            BK.state.data.flags[doc.id] = { suspended: true, reason: reason };
            BK.closeModal();
            renderTable();
            BK.toast('الحساب اتوقف.', 'ok');
          } catch (e) {
            btn.disabled = false;
            BK.toast(e.message || 'مش قادر أوقف الحساب.', 'err');
          }
        });
      }
    });
  }

  function unsuspend(doc) {
    const f = doc.fields;
    BK.confirmDialog('تفعيل الحساب', 'هيرجع «' + (f.alias || '') + '» طبيعي.', 'تفعيل', async () => {
      try {
        const now = new Date();
        await API.patch('user_flags/' + doc.id, {
          suspended: false,
          reason: '',
          at: now.toISOString(),
          atMs: now.getTime(),
          byEmail: BK.state.session.email || ''
        });
        await BK.logAction('account.unsuspend', { uid: doc.id, alias: f.alias }, { suspended: true }, { suspended: false });
        BK.state.data.flags = BK.state.data.flags || {};
        BK.state.data.flags[doc.id] = { suspended: false };
        renderTable();
        BK.toast('الحساب رجع نشط.', 'ok');
      } catch (e) {
        BK.toast(e.message || 'مش قادر أفعّل الحساب.', 'err');
      }
    });
  }

  /* ---------------- تصدير CSV ---------------- */
  async function exportCsv() {
    const st = S();
    BK.modal({
      title: 'تصدير CSV',
      body: '<p class="small" style="line-height:1.9">هيتم تصدير <b>كل</b> الطلبة (مش الصفحة المعروضة بس) بكل البيانات. الملف بيفتح في Excel بالعربي.</p>' +
            '<div class="alert info small" id="csv-status">جاهز…</div>',
      foot: '<button class="btn gold" id="csv-ok">ابدأ التصدير</button><button class="btn ghost" data-close="1">إلغاء</button>',
      onMount: (root) => {
        root.querySelector('#csv-ok').addEventListener('click', async () => {
          const btn = root.querySelector('#csv-ok');
          const status = root.querySelector('#csv-status');
          btn.disabled = true;
          try {
            const rows = await scanAll(() => true, (n, hits) => {
              status.textContent = 'بنجمع البيانات… ' + n + ' حساب';
            });
            const header = ['الاسم', 'الآي دي', 'UID', 'السنة', 'المسار', 'النقاط',
              'نقاط الأسبوع (المعروض)', 'نقاط الأسبوع (المخزنة)', 'أسبوع النقاط', 'أسبوع النهارده',
              'الخطة', 'تاريخ الانتهاء', 'موقوف', 'سبب الإيقاف', 'آخر فتح (القاهرة)', 'آخر تحديث للملف'];
            const lines = [header.map(csvCell).join(',')];
            for (const d of rows) {
              const f = d.fields;
              const flag = flagsOf(d.id) || {};
              lines.push([
                f.alias || '', BK.publicIdOf(d.id), d.id,
                BK.YEAR_NAMES[f.year] || f.year || '', BK.TRACK_NAMES[f.track] || f.track || '',
                f.points || 0, BK.weeklyInfo(f).value, BK.weeklyInfo(f).raw,
                f.weekId || '', BK.weeklyInfo(f).now,
                (f.plan || 'free'), f.planExpiry || '',
                flag.suspended ? 'نعم' : 'لا', flag.reason || '',
                BK.cairoIso(f.lastOpenAt), f.updatedAt || ''
              ].map(csvCell).join(','));
            }
            const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'bakaloriana-students-' + BK.todayISO() + '.csv';
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 4000);
            await BK.logAction('students.export', null, null, { count: rows.length });
            status.textContent = 'تم تصدير ' + rows.length + ' حساب.';
            btn.textContent = 'تم';
            BK.toast('الملف نزل', 'ok');
          } catch (e) {
            btn.disabled = false;
            status.textContent = e.message || 'التصدير فشل.';
          }
        });
      }
    });
  }

  function csvCell(v) {
    const s = String(v == null ? '' : v);
    return '"' + s.replace(/"/g, '""') + '"';
  }

  /* ---------------- الشاشة ---------------- */
  BK.registerRoute({
    id: 'students',
    title: 'الطلبة',
    icon: 'users',
    roles: ['owner', 'admin', 'support'],
    render: async function (content) {
      const st = S();
      content.innerHTML =
        '<div class="page-head">' +
          '<div><h2>الطلبة</h2><p id="students-meta">—</p></div>' +
          '<div class="grow"></div>' +
          (BK.can('students.export') ? '<button class="btn ghost" id="st-export">تصدير CSV</button>' : '') +
          '<button class="btn ghost" id="st-refresh">تحديث</button>' +
        '</div>' +
        '<div class="card">' +
          '<div class="toolbar">' +
            '<div class="search">' +
              '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>' +
              '<input class="input" id="st-search" placeholder="اسم الطالب أو الآي دي (٦ أرقام)" autocomplete="off">' +
            '</div>' +
            '<select class="select" id="st-plan" style="width:auto">' +
              '<option value="all">كل الخطط</option><option value="plus">بلس</option>' +
              '<option value="free">مجاني</option><option value="expired">بلس منتهي</option>' +
              '<option value="suspended">موقوف</option>' +
            '</select>' +
            '<select class="select" id="st-year" style="width:auto">' +
              '<option value="all">كل السنوات</option><option value="y1">أولى بكالوريا</option>' +
              '<option value="y2">تانية بكالوريا</option><option value="y3">تالتة ثانوي</option>' +
            '</select>' +
            '<select class="select" id="st-track" style="width:auto">' +
              '<option value="all">كل المسارات</option>' +
              Object.keys(BK.TRACK_NAMES).map((k) => '<option value="' + k + '">' + esc(BK.TRACK_NAMES[k]) + '</option>').join('') +
            '</select>' +
          '</div>' +
          '<div id="students-table"></div>' +
          '<div id="students-more" class="mt14"></div>' +
        '</div>';

      const search = content.querySelector('#st-search');
      let timer = null;
      search.addEventListener('input', () => {
        clearTimeout(timer);
        const q = search.value.trim();
        timer = setTimeout(() => {
          if (!q) { loadRecent(true); return; }
          if (/^\d{6}$/.test(q)) { searchById(q); return; }
          if (q.length >= 2) searchByName(q);
        }, 420);
      });
      search.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          clearTimeout(timer);
          const q = search.value.trim();
          if (!q) loadRecent(true);
          else if (/^\d{6}$/.test(q)) searchById(q);
          else searchSubstring(q);
        }
      });

      const planSel = content.querySelector('#st-plan');
      const yearSel = content.querySelector('#st-year');
      const trackSel = content.querySelector('#st-track');
      function applyFilters() {
        st.filters = { plan: planSel.value, year: yearSel.value, track: trackSel.value };
        renderTable();
      }
      planSel.addEventListener('change', applyFilters);
      yearSel.addEventListener('change', applyFilters);
      trackSel.addEventListener('change', applyFilters);

      content.querySelector('#st-refresh').addEventListener('click', () => {
        search.value = '';
        st.filters = { plan: 'all', year: 'all', track: 'all' };
        planSel.value = 'all'; yearSel.value = 'all'; trackSel.value = 'all';
        loadRecent(true);
      });
      const exp = content.querySelector('#st-export');
      if (exp) exp.addEventListener('click', exportCsv);

      if (!st.rows.length) await loadRecent(true);
      else renderTable();
      renderMore();
    }
  });

  function renderMore() {
    const host = document.getElementById('students-more');
    if (!host) return;
    const st = S();
    if (st.mode === 'recent' && st.nextToken) {
      host.innerHTML = '<button class="btn ghost" id="st-more">تحميل المزيد</button>';
      host.querySelector('#st-more').addEventListener('click', () => loadRecent(false));
    } else {
      host.innerHTML = '';
    }
  }

  // نعيد رسم زر «المزيد» بعد كل تحديث للجدول
  const origRender = renderTable;
  renderTable = function () {
    origRender();
    renderMore();
  };
})();
