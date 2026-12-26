/* بكالوريانا — لوحة الإدارة: سجل التعديلات + إدارة الأدمنز. */
(function () {
  'use strict';

  const BK = window.BK;
  const API = window.BKAPI;
  const esc = BK.esc;

  const ACTION_LABELS = {
    'plan.activate': 'تفعيل بلس',
    'plan.cancel': 'إلغاء بلس',
    'account.suspend': 'إيقاف حساب',
    'account.unsuspend': 'تفعيل حساب',
    'config.update': 'تعديل الإعدادات',
    'banner.update': 'تعديل الإعلان',
    'banner.clear': 'مسح الإعلان',
    'students.export': 'تصدير CSV',
    'admin.invite': 'دعوة أدمن',
    'admin.update': 'تعديل أدمن',
    'admin.remove': 'حذف أدمن'
  };

  function actionLabel(a) { return ACTION_LABELS[a] || a || '—'; }

  function parseJson(txt) {
    if (!txt) return null;
    try { return JSON.parse(txt); } catch (_) { return null; }
  }

  /** يترجم قبل/بعد لأرقام مفهومة بدل JSON خام. */
  function describe(f, which) {
    const raw = which === 'before' ? f.before : f.after;
    const o = parseJson(raw);
    if (!o) return raw || '—';
    const parts = [];
    if ('plan' in o) {
      parts.push(o.plan === 'plus' ? 'بلس' : 'مجاني');
      if (o.plan === 'plus' && o.planExpiry) parts.push('لحد ' + BK.fmtDate(o.planExpiry));
    }
    if ('suspended' in o) parts.push(o.suspended ? 'موقوف' : 'نشط');
    if ('premiumEnabled' in o) parts.push('بلس ' + (o.premiumEnabled ? 'مفتوح' : 'مقفول'));
    if ('supportWhatsApp' in o) parts.push('الدعم ' + o.supportWhatsApp);
    if ('title' in o) parts.push(o.title ? ('«' + o.title + '»') : 'بدون إعلان');
    if ('until' in o) parts.push('لحد ' + BK.fmtDate(o.until));
    if ('role' in o) parts.push('دور ' + (BK.ROLE_NAMES[o.role] || o.role));
    if ('active' in o) parts.push(o.active ? 'مفعّل' : 'موقوف');
    if ('email' in o) parts.push(o.email);
    if ('count' in o) parts.push(o.count + ' حساب');
    if ('plans' in o && !parts.length) parts.push(o.plans + '');
    if (!parts.length) return raw.length > 60 ? raw.slice(0, 60) + '…' : raw;
    return parts.join(' · ');
  }

  function auditState() {
    if (!BK.state.data.audit) {
      BK.state.data.audit = { rows: [], nextToken: null, loading: false, filter: 'all', q: '' };
    }
    return BK.state.data.audit;
  }

  async function loadAudit(reset) {
    const st = auditState();
    if (st.loading) return;
    st.loading = true;
    renderAuditTable();
    try {
      const res = await API.list('admin_log', {
        pageSize: 50,
        pageToken: reset ? null : st.nextToken,
        orderBy: 'atMs desc'
      });
      st.rows = reset ? res.docs : st.rows.concat(res.docs);
      st.nextToken = res.nextPageToken;
    } catch (e) {
      BK.toast(e.message || 'مش قادر أجيب السجل.', 'err');
    } finally {
      st.loading = false;
      renderAuditTable();
    }
  }

  function auditFiltered() {
    const st = auditState();
    return st.rows.filter((d) => {
      const f = d.fields;
      if (st.filter !== 'all' && f.action !== st.filter) return false;
      if (st.q) {
        const hay = [f.byEmail, f.targetAlias, f.targetUid, f.targetPublicId, f.note, f.action]
          .join(' ').toLowerCase();
        if (hay.indexOf(st.q.toLowerCase()) === -1) return false;
      }
      return true;
    });
  }

  function renderAuditTable() {
    const host = document.getElementById('audit-table');
    if (!host) return;
    const st = auditState();
    if (st.loading && !st.rows.length) {
      host.innerHTML = '<div class="loading-row"><span class="spinner"></span> بنجيب السجل…</div>';
      return;
    }
    const rows = auditFiltered();
    if (!rows.length) {
      host.innerHTML = '<div class="empty"><b>السجل فاضي</b>أي عملية إدارية من هنا هتتسجل هنا.</div>';
      return;
    }
    host.innerHTML =
      '<div class="table-wrap"><table><thead><tr>' +
        '<th>الوقت</th><th>الأدمن</th><th>العملية</th><th>الطالب</th><th>قبل</th><th>بعد</th><th>ملاحظة</th>' +
      '</tr></thead><tbody>' +
      rows.map((d) => {
        const f = d.fields;
        return '<tr>' +
          '<td class="nowrap small">' + esc(BK.fmtDateTime(f.at)) + '</td>' +
          '<td class="small"><div>' + esc(f.byEmail || '—') + '</div><div class="cell-sub">' + esc(BK.ROLE_NAMES[f.role] || f.role || '') + '</div></td>' +
          '<td class="nowrap"><b>' + esc(actionLabel(f.action)) + '</b></td>' +
          '<td class="small">' + (f.targetAlias
            ? '<div>' + esc(f.targetAlias) + '</div><div class="cell-sub mono">' + esc(f.targetPublicId || '') + '</div>'
            : '<span class="muted">—</span>') + '</td>' +
          '<td class="small muted wrap-any" style="max-width:200px">' + esc(describe(f, 'before')) + '</td>' +
          '<td class="small wrap-any" style="max-width:200px">' + esc(describe(f, 'after')) + '</td>' +
          '<td class="small muted wrap-any" style="max-width:150px">' + esc(f.note || '—') + '</td>' +
        '</tr>';
      }).join('') +
      '</tbody></table></div>' +
      (st.nextToken ? '<div class="mt14"><button class="btn ghost" id="audit-more">تحميل المزيد</button></div>' : '');
    const more = document.getElementById('audit-more');
    if (more) more.addEventListener('click', () => loadAudit(false));
  }

  BK.registerRoute({
    id: 'audit',
    title: 'سجل التعديلات',
    icon: 'history',
    roles: ['owner', 'admin'],
    render: async function (content) {
      const st = auditState();
      content.innerHTML =
        '<div class="page-head"><div><h2>سجل التعديلات</h2>' +
          '<p>كل عملية إدارية: مين عملها، إمتى، وإيه اللي اتغيّر.</p></div>' +
          '<div class="grow"></div><button class="btn ghost" id="audit-refresh">تحديث</button></div>' +
        '<div class="card">' +
          '<div class="toolbar">' +
            '<div class="search">' +
              '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>' +
              '<input class="input" id="audit-q" placeholder="بحث في السجل (إيميل، اسم طالب، ملاحظة)" value="' + esc(st.q) + '">' +
            '</div>' +
            '<select class="select" id="audit-filter" style="width:auto">' +
              '<option value="all">كل العمليات</option>' +
              Object.keys(ACTION_LABELS).map((k) =>
                '<option value="' + k + '"' + (st.filter === k ? ' selected' : '') + '>' + esc(ACTION_LABELS[k]) + '</option>'
              ).join('') +
            '</select>' +
          '</div>' +
          '<div id="audit-table"></div>' +
        '</div>';

      const q = content.querySelector('#audit-q');
      const filter = content.querySelector('#audit-filter');
      q.addEventListener('input', () => { st.q = q.value.trim(); renderAuditTable(); });
      filter.addEventListener('change', () => { st.filter = filter.value; renderAuditTable(); });
      content.querySelector('#audit-refresh').addEventListener('click', () => loadAudit(true));
      await loadAudit(true);
    }
  });

  /* ---------------- الأدمنز ---------------- */
  function adminsState() {
    if (!BK.state.data.admins) BK.state.data.admins = { rows: [], invites: [], loading: false };
    return BK.state.data.admins;
  }

  async function loadAdmins() {
    const st = adminsState();
    st.loading = true;
    renderAdmins();
    try {
      const res = await API.list('admins', { pageSize: 100 });
      st.rows = res.docs;
      let inv = [];
      try {
        const r2 = await API.list('admin_invites', { pageSize: 100 });
        inv = r2.docs;
      } catch (_) { inv = []; }
      st.invites = inv;
    } catch (e) {
      BK.toast(e.message || 'مش قادر أجيب الأدمنز.', 'err');
    } finally {
      st.loading = false;
      renderAdmins();
    }
  }

  function renderAdmins() {
    const host = document.getElementById('admins-table');
    if (!host) return;
    const st = adminsState();
    if (st.loading && !st.rows.length) {
      host.innerHTML = '<div class="loading-row"><span class="spinner"></span> بنجيب الأدمنز…</div>';
      return;
    }
    const me = BK.state.session.uid;
    host.innerHTML =
      '<div class="table-wrap"><table><thead><tr>' +
        '<th>الإيميل</th><th>الاسم</th><th>الدور</th><th>الحالة</th><th>آخر ظهور</th><th>إجراءات</th>' +
      '</tr></thead><tbody>' +
      st.rows.map((d) => {
        const f = d.fields;
        const self = d.id === me;
        // مستند المالك ممكن يكون فيه role بس: الإيميل والاسم بنجيبهم من الجلسة لنفسه
        const rowEmail = f.email || (self && BK.state.session && BK.state.session.email) || '—';
        const rowName = f.name || (self && BK.state.admin && BK.state.admin.fields.name) || '—';
        return '<tr>' +
          '<td class="mono small">' + esc(rowEmail) + (self ? ' <span class="badge muted">إنت</span>' : '') + '</td>' +
          '<td>' + esc(rowName) + '</td>' +
          '<td><span class="badge ' + (f.role === 'owner' ? 'plus' : 'free') + '">' + esc(BK.ROLE_NAMES[f.role] || f.role) + '</span></td>' +
          '<td>' + (BK.isActiveAdmin(d) ? '<span class="badge ok">شغال</span>' : '<span class="badge suspended">موقوف</span>') + '</td>' +
          '<td class="small muted nowrap">' + esc(f.lastSeenAt ? BK.relTime(f.lastSeenAt) : '—') + '</td>' +
          '<td><div class="actions">' +
            '<select class="select sm" data-role-for="' + esc(d.id) + '" style="width:auto;padding:5px 8px;font-size:12.5px"' + (self ? ' disabled' : '') + '>' +
              ['owner', 'admin', 'support'].map((r) =>
                '<option value="' + r + '"' + (f.role === r ? ' selected' : '') + '>' + esc(BK.ROLE_NAMES[r]) + '</option>'
              ).join('') +
            '</select>' +
            '<button class="btn ' + (BK.isActiveAdmin(d) ? 'ghost' : 'success') + ' sm" data-toggle="' + esc(d.id) + '"' + (self ? ' disabled' : '') + '>' +
              (BK.isActiveAdmin(d) ? 'إيقاف' : 'تفعيل') + '</button>' +
            '<button class="btn danger sm" data-del="' + esc(d.id) + '"' + (self ? ' disabled' : '') + '>حذف</button>' +
          '</div></td>' +
        '</tr>';
      }).join('') +
      '</tbody></table></div>' +
      (st.invites.length
        ? '<h3 class="mt14">دعوات لسه مسجلتش دخول</h3>' +
          '<div class="table-wrap mt8"><table><thead><tr><th>الإيميل</th><th>الدور</th><th>اتعملت</th><th></th></tr></thead><tbody>' +
          st.invites.map((d) => {
            const f = d.fields;
            return '<tr><td class="mono small">' + esc(f.email || d.id) + '</td>' +
              '<td><span class="badge free">' + esc(BK.ROLE_NAMES[f.role] || f.role) + '</span></td>' +
              '<td class="small muted">' + esc(BK.fmtDate(f.createdAt)) + '</td>' +
              '<td><button class="btn ghost sm" data-del-invite="' + esc(d.id) + '">إلغاء الدعوة</button></td></tr>';
          }).join('') +
          '</tbody></table></div>'
        : '');

    host.querySelectorAll('[data-role-for]').forEach((sel) => {
      sel.addEventListener('change', async () => {
        const uid = sel.getAttribute('data-role-for');
        const doc = st.rows.find((r) => r.id === uid);
        if (!doc) return;
        const before = doc.fields.role;
        try {
          await API.patch('admins/' + uid, { role: sel.value }, ['role']);
          await BK.logAction('admin.update', null, { uid: uid, email: doc.fields.email, role: before }, { role: sel.value });
          doc.fields.role = sel.value;
          BK.toast('الدور اتغيّر', 'ok');
        } catch (e) {
          sel.value = before;
          BK.toast(e.message || 'مش قادر أغيّر الدور.', 'err');
        }
      });
    });

    host.querySelectorAll('[data-toggle]').forEach((b) => {
      b.addEventListener('click', async () => {
        const uid = b.getAttribute('data-toggle');
        const doc = st.rows.find((r) => r.id === uid);
        if (!doc) return;
        const next = !BK.isActiveAdmin(doc);
        try {
          await API.patch('admins/' + uid, { active: next }, ['active']);
          await BK.logAction('admin.update', null, { uid: uid, email: doc.fields.email, active: BK.isActiveAdmin(doc) }, { active: next });
          doc.fields.active = next;
          renderAdmins();
          BK.toast(next ? 'الأدمن اتفعّل' : 'الأدمن اتوقف', 'ok');
        } catch (e) {
          BK.toast(e.message || 'مش قادر أغيّر الحالة.', 'err');
        }
      });
    });

    host.querySelectorAll('[data-del]').forEach((b) => {
      b.addEventListener('click', () => {
        const uid = b.getAttribute('data-del');
        const doc = st.rows.find((r) => r.id === uid);
        if (!doc) return;
        const owners = st.rows.filter((r) => r.fields.role === 'owner' && BK.isActiveAdmin(r)).length;
        if (doc.fields.role === 'owner' && owners <= 1) {
          BK.toast('مش قادر تحذف آخر مالك.', 'err');
          return;
        }
        BK.confirmDialog('حذف أدمن', 'هيتشال «' + (doc.fields.email || '') + '» من اللوحة. حساب Firebase بتاعه مش بيتأثر.', 'حذف', async () => {
          try {
            await API.remove('admins/' + uid);
            await BK.logAction('admin.remove', null, { uid: uid, email: doc.fields.email, role: doc.fields.role }, null);
            await loadAdmins();
            BK.toast('اتحذف', 'ok');
          } catch (e) {
            BK.toast(e.message || 'مش قادر أحذف.', 'err');
          }
        }, true);
      });
    });

    host.querySelectorAll('[data-del-invite]').forEach((b) => {
      b.addEventListener('click', async () => {
        const id = b.getAttribute('data-del-invite');
        try {
          await API.remove('admin_invites/' + id);
          await loadAdmins();
          BK.toast('الدعوة اتلغت', 'ok');
        } catch (e) {
          BK.toast(e.message || 'مش قادر ألغي الدعوة.', 'err');
        }
      });
    });
  }

  BK.registerRoute({
    id: 'admins',
    title: 'الأدمنز',
    icon: 'shield',
    roles: ['owner'],
    render: async function (content) {
      content.innerHTML =
        '<div class="page-head"><div><h2>الأدمنز</h2>' +
          '<p>الدعوة بالإيميل: أول ما الشخص يسجل دخول، صلاحيته بتشتغل تلقائيًا.</p></div></div>' +
        '<div class="card">' +
          '<h3>إضافة أدمن</h3>' +
          '<p class="hint">لازم يكون للحساب ده حساب Firebase Authentication (بيتعمل من Firebase Console — اللوحة مش بتنشئ حسابات).</p>' +
          '<div class="grid3">' +
            '<div class="field mb0"><label>الإيميل</label><input class="input mono" id="ad-email" dir="ltr" placeholder="name@example.com"></div>' +
            '<div class="field mb0"><label>الاسم</label><input class="input" id="ad-name" placeholder="اسم الشخص"></div>' +
            '<div class="field mb0"><label>الدور</label><select class="select" id="ad-role">' +
              '<option value="support">دعم — يشوف ويفعّل اشتراكات</option>' +
              '<option value="admin">أدمن — يشوف، يفعّل، ويوقف حسابات</option>' +
              '<option value="owner">مالك — كل حاجة + الأدمنز</option>' +
            '</select></div>' +
          '</div>' +
          '<button class="btn gold mt14" id="ad-add">إضافة بالإيميل</button>' +
        '</div>' +
        '<div class="card"><div id="admins-table"></div></div>';

      content.querySelector('#ad-add').addEventListener('click', async () => {
        const email = content.querySelector('#ad-email').value.trim().toLowerCase();
        const name = content.querySelector('#ad-name').value.trim();
        const role = content.querySelector('#ad-role').value;
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
          BK.toast('اكتب إيميل صح.', 'err');
          return;
        }
        const st = adminsState();
        if (st.rows.some((r) => String(r.fields.email || '').toLowerCase() === email)) {
          BK.toast('الإيميل ده أدمن بالفعل.', 'err');
          return;
        }
        const btn = content.querySelector('#ad-add');
        btn.disabled = true;
        try {
          await API.patch('admin_invites/' + email, {
            email: email,
            name: name,
            role: role,
            createdAt: new Date().toISOString(),
            createdBy: BK.state.session.email || ''
          }, ['email', 'name', 'role', 'createdAt', 'createdBy']);
          await BK.logAction('admin.invite', null, null, { email: email, role: role });
          content.querySelector('#ad-email').value = '';
          content.querySelector('#ad-name').value = '';
          await loadAdmins();
          BK.toast('الدعوة جاهزة — أول دخول للشخص هيفعّلها', 'ok');
        } catch (e) {
          BK.toast(e.message || 'مش قادر أضيف.', 'err');
        } finally {
          btn.disabled = false;
        }
      });

      await loadAdmins();
    }
  });
})();
