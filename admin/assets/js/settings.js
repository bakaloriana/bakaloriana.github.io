/* بكالوريانا — لوحة الإدارة: إعدادات التطبيق + بانر الإعلان (مستند config/app). */
(function () {
  'use strict';

  const BK = window.BK;
  const API = window.BKAPI;
  const esc = BK.esc;

  const SOCIAL_KEYS = [
    { k: 'facebook', t: 'فيسبوك' }, { k: 'tiktok', t: 'تيك توك' },
    { k: 'youtube', t: 'يوتيوب' }, { k: 'instagram', t: 'إنستجرام' },
    { k: 'whatsapp', t: 'واتساب' }, { k: 'telegram', t: 'تليجرام' }, { k: 'x', t: 'إكس (تويتر)' }
  ];

  const DEFAULTS = {
    premiumEnabled: false,
    supportWhatsApp: '201037596907',
    plans: [
      { name: 'مجاني', badge: 'الحالي', price: '', period: '', highlighted: false,
        features: ['أسئلة وامتحانات الوحدات', 'الترتيب العام والأسبوعي', 'شارات الإنجازات', 'المفضلة'] },
      { name: 'بلس', badge: 'قريبًا', price: '50 جنيه شهريًا · 200 جنيه سنويًا', period: '', highlighted: true,
        features: ['كل اللي في المجاني', 'ليالي الامتحان', 'خطط لمّ المتراكم', 'بنك الأخطاء', 'الملخصات التفاعلية'] }
    ],
    transfers: [
      { label: 'فودافون كاش', value: '01037596907', name: '' },
      { label: 'إنستاباي', value: '01029248696', name: '' }
    ],
    social: {}
  };

  function cfg() {
    if (!BK.state.data.config) BK.state.data.config = { doc: null, fields: null };
    return BK.state.data.config;
  }

  async function loadConfig(force) {
    const c = cfg();
    if (c.fields && !force) return c.fields;
    let doc = null;
    try { doc = await API.getDoc('config/app'); } catch (e) { doc = null; }
    c.doc = doc;
    const f = Object.assign({}, DEFAULTS, (doc && doc.fields) || {});
    f.plans = Array.isArray(f.plans) && f.plans.length ? f.plans : DEFAULTS.plans;
    f.transfers = Array.isArray(f.transfers) ? f.transfers : DEFAULTS.transfers;
    f.social = (f.social && typeof f.social === 'object') ? f.social : {};
    c.fields = f;
    return f;
  }

  function planRow(p, i) {
    return '<div class="row-item plan-row" data-i="' + i + '">' +
      '<div class="row-head"><b>خطة ' + (i + 1) + '</b>' +
        '<button class="btn ghost sm" data-remove-plan="' + i + '">حذف</button></div>' +
      '<div class="grid2">' +
        '<div class="field mb0"><label>اسم الخطة</label><input class="input" data-p="name" value="' + esc(p.name || '') + '"></div>' +
        '<div class="field mb0"><label>شارة (اختياري)</label><input class="input" data-p="badge" value="' + esc(p.badge || '') + '" placeholder="مثال: قريبًا"></div>' +
        '<div class="field mb0"><label>السعر</label><input class="input" data-p="price" value="' + esc(p.price || '') + '" placeholder="50 جنيه شهريًا"></div>' +
        '<div class="field mb0"><label>المدة</label><input class="input" data-p="period" value="' + esc(p.period || '') + '" placeholder="شهري / سنوي"></div>' +
      '</div>' +
      '<div class="field mt14 mb0"><label>المميزات (كل ميزة في سطر)</label>' +
        '<textarea class="textarea" data-p="features" rows="4">' + esc((p.features || []).join('\n')) + '</textarea></div>' +
      '<label class="switch mt14"><input type="checkbox" data-p="highlighted"' + (p.highlighted ? ' checked' : '') + '>' +
        '<span class="track"></span><span class="lbl">خطة مميزة (إطار ذهبي)</span></label>' +
    '</div>';
  }

  function transferRow(t, i) {
    return '<div class="row-item transfer-row" data-i="' + i + '">' +
      '<div class="row-head"><b>طريقة تحويل ' + (i + 1) + '</b>' +
        '<button class="btn ghost sm" data-remove-transfer="' + i + '">حذف</button></div>' +
      '<div class="grid3">' +
        '<div class="field mb0"><label>الاسم الظاهر</label><input class="input" data-t="label" value="' + esc(t.label || '') + '" placeholder="فودافون كاش"></div>' +
        '<div class="field mb0"><label>الرقم / العنوان</label><input class="input mono" data-t="value" value="' + esc(t.value || '') + '"></div>' +
        '<div class="field mb0"><label>اسم صاحب الحساب</label><input class="input" data-t="name" value="' + esc(t.name || '') + '"></div>' +
      '</div>' +
    '</div>';
  }

  function renderSettings(content, f) {
    const c = cfg();
    content.innerHTML =
      '<div class="page-head"><div><h2>إعدادات التطبيق</h2>' +
        '<p>بتتحفظ في <span class="mono">config/app</span> وبتوصل للطلبة من غير تحديث نسخة.</p></div>' +
        '<div class="grow"></div>' +
        '<button class="btn gold" id="cfg-save">حفظ التعديلات</button>' +
      '</div>' +
      '<div class="alert warn small">التطبيق بيقرأ المستند ده دلوقتي وبيقف عند القواعد (قراءة config مقفولة). أول ما تنشر قواعد لوحة الإدارة (README) القيم هنا هتشتغل فعليًا.</div>' +
      '<div class="card">' +
        '<h3>مفتاح بلس</h3>' +
        '<p class="hint">ده المفتاح الرئيسي: طول ما هو مقفول، بلس بيظهر «قريبًا» لكل الطلبة حتى لو فعّلت بلس لحد. افتحه لما تبدأ تبيع.</p>' +
        '<label class="switch"><input type="checkbox" id="cfg-premium"' + (f.premiumEnabled ? ' checked' : '') + '>' +
          '<span class="track"></span><span class="lbl">بلس متاح للطلبة (premiumEnabled)</span></label>' +
      '</div>' +
      '<div class="card">' +
        '<h3>رقم الدعم</h3>' +
        '<p class="hint">رقم واتساب بأرقام إنجليزي وكود الدولة، من غير + أو مسافات. التطبيق مفيهوش زر اتصال.</p>' +
        '<div class="field mb0"><label>رقم واتساب الدعم</label>' +
          '<input class="input mono" id="cfg-whatsapp" value="' + esc(f.supportWhatsApp || '') + '" placeholder="201037596907"></div>' +
      '</div>' +
      '<div class="card">' +
        '<h3>الخطط والأسعار</h3>' +
        '<p class="hint">اللي بتظهر في صفحة «الاشتراكات» جوّه التطبيق. لو سبت الأسعار فاضية، بتظهر «السعر مش معلن».</p>' +
        '<div id="cfg-plans">' + f.plans.map(planRow).join('') + '</div>' +
        '<button class="btn ghost sm" id="cfg-add-plan">+ إضافة خطة</button>' +
      '</div>' +
      '<div class="card">' +
        '<h3>طرق التحويل</h3>' +
        '<p class="hint">الأرقام اللي الطالب بيحوّل عليها، وبتظهر تحت «طرق التحويل» بزرار نسخ.</p>' +
        '<div id="cfg-transfers">' + f.transfers.map(transferRow).join('') + '</div>' +
        '<button class="btn ghost sm" id="cfg-add-transfer">+ إضافة طريقة</button>' +
      '</div>' +
      '<div class="card">' +
        '<h3>لينكات السوشيال</h3>' +
        '<p class="hint">بتظهر في «تابعنا». سيب أي خانة فاضية لو مش عايزها تظهر.</p>' +
        '<div class="grid2">' + SOCIAL_KEYS.map((s) =>
          '<div class="field mb0"><label>' + esc(s.t) + '</label>' +
          '<input class="input mono" data-social="' + s.k + '" value="' + esc(f.social[s.k] || '') + '" placeholder="https://"></div>'
        ).join('') + '</div>' +
      '</div>' +
      '<div class="card">' +
        '<h3>حالة المستند</h3>' +
        '<p class="hint mb0">' + (c.doc
          ? 'آخر تحديث: ' + esc(BK.fmtDateTime(c.doc.updateTime))
          : 'المستند لسه مش موجود — أول حفظ هينشئه.') + '</p>' +
      '</div>';

    const plansHost = content.querySelector('#cfg-plans');
    const transfersHost = content.querySelector('#cfg-transfers');

    function renumber() {
      plansHost.querySelectorAll('.plan-row').forEach((row, i) => {
        row.setAttribute('data-i', i);
        row.querySelector('.row-head b').textContent = 'خطة ' + (i + 1);
        const del = row.querySelector('[data-remove-plan]');
        del.setAttribute('data-remove-plan', i);
      });
      transfersHost.querySelectorAll('.transfer-row').forEach((row, i) => {
        row.setAttribute('data-i', i);
        row.querySelector('.row-head b').textContent = 'طريقة تحويل ' + (i + 1);
        const del = row.querySelector('[data-remove-transfer]');
        del.setAttribute('data-remove-transfer', i);
      });
    }

    plansHost.addEventListener('click', (e) => {
      const b = e.target.closest('[data-remove-plan]');
      if (!b) return;
      b.closest('.plan-row').remove();
      renumber();
    });
    transfersHost.addEventListener('click', (e) => {
      const b = e.target.closest('[data-remove-transfer]');
      if (!b) return;
      b.closest('.transfer-row').remove();
      renumber();
    });

    content.querySelector('#cfg-add-plan').addEventListener('click', () => {
      plansHost.insertAdjacentHTML('beforeend', planRow({ name: '', features: [] }, plansHost.children.length));
      renumber();
    });
    content.querySelector('#cfg-add-transfer').addEventListener('click', () => {
      transfersHost.insertAdjacentHTML('beforeend', transferRow({}, transfersHost.children.length));
      renumber();
    });

    content.querySelector('#cfg-save').addEventListener('click', async () => {
      const btn = content.querySelector('#cfg-save');
      btn.disabled = true;
      btn.textContent = 'بنحفظ…';
      try {
        const plans = Array.from(plansHost.querySelectorAll('.plan-row')).map((row) => {
          const val = (sel) => { const el = row.querySelector('[data-p="' + sel + '"]'); return el ? el.value : ''; };
          const feats = val('features').split('\n').map((x) => x.trim()).filter(Boolean);
          return {
            name: val('name').trim(),
            price: val('price').trim(),
            period: val('period').trim(),
            badge: val('badge').trim(),
            features: feats,
            highlighted: !!row.querySelector('[data-p="highlighted"]').checked
          };
        }).filter((p) => p.name);

        const transfers = Array.from(transfersHost.querySelectorAll('.transfer-row')).map((row) => {
          const val = (sel) => { const el = row.querySelector('[data-t="' + sel + '"]'); return el ? el.value.trim() : ''; };
          return { label: val('label'), value: val('value'), name: val('name') };
        }).filter((t) => t.value);

        const social = {};
        content.querySelectorAll('[data-social]').forEach((inp) => {
          const v = inp.value.trim();
          if (v) social[inp.getAttribute('data-social')] = v;
        });

        const fields = {
          premiumEnabled: content.querySelector('#cfg-premium').checked,
          supportWhatsApp: content.querySelector('#cfg-whatsapp').value.replace(/[^\d]/g, ''),
          plans: plans,
          transfers: transfers,
          social: social
        };
        const before = Object.assign({}, cfg().fields);
        await API.patch('config/app', fields, ['premiumEnabled', 'supportWhatsApp', 'plans', 'transfers', 'social']);
        await BK.logAction('config.update', null,
          { premiumEnabled: before.premiumEnabled, supportWhatsApp: before.supportWhatsApp, plans: before.plans.length + ' خطة', transfers: before.transfers.length + ' طريقة' },
          { premiumEnabled: fields.premiumEnabled, supportWhatsApp: fields.supportWhatsApp, plans: fields.plans.length + ' خطة', transfers: fields.transfers.length + ' طريقة' });
        await loadConfig(true);
        BK.toast('الإعدادات اتحفظت', 'ok');
        renderSettings(content, cfg().fields);
      } catch (e) {
        btn.disabled = false;
        btn.textContent = 'حفظ التعديلات';
        BK.toast(e.message || 'مش قادر أحفظ.', 'err');
      }
    });
  }

  BK.registerRoute({
    id: 'settings',
    title: 'إعدادات التطبيق',
    icon: 'settings',
    roles: ['owner', 'admin'],
    render: async function (content) {
      content.innerHTML = '<div class="loading-row"><span class="spinner"></span> بنجيب الإعدادات…</div>';
      try {
        const f = await loadConfig(true);
        renderSettings(content, f);
      } catch (e) {
        content.innerHTML = '<div class="card"><div class="alert error">' + esc(e.message || 'مش قادر أقرا الإعدادات.') + '</div></div>';
      }
    }
  });

  /* ---------------- بانر الإعلان ---------------- */
  BK.registerRoute({
    id: 'banner',
    title: 'بانر الإعلان',
    icon: 'megaphone',
    roles: ['owner', 'admin'],
    render: async function (content) {
      content.innerHTML = '<div class="loading-row"><span class="spinner"></span> بنجيب الإعدادات…</div>';
      let f;
      try { f = await loadConfig(true); } catch (e) {
        content.innerHTML = '<div class="card"><div class="alert error">' + esc(e.message || 'مش قادر أقرأ الإعدادات.') + '</div></div>';
        return;
      }
      content.innerHTML =
        '<div class="page-head"><div><h2>بانر الإعلان</h2>' +
          '<p>إعلان قصير بيظهر جوّه التطبيق — بيتحفظ في <span class="mono">config/app</span>.</p></div>' +
          '<div class="grow"></div><button class="btn gold" id="bn-save">حفظ</button></div>' +
        '<div class="alert warn small">التطبيق الحالي (2.5.7) مش بيرسم بانر لسه — الحقول دي بتتحفظ وبتبقى جاهزة، ولازم تحديث نسخة التطبيق عشان تظهر للطلبة.</div>' +
        '<div class="card">' +
          '<div class="field"><label>العنوان</label>' +
            '<input class="input" id="bn-title" maxlength="80" value="' + esc(f.announcementTitle || '') + '" placeholder="مثال: امتحانات الترم بدأت"></div>' +
          '<div class="field"><label>النص</label>' +
            '<textarea class="textarea" id="bn-body" maxlength="300" placeholder="سطرين بالكتير، واضحين ومباشرين.">' + esc(f.announcementBody || '') + '</textarea></div>' +
          '<div class="field mb0"><label>ظاهر لحد تاريخ</label>' +
            '<input class="input" type="date" id="bn-until" value="' + esc(f.announcementUntil || '') + '">' +
            '<div class="small muted mt8">سيب التاريخ فاضي لو عايز الإعلان يفضل ظاهر لحد ما تمسحه.</div></div>' +
        '</div>' +
        '<div class="card">' +
          '<h3>معاينة</h3><p class="hint">شكل تقريبي زي ما هيظهر في التطبيق.</p>' +
          '<div id="bn-preview" style="border:1px solid #f2dcaa;background:#FFF8E9;border-radius:14px;padding:14px 16px"></div>' +
        '</div>' +
        '<div class="card"><h3>مسح الإعلان</h3>' +
          '<p class="hint">بيخلي البانر يختفي من التطبيق (بعد تحديث النسخة).</p>' +
          '<button class="btn danger sm" id="bn-clear">مسح الإعلان</button></div>';

      const title = content.querySelector('#bn-title');
      const body = content.querySelector('#bn-body');
      const until = content.querySelector('#bn-until');
      const preview = content.querySelector('#bn-preview');

      function paint() {
        const t = title.value.trim();
        const b = body.value.trim();
        if (!t && !b) {
          preview.innerHTML = '<span class="muted small">مفيش إعلان — البانر مش هيظهر.</span>';
          return;
        }
        preview.innerHTML =
          '<div style="font-weight:700;color:#13244A;margin-bottom:6px">' + esc(t || 'بدون عنوان') + '</div>' +
          '<div style="font-size:13.5px;color:#4a5b78;line-height:1.8">' + esc(b).replace(/\n/g, '<br>') + '</div>' +
          (until.value ? '<div class="small muted mt8">لحد ' + esc(BK.fmtDate(until.value)) + '</div>' : '');
      }
      title.addEventListener('input', paint);
      body.addEventListener('input', paint);
      until.addEventListener('input', paint);
      paint();

      content.querySelector('#bn-save').addEventListener('click', async () => {
        const btn = content.querySelector('#bn-save');
        btn.disabled = true;
        btn.textContent = 'بنحفظ…';
        try {
          const fields = {
            announcementTitle: title.value.trim(),
            announcementBody: body.value.trim(),
            announcementUntil: until.value || ''
          };
          await API.patch('config/app', fields, ['announcementTitle', 'announcementBody', 'announcementUntil']);
          await BK.logAction('banner.update', null,
            { title: f.announcementTitle || '' }, { title: fields.announcementTitle, until: fields.announcementUntil });
          f = await loadConfig(true);
          BK.toast('الإعلان اتحفظ', 'ok');
        } catch (e) {
          BK.toast(e.message || 'مش قادر أحفظ.', 'err');
        } finally {
          btn.disabled = false;
          btn.textContent = 'حفظ';
        }
      });

      content.querySelector('#bn-clear').addEventListener('click', () => {
        BK.confirmDialog('مسح الإعلان', 'البانر هيختفي من التطبيق.', 'امسح', async () => {
          try {
            await API.patch('config/app',
              { announcementTitle: '', announcementBody: '', announcementUntil: '' },
              ['announcementTitle', 'announcementBody', 'announcementUntil']);
            await BK.logAction('banner.clear', null, { title: f.announcementTitle || '' }, { title: '' });
            title.value = ''; body.value = ''; until.value = '';
            paint();
            BK.toast('الإعلان اتمسح', 'ok');
          } catch (e) {
            BK.toast(e.message || 'مش قادر أمسح.', 'err');
          }
        }, true);
      });
    }
  });
})();
