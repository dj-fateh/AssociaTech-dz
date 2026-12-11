/* ===================== مسارات العمل والعمليات الإدارية والرقابية ===================== */
window.AT_FLOWS = (() => {
  const U = window.AT_UTILS;
  const P = window.AT_PERMS;
  const S = window.AT_STATE;
  const M = window.AT_MAIL;
  let noticeSelection = new Set();

  const findA = id => window.state.associations.find(a => a.id === id);

  /* ------------ إدارة النماذج المتاحة للأدمن (Model Switching) ------------ */
  async function installDemoModel(modelNum) {
    if (!P.hasPerm("settings.manage")) {
      return window.UI.toast("تنصيب وتبديل النماذج مخصص لمسؤول النظام الإداري فقط.", "err");
    }

    const modelNames = {
      1: "النموذج التجريبي 1: الجمعيات والنشاط الميداني",
      2: "النموذج التجريبي 2: الجمعيات الانتخابية والطعون وتعدد العهدات",
      3: "النموذج التجريبي 3: التغطية الوطنية والمفتشية والأرشيف الشامل"
    };

    const targetName = modelNames[modelNum] || `النموذج رقم ${modelNum}`;
    if (!confirm(`هل أنت محقق من تنصيب «${targetName}»؟\nسيقوم النظام بحذف كافّة المعطيات والأرشيف الحالية لتنصيب هذا النموذج جديداً مع الاحتفاظ بكافة النماذج المتاحة للتبديل بينها دائماً.`)) {
      return;
    }

    // بناء النموذج المطلوب واستبداله في الحالة الحالية
    const newModelData = window.AT_SEED.build(modelNum);
    window.state.associations = newModelData.associations;
    window.state.dossiers = newModelData.dossiers;
    window.state.candidates = newModelData.candidates;
    window.state.appeals = newModelData.appeals;
    window.state.results = newModelData.results;
    window.state.archive = newModelData.archive;
    window.state.fieldReports = newModelData.fieldReports || [];
    window.state.files = newModelData.files || [];
    window.state.auditLogs = newModelData.auditLogs || [];
    window.state.notifications = newModelData.notifications || [];
    window.state.meta.modelName = newModelData.meta.modelName;

    S.logAudit("تنصيب نموذج تجريبي", `تم اعتماد ${targetName} وحذف أسر معطيات النموذج السابق`);
    S.persistLocal();

    window.UI.toast(`جارٍ رفع ${targetName} إلى Realtime Database…`);
    await window.AT_SYNC.flushSessionChanges(true);

    window.App.render();
    window.UI.openModal(
      "تم تنصيب النموذج التجريبي بنجاح",
      `<div class="alert alert-ok">
        <i class="fas fa-circle-check"></i> <b>النموذج النشط حالياً:</b> ${U.esc(targetName)}<br>
        تم مسح معطيات النموذج السابق وتنصيب هذا النموذج ونشره فوراً على Realtime Database.
      </div>
      <p class="small muted">يمكنك الانتقال إلى الإعدادات أو لوحة القيادة لتبديل النموذج إلى خيار آخر متى شئت.</p>`
    );
  }

  async function clearDemoData() {
    if (!P.hasPerm("settings.manage")) return;
    if (!confirm("مسح جميع المعطيات والأرشيف والرجوع إلى النظام النظيف الخالي؟")) return;
    const cleanData = window.AT_SEED.buildClean();
    window.state.associations = [];
    window.state.dossiers = [];
    window.state.candidates = [];
    window.state.appeals = [];
    window.state.results = [];
    window.state.archive = [];
    window.state.fieldReports = [];
    window.state.files = [];
    window.state.auditLogs = [];
    window.state.notifications = [];
    window.state.meta.modelName = cleanData.meta.modelName;

    S.logAudit("تهيئة نظيفة للنظام", "تم مسح جميع البيانات والعودة للوضع الخالي الأول");
    S.persistLocal();
    await window.AT_SYNC.flushSessionChanges(true);
    window.App.render();
    window.UI.toast("تمت التهيئة النظيفة ومسح كافة البيانات.", "ok");
  }

  /* ------------ 1. إدارة الجمعيات ------------ */
  async function createAssoc() {
    if (!P.hasPerm("assoc.create")) return window.UI.toast("غير مخوّل لإنشاء جمعية.", "err");
    const isNat = window.App.isNat();
    const v = await window.UI.formModal({
      title: "تسجيل جمعية رياضية جديدة",
      ok: "تسجيل وتوليد الرمز",
      fields: [
        { id: "name", label: "اسم الجمعية", required: true },
        { id: "w", label: "الولاية", type: "select", options: U.getWilayasList().map(w => [w.slice(0, 2), w]), required: true, value: isNat ? "" : U.wCode(window.currentUser.wilaya) },
        { id: "level", label: "الصفة / المستوى", type: "select", options: [["بلدية", "بلدية"], ["ولائية", "ولائية"], ["رابطة", "رابطة"]] },
        { id: "acc", label: "رقم الاعتماد", required: true },
        { id: "email", label: "البريد الإلكتروني للجمعية", type: "email", required: true }
      ]
    });
    if (!v) return;

    const w = isNat ? U.wCode(v.w) : window.currentUser.wilaya;
    const n = window.state.associations.filter(a => a.wilaya === w).length + 1;
    const id = `club-${w}-${String(n).padStart(2, "0")}-${Math.random().toString(36).slice(2, 4)}`;
    const code = U.genCode(`CLB${w}`);

    window.state.associations.push({
      id, wilaya: w, name: v.name, level: v.level, accreditation: v.acc,
      accessCode: code, email: v.email, status: "نشطة", driveAttachments: []
    });
    window.state.accounts.push({
      username: id, code, role: "CLUB", wilaya: w, name: `جمعية ${v.name}`, assocId: id
    });

    S.logAudit("تسجيل جمعية", `${v.name} (${U.wName(w)})`, w);
    M.sendMail("تسجيل جمعيتكم في AssociaTech-DZ", `الجمعية: ${v.name}\nرمز الدخول السري: ${code}`, { email: v.email, routeKind: "association" }, "ENTITY_REGISTERED");
    await S.saveState({ clubId: id, wilaya: w, governance: true, audit: true });
    window.App.render();
    window.UI.openModal(
      "تم تسجيل الجمعية بنجاح",
      `<div class="alert alert-ok">المعرّف: <b class="ltr">${U.esc(id)}</b><br>تم إخفاء رمز الدخول وإرساله إلى البريد المسجل.</div>
       <p class="small muted">أُرسلت بيانات الدخول إلى <b class="ltr">${U.esc(M.effectiveMail({ email: v.email }))}</b>.</p>`
    );
  }

  async function setAssocStatus(id) {
    if (!P.hasPerm("assoc.status")) return window.UI.toast("غير مخوّل لتعديل حالة الجمعية.", "err");
    const a = findA(id);
    if (!a) return;
    const enforce = P.getSettings().enforceReasonRequired !== false;
    const v = await window.UI.formModal({
      title: `تغيير الحالة الإدارية — ${a.name}`,
      ok: "تطبيق",
      fields: [
        { id: "s", label: "الحالة الجديدة", type: "select", options: [["نشطة", "نشطة"], ["متوقفة", "متوقفة"], ["معاقبة", "معاقبة"]], value: a.status },
        { id: "r", label: "التعليل الكتابي (إجباري)", type: "textarea", required: enforce }
      ]
    });
    if (!v) return;
    a.status = v.s;
    S.logAudit("تغيير حالة جمعية", `${a.name} ← ${v.s}`, a.wilaya, v.r);
    S.notify("تغيير حالة الجمعية", `${a.name}: ${v.s} — ${v.r}`, a.id);
    await S.saveState({ clubId: id, audit: true });
    window.App.render();
    window.UI.toast("تم تحديث الحالة الإدارية وحفظ التعليل.", "ok");
  }

  async function regenCode(id) {
    if (!P.hasPerm("assoc.regen")) return window.UI.toast("غير مخوّل لتجديد الرمز.", "err");
    const a = findA(id);
    if (!a) return;
    const code = U.genCode(`CLB${a.wilaya}`);
    a.accessCode = code;
    const acc = window.state.accounts.find(x => x.assocId === id);
    if (acc) acc.code = code;
    S.logAudit("تجديد رمز جمعية", a.name, a.wilaya);
    M.sendMail(`تجديد رمز الدخول — ${a.name}`, `رمز الدخول الجديد: ${code}`, { email: a.email }, "CODE_REGEN");
    await S.saveState({ clubId: id, wilaya: a.wilaya, governance: true, audit: true });
    window.App.render();
    window.UI.openModal("تم تجديد رمز الدخول", `<div class="alert alert-ok">تم توليد رمز جديد وإرساله إلى البريد المسجل للجمعية.</div>`);
  }

  async function deleteAssoc(id) {
    if (!P.hasPerm("assoc.delete")) return window.UI.toast("غير مخوّل لحذف جمعية.", "err");
    const a = findA(id);
    if (!a) return;
    const r = await window.UI.askReason(`حذف الجمعية نهائياً: ${a.name}`, "يمنع حذف جمعية دون تعليل كتابي يُحفظ في السجل الرقمي.");
    if (r === null) return;
    ["associations", "dossiers", "candidates", "appeals", "results"].forEach(k => {
      window.state[k] = window.state[k].filter(x => (x.assocId || x.id) !== id);
    });
    window.state.accounts = window.state.accounts.filter(x => x.assocId !== id);
    S.logAudit("حذف جمعية", a.name, a.wilaya, r);
    await S.saveState({ deletedClubId: id, wilaya: a.wilaya, governance: true, audit: true });
    window.App.render();
    window.UI.toast("تم حذف الجمعية وتسجيل التعليل في سجل التدقيق.", "ok");
  }

  function viewAssoc(id) {
    const a = findA(id);
    if (!a) return;
    const ds = window.state.dossiers.filter(x => x.assocId === id);
    const fs = M.visibleFiles().filter(f => f.assocId === id);
    const [sl, sc] = U.assocStatus(a.status);
    const lastD = ds.slice(-1)[0];
    const membersEditable = lastD && !["HELD", "ARCHIVED", "ACCREDITED", "CANCELED"].includes(lastD.status);
    const q = S.calculateQuorum(lastD);
    const members = lastD?.members || [];
    const memberRows = members.map((m, index) => {
      const category = window.AT_CONST.MEMBER_CATEGORIES[m.category] || window.AT_CONST.MEMBER_CATEGORIES.GENERAL;
      const paid = m.category === "NON_VOTING"
        ? U.badge("مستثنى من التصويت", "gray")
        : P.hasPerm("members.paid") && membersEditable
          ? `<button type="button" class="paid-toggle-btn ${m.paid ? "is-paid" : "is-unpaid"}" onclick="AT_FLOWS.togglePaid('${U.esc(lastD.id)}',${index})">${m.paid ? "مسدد" : "غير مسدد"}</button>`
          : U.badge(m.paid ? "مسدد" : "غير مسدد", m.paid ? "ok" : "danger");
      return `<tr>
        <td>${P.hasPerm("members.remove") && membersEditable ? `<button type="button" class="btn btn-sm btn-danger" onclick="AT_FLOWS.removeMember('${U.esc(lastD.id)}',${index})">شطب مسبب</button>` : "—"}</td>
        <td><b>${U.esc(m.name)}</b></td>
        <td class="ltr">${U.esc(U.maskNin(m.nin))}</td>
        <td>${U.esc(m.position)} ${U.badge(category.label.split("(")[0].trim(), category.badgeClass)}</td>
        <td>${paid}${m.paymentReceipt?.id ? `<div class="small" style="margin-top:4px"><button type="button" class="btn btn-sm" onclick="AT_MAIL.openFile('${U.esc(m.paymentReceipt.id)}')">عرض وصل التسديد</button></div>` : ""}</td>
      </tr>`;
    });
    const memberActions = `${P.hasPerm("members.import") ? `<button type="button" class="btn btn-blue" onclick="AT_FLOWS.importMembers('${U.esc(id)}')"><i class="fas fa-file-import"></i> استيراد قائمة</button>` : ""}
      ${P.hasPerm("members.add") ? `<button type="button" class="btn btn-primary" onclick="AT_FLOWS.addMember('${U.esc(id)}')"><i class="fas fa-user-plus"></i> إضافة عضو</button>` : ""}`;
    const paidPct = q.votingCount ? Math.round((q.paidVotingCount / q.votingCount) * 100) : 0;
    window.UI.openModal(
      a.name,
      `<dl class="kv">
        <dt>الولاية</dt><dd>${U.esc(U.wName(a.wilaya))}</dd>
        <dt>الصفة</dt><dd>${U.esc(a.level)}</dd>
        <dt>الاعتماد</dt><dd class="ltr">${U.esc(a.accreditation)}</dd>
        <dt>الحالة</dt><dd>${U.badge(sl, sc)}</dd>
        ${a.electionRequired ? `<dt>وضع المكتب المسير</dt><dd>${U.badge("استقالة واجبة — جمعية انتخابية مطلوبة", "danger")}</dd>` : a.executiveBoardStatus === "RENEWED" ? `<dt>وضع المكتب المسير</dt><dd>${U.badge("مكتب جديد معتمد", "ok")}</dd>` : ""}
        <dt>البريد</dt><dd class="ltr">${U.esc(a.email)}</dd>
      </dl>
      <div class="quorum-box" style="margin-top:12px">
        <b>ملخص النصاب (${q.ratioLabel}):</b> مصوّتون مسددون: <b>${q.paidVotingCount}</b> / ${q.votingCount} — النصاب المطلوب: <b>${q.quorumRequired}</b> (حاضرون دون تصويت مستثنون: ${q.nonVotingCount})
        <div class="quorum-bar"><div class="quorum-fill" style="width:${paidPct}%"></div></div>
      </div>
      <div class="panel" style="margin-top:12px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap"><h3>الأعضاء وحساب النصاب (${members.length})</h3><div class="toolbar no-print">${memberActions}</div></div>
        ${window.UI.table(["العمليات", "العضو", "رقم التعريف (NIN)", "الصفة والفئة", "الاشتراك والتصويت"], memberRows, "لا توجد قائمة أعضاء مرتبطة بهذه الجمعية بعد.")}
      </div>
      <h3 style="margin:14px 0 6px">الجمعيات العامة</h3>
      ${window.UI.table(["النوع", "الحالة", "الموعد"], ds.map(x => { const [l, c] = U.gaStatus(x.status); return `<tr><td>${U.gaType(x.type)}</td><td>${U.badge(l, c)}</td><td>${U.esc(x.submittedAt)}</td></tr>`; }), "لا توجد جمعيات عامة.")}
      <h3 style="margin:14px 0 6px">الملفات المرتبطة</h3>
      ${window.UI.table(["الملف", "التصنيف", ""], fs.map(f => `<tr><td>${U.esc(f.name)}</td><td>${U.esc(f.category)}</td><td><button class="btn btn-sm" onclick="AT_MAIL.openFile('${f.id}')">معاينة</button></td></tr>`), "لا توجد ملفات.")}`,
      true
    );
  }

  /* ------------ 2. الأعضاء واستيراد القوائم والنصاب ------------ */
  function ensureActiveDossier(aid) {
    const a = findA(aid);
    if (!a) return null;
    let d = window.state.dossiers.filter(x => x.assocId === aid && !["HELD", "ARCHIVED", "ACCREDITED", "CANCELED"].includes(x.status)).slice(-1)[0];
    if (!d) {
      d = {
        id: `DOS-${aid}-${Date.now().toString(36)}`,
        wilaya: a.wilaya, assocId: a.id, assocName: a.name,
        type: "AGO", status: "PENDING", initialInviteSent: false,
        submittedAt: U.today(), time: "09:30", place: `مقر ${a.name}`,
        agenda: [...window.AT_CONST.MANDATORY_AGENDA_DEFAULTS.AGO],
        members: []
      };
      window.state.dossiers.push(d);
    }
    return d;
  }

  async function addMember(aid) {
    if (!P.hasPerm("members.add")) return window.UI.toast("غير مخوّل لإضافة الأعضاء.", "err");
    const d = ensureActiveDossier(aid);
    if (!d) return;
    const enforce = P.getSettings().enforceReasonRequired !== false;
    const v = await window.UI.formModal({
      title: `إضافة عضو — ${d.assocName}`,
      desc: "الحاضرون دون تصويت (مدرب، طبيب، ممثل الأنصار) يُستثنون تلقائياً من حساب النصاب القانوني.",
      fields: [
        { id: "n", label: "الاسم الكامل", required: true },
        { id: "nin", label: "رقم التعريف الوطني (NIN)", required: true },
        { id: "cat", label: "الفئة", type: "select", options: [
          ["GENERAL", "عضو جمعية عامة (مصوّت)"],
          ["EXECUTIVE", "عضو مكتب تنفيذي (مصوّت)"],
          ["NON_VOTING", "حاضر دون تصويت (مدرب / طبيب / ممثل الأنصار)"]
        ] },
        { id: "p", label: "الصفة / المنصب الدقيق", value: "عضو جمعية عامة", required: true },
        { id: "paid", label: "الاشتراك", type: "checkbox", checkLabel: "مسدد للاشتراك السنوي", value: false },
        { id: "r", label: "التعليل الكتابي للإضافة (إجباري)", type: "textarea", required: enforce }
      ]
    });
    if (!v) return;
    d.members.push({ name: v.n, nin: v.nin, category: v.cat, position: v.p, paid: v.paid });
    S.logAudit("إضافة عضو", `${v.n} (${v.cat}) — ${d.assocName}`, d.wilaya, v.r);
    await S.saveState({ clubId: aid, dossierId: d.id, audit: true });
    window.App.render();
    viewAssoc(aid);
    window.UI.toast("تمت إضافة العضو وتحديث النصاب القانوني.", "ok");
  }

  async function removeMember(did, idx) {
    if (!P.hasPerm("members.remove")) return window.UI.toast("غير مخوّل لشطب الأعضاء.", "err");
    const d = window.state.dossiers.find(x => x.id === did);
    if (!d || !d.members[idx]) return;
    const m = d.members[idx];
    const reason = await window.UI.askReason(`شطب العضو: ${m.name}`, "يمنع شطب أي عضو دون تعليل كتابي يُسجل في سجل العمليات الحساسة.");
    if (reason === null) return;
    d.members.splice(idx, 1);
    S.logAudit("شطب عضو", `${m.name} (${U.maskNin(m.nin)}) — ${d.assocName}`, d.wilaya, reason);
    await S.saveState({ clubId: d.assocId, dossierId: d.id, audit: true });
    window.App.render();
    viewAssoc(d.assocId);
    window.UI.toast("تم شطب العضو وتسجيل التعليل.", "ok");
  }

  async function togglePaid(did, i) {
    if (window.App.role() !== "DJS-BUREAU" || !P.hasPerm("members.paid")) return window.UI.toast("تعديل حالة التسديد من اختصاص مكتب الجمعيات فقط.", "err");
    const d = window.state.dossiers.find(x => x.id === did);
    if (!d || !d.members[i]) return;
    const m = d.members[i];
    const nextPaid = !m.paid;
    const fields = [{ id: "reason", label: `تعليل تغيير حالة التسديد إلى «${nextPaid ? "مسدد" : "غير مسدد"}»`, type: "textarea", required: true }];
    if (nextPaid) fields.push({ id: "receipt", label: "وصل التسديد (إجباري عند اعتماد التسديد)", type: "file", accept: ".pdf,.png,.jpg,.jpeg", required: true });
    const v = await window.UI.formModal({ title: `تحديث تسديد العضو — ${m.name}`, desc: nextPaid ? "أرفق وصل التسديد حتى تُعتمد الحالة كمسدد." : "سيُحفظ التعليل في سجل التدقيق." , ok: "حفظ الحالة", fields });
    if (!v) return;
    let receipt = m.paymentReceipt || null;
    if (nextPaid) {
      const up = await M.uploadCore(v.receipt, {
        subject: `وصل تسديد اشتراك — ${m.name} — ${d.assocName}`,
        category: "وصل تسديد اشتراك",
        toKey: "central",
        assocId: d.assocId,
        dossierId: d.id
      });
      if (up === false) return;
      receipt = up ? { id: up.id, name: up.name, driveId: up.driveId || "" } : null;
      if (!receipt) return window.UI.toast("تعذر إرفاق وصل التسديد، لم تتغير الحالة.", "err");
    }
    m.paid = nextPaid;
    m.paymentReceipt = nextPaid ? receipt : null;
    S.logAudit("تحديث حالة تسديد عضو", `${m.name}: ${m.paid ? "مسدد" : "غير مسدد"} — ${d.assocName}`, d.wilaya, v.reason);
    await S.saveState({ clubId: d.assocId, dossierId: d.id, audit: true });
    window.App.render();
    viewAssoc(d.assocId);
  }

  async function importMembers(aid) {
    if (!P.hasPerm("members.import")) return window.UI.toast("غير مخوّل لاستيراد القوائم.", "err");
    const d = ensureActiveDossier(aid);
    if (!d) return;
    const v = await window.UI.formModal({
      title: `استيراد قائمة أعضاء — ${d.assocName}`,
      desc: "ارفع ملف CSV أو JSON، أو الصق الأسطر بالصيغة: الاسم,NIN,الفئة(EXECUTIVE/GENERAL/NON_VOTING),الصفة,مسدد(1/0)",
      ok: "استيراد وتحديث النصاب",
      fields: [
        { id: "file", label: "ملف CSV أو JSON (اختياري)", type: "file", accept: ".csv,.txt,.json" },
        { id: "text", label: "أو لصق القائمة مباشرة", type: "textarea", placeholder: "أحمد بن صالح,19850401000123456,EXECUTIVE,رئيس الجمعية,1\nكريم مدرب,19800401000555555,NON_VOTING,مدرب,1" },
        { id: "replace", label: "وضع الاستيراد", type: "checkbox", checkLabel: "استبدال القائمة الحالية بدلاً من الإضافة عليها", value: false },
        { id: "r", label: "التعليل / مرجع الإيداع (إجباري)", type: "textarea", required: P.getSettings().enforceReasonRequired !== false }
      ]
    });
    if (!v) return;

    let rawText = v.text || "";
    if (v.file) {
      rawText = await v.file.text();
    }
    if (!rawText.trim()) return window.UI.toast("يرجى إرفاق ملف أو إدخال بيانات الأعضاء.", "err");

    let parsed = [];
    try {
      if (rawText.trim().startsWith("[")) {
        const arr = JSON.parse(rawText);
        parsed = arr.map(x => ({
          name: String(x.name || "").trim(),
          nin: String(x.nin || "").trim(),
          category: ["EXECUTIVE", "GENERAL", "NON_VOTING"].includes(x.category) ? x.category : "GENERAL",
          position: String(x.position || "عضو جمعية عامة").trim(),
          paid: Boolean(x.paid)
        }));
      } else {
        rawText.split(/\r?\n/).map(l => l.trim()).filter(Boolean).forEach((line, idx) => {
          if (idx === 0 && /nin|الاسم|name/i.test(line)) return;
          const cols = line.split(/[;,|\t]/).map(c => c.trim());
          if (!cols[0]) return;
          const catRaw = (cols[2] || "GENERAL").toUpperCase();
          const category = ["EXECUTIVE", "GENERAL", "NON_VOTING"].includes(catRaw) ? catRaw : "GENERAL";
          const paidRaw = String(cols[4] || "").toLowerCase();
          parsed.push({
            name: cols[0],
            nin: cols[1] || "—",
            category,
            position: cols[3] || (category === "NON_VOTING" ? "حاضر دون تصويت" : "عضو جمعية عامة"),
            paid: ["1", "true", "yes", "نعم", "مسدد"].includes(paidRaw)
          });
        });
      }
    } catch {
      return window.UI.toast("تعذر قراءة تنسيق الملف. تأكد من سلامة CSV أو JSON.", "err");
    }

    parsed = parsed.filter(m => m.name);
    if (!parsed.length) return window.UI.toast("لم يتم العثور على أي عضو صالح للاستيراد.", "err");

    if (v.replace) d.members = parsed;
    else d.members.push(...parsed);

    S.logAudit("استيراد قائمة أعضاء", `${d.assocName}: ${parsed.length} عضو`, d.wilaya, v.r);
    await S.saveState({ clubId: aid, dossierId: d.id, audit: true });
    window.App.render();
    viewAssoc(aid);
    window.UI.toast(`تم استيراد ${parsed.length} عضو بنجاح.`, "ok");
  }

  /* ------------ 3. بوابة الجمعيات العامة والتقويم ------------ */
  function renderDossierAttachmentsHtml(assocId, dossier) {
    const dAtts = Array.isArray(dossier?.attachments) ? dossier.attachments : [];
    const portalFiles = (window.state.files || []).filter(f =>
      (dossier?.id && f.dossierId === dossier.id) || f.assocId === assocId
    );
    if (!dAtts.length && !portalFiles.length) {
      return `<div class="small muted">لا توجد وثائق مرفقة بعد.</div>`;
    }
    const items = [
      ...dAtts.map(att => `<li><b>${U.esc(U.maskSensitiveText(att.name))}</b> <span class="badge b-info">${U.esc(att.category || "مرفق التطبيق")}</span> <span class="small muted">(${U.fmtSize(att.size || 0)})</span></li>`),
      ...portalFiles.map(f => `<li><b>${U.esc(U.maskSensitiveText(f.name))}</b> <span class="badge b-ok">${U.esc(f.category)}</span> <button type="button" class="btn btn-sm" onclick="AT_MAIL.openFile('${f.id}')">معاينة</button></li>`)
    ];
    return `<ul style="padding-right:18px;margin:6px 0">${items.join("")}</ul>`;
  }

  async function addDossierFiles(id) {
    if (!P.hasPerm("ga.request")) return window.UI.toast("غير مخوّل لإضافة ملفات إلى الطلب.", "err");
    const d = window.state.dossiers.find(x => x.id === id);
    if (!d) return;
    const v = await window.UI.formModal({ title: `إضافة ملف — ${d.assocName}`, desc: "يُضاف الملف إلى مرفقات طلب الجمعية العامة.", ok: "رفع الملف", fields: [{ id: "file", label: "اختر ملفاً", type: "file", required: true }] });
    if (!v?.file) return;
    const up = await M.uploadCore(v.file, { subject: `مرفق طلب جمعية عامة — ${d.assocName}`, category: "وثيقة إدارية", toKey: "central", assocId: d.assocId, dossierId: d.id });
    if (up === false) return;
    if (up) {
      d.attachments ||= [];
      d.attachments.push({ id: up.id, name: up.name, source: "PORTAL", category: "وثيقة إدارية", size: up.size, date: U.today() });
    }
    await S.saveState({ clubId: d.assocId, dossierId: d.id, files: true });
    window.App.render();
    viewDossier(id);
  }

  async function requestGA() {
    if (!P.hasPerm("ga.request")) return window.UI.toast("غير مخوّل لإيداع طلب جمعية عامة.", "err");
    const opts = window.App.assocOptions();
    if (!opts.length) return window.UI.toast("لا توجد جمعيات متاحة في نطاقك.", "err");
    const v = await window.UI.formModal({
      title: "إيداع طلب عقد جمعية عامة",
      desc: "في التشغيل الفعلي تصل الطلبات مع وثائقها تلقائياً من تطبيق الجمعية. يجب إرفاق ملف الوثائق مع الطلب.",
      ok: "إيداع الطلب",
      fields: [
        { id: "a", label: "الجمعية", type: "select", options: opts, required: true },
        { id: "t", label: "النوع", type: "select", options: [["AGO", "عادية (AGO)"], ["AGEx", "استثنائية (AGEx)"], ["AGE", "انتخابية (AGE)"]] },
        { id: "d", label: "التاريخ المقترح", type: "date", value: U.today(), required: true },
        { id: "tm", label: "الساعة", type: "time", value: "09:30", required: true },
        { id: "p", label: "المكان", required: true },
        { id: "f", label: "وثيقة الطلب والملف المرفق (إجباري، <= 700 KB)", type: "file", required: true },
        { id: "ag", label: "نقاط إضافية لجدول الأعمال (اختياري)", type: "textarea" }
      ]
    });
    if (!v) return;
    const a = findA(v.a);
    const last = window.state.dossiers.filter(x => x.assocId === a.id).slice(-1)[0];
    const id = `DOS-${a.id}-${Date.now().toString(36)}`;
    const agenda = [...(window.AT_CONST.MANDATORY_AGENDA_DEFAULTS[v.t] || [])];
    if (v.ag) agenda.push(...v.ag.split("\n").map(x => x.trim()).filter(Boolean));

    const up = await M.uploadCore(v.f, {
      subject: `طلب جمعية عامة (${U.gaType(v.t)}) — ${a.name}`,
      category: "طلب جمعية عامة",
      toKey: "central",
      assocId: a.id,
      dossierId: id
    });
    if (up === false) return;

    const attachments = up ? [{ id: up.id, name: up.name, source: "PORTAL", category: up.category, size: up.size, date: U.today() }] : [];

    window.state.dossiers.push({
      id, wilaya: a.wilaya, assocId: a.id, assocName: a.name,
      type: v.t, status: "PENDING", initialInviteSent: false,
      submittedAt: v.d, time: v.tm, place: v.p, agenda,
      attachments, source: "PORTAL",
      members: last ? JSON.parse(JSON.stringify(last.members)) : []
    });

    const q = S.calculateQuorum(last?.members || []);
    S.notify("طلب جمعية عامة جديد", `${a.name} — ${U.gaType(v.t)} بتاريخ ${v.d} (النصاب المطلوب: ${q.quorumRequired})`, a.wilaya);
    S.logAudit("طلب جمعية عامة", `${a.name}: ${U.gaType(v.t)}`, a.wilaya);
    M.sendMail(`طلب جمعية عامة — ${a.name}`, `النوع: ${U.gaType(v.t)}\nالتاريخ: ${v.d} ${v.tm}\nالمكان: ${v.p}\nالنصاب المطلوب: ${q.quorumRequired}`, a, "GA_REQUEST");
    await S.saveState({ clubId: a.id, dossierId: id, files: Boolean(up), audit: true });
    window.App.render();
    window.UI.toast("تم إيداع طلب الجمعية العامة مع الوثائق المرفقة.", "ok");
  }

  async function approveGA(id) {
    if (!P.hasPerm("ga.approve")) return window.UI.toast("غير مخوّل لقبول طلبات الجمعيات العامة.", "err");
    const d = window.state.dossiers.find(x => x.id === id);
    if (!d) return;
    if (S.hasPendingAgeAppeal(d.assocId, d.id)) {
      return window.UI.toast(`الجمعية الانتخابية (AGE) مقفلة تقنياً لوجود طعن قيد الانتظار لدى ${U.roleLabel("DJS-DIRECTOR", d.wilaya)}.`, "err");
    }
    const reps = window.state.representatives.filter(r => r.status === "APPROVED" && (window.App.isNat() || r.wilaya === d.wilaya));
    const attsBox = `<div class="alert alert-info"><b>الوثائق المرفقة مع الطلب (${d.source === "APP" ? "واردة من تطبيق الجمعية" : "مرفوعة عبر البوابة"}):</b>${renderDossierAttachmentsHtml(d.assocId, d)}</div>`;
    const v = await window.UI.formModal({
      title: `اعتماد وقبول طلب الجمعية العامة — ${d.assocName}`,
      desc: d.type === "AGE" ? "جمعية انتخابية: راجع الوثائق المرفقة واضبط تاريخ الانتخاب ونقاط جدول الأعمال." : "راجع الوثائق المرفقة من التطبيق، ثم اعتمد الطلب وعيّن ممثل المديرية.",
      alertHtml: attsBox,
      ok: "اعتماد وتعيين الممثل",
      fields: [
        { id: "d", label: d.type === "AGE" ? "تاريخ الجمعية الانتخابية" : "تاريخ الانعقاد", type: "date", value: d.submittedAt, required: true },
        { id: "tm", label: "الساعة", type: "time", value: d.time || "09:30", required: true },
        { id: "p", label: "المكان", value: d.place, required: true },
        { id: "rep", label: "ممثل المديرية المعتمد", type: "select", options: [["", "— اختيار لاحقاً —"], ...reps.map(r => [r.id, `${r.fullName} (${r.grade || ""})`])] },
        { id: "mandAg", label: "نقطة إلزامية إضافية في جدول الأعمال (اختياري)", placeholder: "مثال: تسوية الوضعية المالية العالقة" }
      ]
    });
    if (!v) return;
    const rep = reps.find(r => r.id === v.rep);
    if (v.mandAg && !d.agenda.includes(v.mandAg)) d.agenda.push(`[إلزامي] ${v.mandAg}`);
    Object.assign(d, { status: "APPROVED", submittedAt: v.d, time: v.tm, place: v.p, repId: rep?.id || "", repName: rep?.fullName || "" });

    S.notify("قبول وبرمجة جمعية عامة", `${d.assocName}: ${v.d} ${v.tm} — ${v.p}`, d.assocId);
    if (rep) {
      M.sendMail(`تكليف بحضور جمعية عامة — ${d.assocName}`, `الموعد: ${v.d} ${v.tm}\nالمكان: ${v.p}\nالنصاب المطلوب: ${S.calculateQuorum(d).quorumRequired}`, rep, "REP_ASSIGN");
    }
    S.logAudit("قبول جمعية عامة", `${d.assocName} (${v.d})`, d.wilaya);
    await S.saveState({ clubId: d.assocId, dossierId: d.id, audit: true });
    window.App.render();
    window.UI.toast("تمت البرمجة وتفويض الممثل وإخطار الجمعية.", "ok");
    await sendInvites(id);
  }

  async function rescheduleGA(id) {
    if (!P.hasPerm("ga.reschedule")) return window.UI.toast("غير مخوّل لتعديل الموعد.", "err");
    const d = window.state.dossiers.find(x => x.id === id);
    if (!d) return;
    const v = await window.UI.formModal({
      title: `تعديل موعد الجمعية العامة — ${d.assocName}`,
      ok: "حفظ الموعد الجديد",
      fields: [
        { id: "d", label: "التاريخ الجديد", type: "date", value: d.secondConvocationDate || d.submittedAt, required: true },
        { id: "tm", label: "الساعة", type: "time", value: d.time || "09:30", required: true },
        { id: "p", label: "المكان", value: d.place, required: true },
        { id: "r", label: "التعليل الكتابي لتعديل الموعد (إجباري)", type: "textarea", required: P.getSettings().enforceReasonRequired !== false }
      ]
    });
    if (!v) return;
    const oldDate = d.submittedAt;
    if (d.status === "POSTPONED" && d.outcome === "NO_QUORUM" && Number(d.convocationRound || 1) === 1) {
      const [year, month, day] = String(oldDate).split("-").map(Number);
      const expected = new Date(year, month - 1, day + 8);
      const expectedDate = `${expected.getFullYear()}-${String(expected.getMonth() + 1).padStart(2, "0")}-${String(expected.getDate()).padStart(2, "0")}`;
      if (v.d !== expectedDate) return window.UI.toast(`يجب برمجة الجلسة الثانية بعد ثمانية أيام، بتاريخ ${expectedDate}.`, "err");
    }
    Object.assign(d, { submittedAt: v.d, time: v.tm, place: v.p });
    if (d.status === "POSTPONED" && d.outcome === "NO_QUORUM" && Number(d.convocationRound || 1) === 1) {
      d.convocationRound = 2;
      d.secondConvocationPreparedAt = U.today();
      d.status = "APPROVED";
    } else if (d.status === "POSTPONED") {
      d.status = "APPROVED";
    }
    S.logAudit("تعديل موعد جمعية عامة", `${d.assocName}: ${oldDate} ← ${v.d}`, d.wilaya, v.r);
    S.notify("تعديل موعد جمعية عامة", `${d.assocName}: الموعد الجديد ${v.d} ${v.tm}`, d.assocId);
    await S.saveState({ clubId: d.assocId, dossierId: d.id, audit: true });
    window.App.render();
    window.UI.toast("تم تعديل الموعد في سجل الجمعية العامة وسجل التدقيق.", "ok");
  }

  async function postponeGA(id) {
    if (!P.hasPerm("ga.reject")) return window.UI.toast("غير مخوّل لتأجيل جمعية عامة.", "err");
    const d = window.state.dossiers.find(x => x.id === id);
    if (!d) return;
    const r = await window.UI.askReason(`تأجيل الجمعية العامة: ${d.assocName}`, "تُضبط حالة الطلب على «مؤجلة» مع تعليل مكتوب إلزامي.");
    if (r === null) return;
    d.status = "POSTPONED";
    d.decisionNote = r;
    S.notify("تأجيل الجمعية العامة", `${d.assocName}: ${r}`, d.assocId);
    S.logAudit("تأجيل جمعية عامة", d.assocName, d.wilaya, r);
    await S.saveState({ clubId: d.assocId, dossierId: d.id, audit: true });
    window.App.render();
    window.UI.toast("تم تسجيل حالة الجمعية العامة كـ «مؤجلة» مع التعليل.", "ok");
  }

  async function cancelGA(id) {
    if (!P.hasPerm("ga.cancel")) return window.UI.toast("غير مخوّل لإلغاء طلب جمعية عامة.", "err");
    const d = window.state.dossiers.find(x => x.id === id);
    if (!d || ["HELD", "ARCHIVED", "ACCREDITED"].includes(d.status)) return;
    const reason = await window.UI.askReason(`إلغاء طلب الجمعية العامة: ${d.assocName}`, "سيبقى الطلب محفوظاً في السجل الرقمي بحالة ملغاة لتعليل الإجراء.");
    if (reason === null) return;
    d.status = "CANCELED";
    d.cancelReason = reason;
    d.canceledAt = U.today();
    S.logAudit("إلغاء طلب جمعية عامة", d.assocName, d.wilaya, reason);
    S.notify("إلغاء طلب جمعية عامة", `${d.assocName}: ${reason}`, d.assocId);
    await S.saveState({ clubId: d.assocId, dossierId: d.id, audit: true });
    window.App.render();
    window.UI.toast("أُلغي الطلب مع الاحتفاظ بتعليله في سجل التدقيق.", "ok");
  }

  async function addAgenda(id) {
    if (!P.hasPerm("ga.agenda")) return window.UI.toast("غير مخوّل لإضافة نقاط جدول الأعمال.", "err");
    const d = window.state.dossiers.find(x => x.id === id);
    if (!d) return;
    const v = await window.UI.formModal({
      title: `إضافة نقطة إلزامية لجدول أعمال ${d.assocName}`,
      fields: [
        { id: "p", label: "النقطة الإلزامية", required: true },
        { id: "mand", label: "تصنيف", type: "checkbox", checkLabel: "وسمها كنقطة إلزامية من طرف مكتب الجمعيات", value: true }
      ]
    });
    if (!v) return;
    d.agenda.push(v.mand ? `[إلزامي] ${v.p}` : v.p);
    S.logAudit("إضافة نقطة جدول أعمال", `${d.assocName}: ${v.p}`, d.wilaya);
    await S.saveState({ clubId: d.assocId, dossierId: d.id, audit: true });
    window.App.render();
  }

  async function sendInvites(id) {
    if (!P.hasPerm("ga.invites")) return window.UI.toast("غير مخوّل لإرسال الاستدعاءات.", "err");
    const d = window.state.dossiers.find(x => x.id === id);
    if (!d) return;
    if (S.hasPendingAgeAppeal(d.assocId, d.id)) {
      return window.UI.toast("قفل الجمعية الانتخابية (AGE): لا يمكن إرسال الاستدعاءات أو حزمة الممثل ما دام هناك طعن قيد الانتظار.", "err");
    }
    const q = S.calculateQuorum(d);
    const a = findA(d.assocId);
    d.initialInviteSent = true;
    if (Number(d.convocationRound || 1) >= 2) d.secondConvocationSentAt = U.today();
    M.sendMail(
      `الاستدعاءات الإلكترونية والتذكيرات المالية — ${d.assocName}`,
      `التاريخ: ${d.submittedAt} ${d.time} — المكان: ${d.place}\nالمصوتون المسددون (استدعاء رسمي): ${q.paidVotingCount}\nغير المسددين (تذكير مالي): ${q.unpaidVotingCount}\nالنصاب المطلوب: ${q.quorumRequired}\nجدول الأعمال:\n${d.agenda.join("\n")}`,
      a,
      "INVITES"
    );
    S.notify("استدعاءات وتذكيرات مالية", `${d.assocName}: ${q.paidVotingCount} استدعاء إلكتروني و${q.unpaidVotingCount} تذكير مالي`, d.assocId);
    S.logAudit("إرسال الاستدعاءات والتذكيرات", `${d.assocName} (استدعاء: ${q.paidVotingCount}، تذكير: ${q.unpaidVotingCount})`, d.wilaya);
    await S.saveState({ clubId: d.assocId, dossierId: d.id, audit: true });
    window.App.render();
    window.UI.toast(`أُرسلت ${q.paidVotingCount} دعوة إلكترونية و${q.unpaidVotingCount} تذكير مالي.`, "ok");
  }

  async function completeSession(id) {
    if (!P.hasPerm("ga.complete")) return window.UI.toast("غير مخوّل لإكمال الجلسة وتجهيز المحضر.", "err");
    const d = window.state.dossiers.find(x => x.id === id);
    if (!d) return;
    if (S.hasPendingAgeAppeal(d.assocId, d.id)) {
      return window.UI.toast("قفل الجمعية الانتخابية (AGE): يوجد طعن قيد الانتظار لم يُبت فيه من طرف المدير.", "err");
    }
    const q = S.calculateQuorum(d);
    if (q.paidVotingCount < 1) return window.UI.toast("لا يمكن إعداد محضر قبل ربط قائمة أعضاء قانونيين مصوتين بالجمعية.", "err");
    const pres = d.members.find(m => m.position === "رئيس الجمعية");
    const agendaList = Array.isArray(d.agenda) ? [...d.agenda] : [];
    const existingVotes = Array.isArray(d.voteItems) ? d.voteItems : [];
    const voteFields = agendaList.flatMap((title, index) => {
      const old = existingVotes[index] || {};
      return [
        { id: `vote_yes_${index}`, label: `${index + 1}. ${title} — نعم`, type: "number", value: String(old.yes ?? 0) },
        { id: `vote_no_${index}`, label: `${index + 1}. ${title} — لا`, type: "number", value: String(old.no ?? 0) },
        { id: `vote_abstain_${index}`, label: `${index + 1}. ${title} — ممتنعون`, type: "number", value: String(old.abstain ?? 0) }
      ];
    });
    const priorAttendance = Array.isArray(d.attendanceSheet) ? d.attendanceSheet : [];
    const attendanceFields = d.members.map((member, index) => {
      const category = window.AT_CONST.MEMBER_CATEGORIES[member.category] || window.AT_CONST.MEMBER_CATEGORIES.GENERAL;
      const status = member.category === "NON_VOTING" ? "حاضر دون تصويت" : member.paid ? "مسدد وله حق التصويت" : "غير مسدد؛ حضور فقط";
      return {
        id: `attendee_${index}`,
        label: `حضور: ${member.name}`,
        type: "checkbox",
        checkLabel: `${member.name} — ${member.position || category.label} (${status})`,
        value: Boolean(priorAttendance[index]?.signed)
      };
    });
    const v = await window.UI.formModal({
      title: `تجهيز المحضر وإكمال الجلسة — ${d.assocName}`,
      desc: `النصاب المطلوب: ${q.quorumRequired} من المصوتين المسددين. غير المسددين يمكنهم الحضور لكن لا يدخلون في النصاب أو التصويت. في كل تصويت يجب أن تتجاوز أصوات «نعم» نصف الأصوات المعبر عنها (نعم + لا).`,
      ok: "إكمال وإرسال للمفتشية",
      fields: [
        ...attendanceFields,
        { id: "startTime", label: "ساعة افتتاح الجلسة (من تطبيق الممثل)", type: "time", value: d.time || "16:00", required: true },
        { id: "endTime", label: "ساعة رفع الجلسة", type: "time", value: "19:00", required: true },
        { id: "votingMethod", label: "طريقة التصويت / الاقتراع", value: d.type === "AGE" ? "الاقتراع السري" : "التصويت بالرمز الإلكتروني" },
        { id: "fee", label: "مبلغ الاشتراك السنوي المحدد (دج)", value: "1500", required: true },
        { id: "presName", label: "الرئيس المنتخب / الممارس", value: pres?.name || "", required: true },
        { id: "presNin", label: "رقم التعريف الوطني للرئيس (NIN)", value: pres?.nin || "", required: true },
        { id: "paperOk", label: "تحقق المكتب", type: "checkbox", checkLabel: "أؤكد استلام الوثائق الورقية الأساسية من الجمعية", value: true },
        ...voteFields,
        { id: "summary", label: "خلاصة المحضر ونتائج التصويت / الانتخاب", type: "textarea", value: `انعقدت الجمعية العامة ${U.gaType(d.type)} لـ ${d.assocName} بتاريخ ${d.submittedAt} بحضور النصاب القانوني وتمت المصادقة على جدول الأعمال.` }
      ]
    });
    if (!v) return;
    const attendees = d.members.map((member, index) => ({ ...member, signed: Boolean(v[`attendee_${index}`]) }));
    const presentNum = attendees.filter(m => m.signed && m.category !== "NON_VOTING" && m.paid).length;
    const presentUnpaid = attendees.filter(m => m.signed && m.category !== "NON_VOTING" && !m.paid).length;
    const presentNonVoting = attendees.filter(m => m.signed && m.category === "NON_VOTING").length;
    if (presentNum < q.quorumRequired) {
      const reason = await window.UI.askReason(`تعذر انعقاد ${d.assocName} لعدم اكتمال النصاب`, "سيُحرر محضر يثبت عدم اكتمال النصاب، ويحدد النظام موعد الجلسة الثانية بعد ثمانية أيام.");
      if (reason === null) return;
      const [year, month, day] = String(d.submittedAt).split("-").map(Number);
      const secondDate = new Date(year, month - 1, day + 8);
      const secondDateText = `${secondDate.getFullYear()}-${String(secondDate.getMonth() + 1).padStart(2, "0")}-${String(secondDate.getDate()).padStart(2, "0")}`;
      d.status = "POSTPONED";
      d.postponedReason = reason;
      d.postponedAt = U.today();
      d.secondConvocationDate = secondDateText;
      d.convocationRound = Number(d.convocationRound || 1);
      d.outcome = "NO_QUORUM";
      d.decisionNote = `عدم اكتمال النصاب (${presentNum}/${q.quorumRequired}). ${reason}`;
      const report = {
        id: `PV-NQ-${d.assocId}-${Date.now().toString(36)}`, dossierId: d.id, documentKind: "NO_QUORUM",
        source: d.source || "", wilaya: d.wilaya, repId: d.repId || "", assocId: d.assocId, assocName: d.assocName,
        type: d.type, fiscalYear: String(d.submittedAt).slice(0, 4), accredited: false, heldAt: d.submittedAt,
        startTime: v.startTime || d.time || "09:30", endTime: v.endTime || "", repName: d.repName || "",
        place: d.place, presentCount: presentNum, presentUnpaidCount: presentUnpaid, presentNonVotingCount: presentNonVoting,
        totalVotingCount: q.paidVotingCount, quorumRequired: q.quorumRequired, quorumMet: false,
        attendanceSheet: attendees.map((m, idx) => ({ num: String(idx + 1).padStart(2, "0"), name: m.name, position: m.position, idNumber: m.nin, category: m.category, paid: Boolean(m.paid), signed: Boolean(m.signed) })),
        agenda: [], voteItems: [], checkedDocs: [], outcome: "NO_QUORUM",
        summary: `محضر إثبات عدم اكتمال النصاب: حضر ${presentNum} من المصوتين المسددين، بينما النصاب المطلوب ${q.quorumRequired}. غير المسددين لا يُحتسبون في النصاب ولا يصوتون. سبب التعذر: ${reason}. حُددت الجلسة الثانية بتاريخ ${secondDateText}، وتنعقد بمن حضر.`
      };
      d.noQuorumReportId = report.id;
      window.state.results.push(report);
      S.logAudit("تأجيل جمعية عامة لعدم اكتمال النصاب", d.assocName, d.wilaya, d.decisionNote);
      S.logAudit("تحرير محضر عدم اكتمال النصاب", `${d.assocName}: الجلسة الثانية ${secondDateText}`, d.wilaya);
      S.notify("تأجيل جمعية عامة لعدم اكتمال النصاب", `${d.assocName}: ${d.decisionNote}`, d.assocId);
      await S.saveState({ clubId: d.assocId, dossierId: d.id, governance: true, audit: true });
      window.App.render();
      return window.UI.toast(`حُرر محضر عدم اكتمال النصاب وحدد موعد الجلسة الثانية في ${secondDateText}.`, "warn");
    }
    if (!v.paperOk) return window.UI.toast("يجب التحقق من استلام الوثائق الورقية أولاً.", "err");

    const execCount = d.members.filter(m => m.category === "EXECUTIVE").length;
    const generalCount = d.members.filter(m => m.category === "GENERAL").length;
    const voteItems = agendaList.map((title, index) => {
      const yes = Number(v[`vote_yes_${index}`] || 0);
      const no = Number(v[`vote_no_${index}`] || 0);
      const abstain = Number(v[`vote_abstain_${index}`] || 0);
      return { title, yes, no, abstain, unanimous: no === 0, excludeExecNote: "" };
    });
    let voteDefect = "";
    const rejectedItems = [];
    for (const vote of voteItems) {
      if (![vote.yes, vote.no, vote.abstain].every(Number.isInteger) || [vote.yes, vote.no, vote.abstain].some(n => n < 0)) {
        return window.UI.toast(`عدد الأصوات غير صالح للبند: ${vote.title}.`, "err");
      }
      const cast = vote.yes + vote.no;
      if (cast < 1 || cast + vote.abstain > presentNum) {
        return window.UI.toast(`أدخل نتائج صحيحة لبند «${vote.title}»: الأصوات لا تتجاوز الحاضرين ويجب تسجيل صوت واحد على الأقل.`, "err");
      }
      if (vote.yes * 2 <= cast) rejectedItems.push(vote);
      if (vote.no > vote.yes) voteDefect = voteDefect || vote.title;
    }
    const forcedElection = Boolean(voteDefect);
    const newElectionDossier = forcedElection ? {
      id: U.uid(`DOS-AGE-${d.assocId}`), wilaya: d.wilaya, assocId: d.assocId, assocName: d.assocName,
      type: "AGE", status: "PENDING", initialInviteSent: false, submittedAt: "", time: "", place: d.place,
      agenda: [...(window.AT_CONST.MANDATORY_AGENDA_DEFAULTS.AGE || [])],
      members: d.members.map(m => ({ ...m })), source: "SYSTEM",
      triggeredByDossierId: d.id, decisionNote: `أُنشئت بعد رفض التصويت في «${voteDefect}» بالأغلبية.`
    } : null;
    if (forcedElection) {
      const assoc = findA(d.assocId);
      if (assoc) {
        assoc.executiveBoardStatus = "RESIGNATION_REQUIRED";
        assoc.electionRequired = true;
      }
      window.state.dossiers.push(newElectionDossier);
      d.outcome = "NO_CONFIDENCE";
      d.boardResignationRequired = true;
      d.newElectionDossierId = newElectionDossier.id;
    } else if (rejectedItems.length) {
      d.outcome = "NO_MAJORITY";
    } else {
      d.outcome = "APPROVED_BY_MAJORITY";
    }
    d.status = "HELD";
    const attendanceSheet = attendees.map((m, idx) => ({
      num: String(idx + 1).padStart(2, "0"),
      name: m.name,
      position: m.position,
      idNumber: m.nin,
      category: m.category,
      paid: Boolean(m.paid),
      signed: Boolean(m.signed)
    }));

    window.state.results.push({
      id: `PV-${d.assocId}-${Date.now().toString(36)}`,
      dossierId: d.id,
      source: d.source || "",
      wilaya: d.wilaya,
      repId: d.repId || "",
      assocId: d.assocId,
      assocName: d.assocName,
      type: d.type,
      fiscalYear: String(d.submittedAt || U.today()).slice(0, 4),
      accredited: false,
      heldAt: d.submittedAt,
      startTime: v.startTime || d.time || "16:00",
      endTime: v.endTime || "19:00",
      repName: d.repName || "ممثل مديرية الشباب والرياضة",
      openingNote: d.openingNote || `افتتحت الجلسة من طرف رئيس النادي ${v.presName} مرحباً بالحضور ومذكراً بجدول الأعمال.`,
      place: d.place,
      subscriptionFee: v.fee,
      presidentName: v.presName,
      presidentNin: v.presNin,
      presentCount: presentNum,
      presentUnpaidCount: presentUnpaid,
      presentNonVotingCount: presentNonVoting,
      totalVotingCount: q.paidVotingCount,
      execPresentCount: attendees.filter(m => m.signed && m.paid && m.category === "EXECUTIVE").length,
      generalPresentCount: attendees.filter(m => m.signed && m.paid && m.category === "GENERAL").length,
      quorumRequired: q.quorumRequired,
      quorumMet: presentNum >= q.quorumRequired,
      votingMethod: v.votingMethod || "الاقتراع السري",
      agenda: agendaList,
      voteItems,
      outcome: d.outcome,
      boardResignationRequired: Boolean(d.boardResignationRequired),
      newElectionDossierId: d.newElectionDossierId || "",
      attendanceSheet,
      voteCodesSheet: Array.isArray(d.voteCodesSheet) ? d.voteCodesSheet : [],
      checkedDocs: [],
      summary: `${v.summary}${forcedElection ? `\n\nنتيجة التصويت: رُفض بند «${voteDefect}» بأصوات «لا» أكثر من «نعم». يسجل المحضر وجوب استقالة المكتب المسير، وقد فُتح طلب جمعية انتخابية جديدة برقم ${newElectionDossier.id}. الإجراءات القانونية خارج المنصة.` : rejectedItems.length ? `\n\nنتيجة التصويت: لم تحصل البنود التالية على أغلبية تتجاوز 50٪: ${rejectedItems.map(x => x.title).join("، ")}.` : ""}`
    });

    if (forcedElection) {
      S.notify("رفض تصويت وفتح جمعية انتخابية", `${d.assocName}: أصوات «لا» أكثر من «نعم» في «${voteDefect}». يسجل المحضر استقالة المكتب المسير المطلوبة، ويفتح ملف جمعية انتخابية جديدة.`, d.assocId);
      S.logAudit("فتح جمعية انتخابية بعد رفض التصويت", `${d.assocName}: ${newElectionDossier.id}`, d.wilaya, `البند: ${voteDefect}`);
    }
    S.notify("محضر جاهز للتدقيق الرقابي", `أُحيل محضر ${d.assocName} إلى ${U.roleLabel("INSPECTION", d.wilaya)} للاعتماد.`, d.wilaya);
    S.logAudit("تجهيز المحضر وإكمال الجلسة", `${d.assocName} (الحضور: ${presentNum}/${q.quorumRequired})`, d.wilaya);
    await S.saveState({ clubId: d.assocId, dossierId: d.id, governance: true, audit: true });
    window.App.render();
    window.UI.toast("تم إكمال الجلسة وإحالة المحضر للمفتشية.", "ok");
  }

  function viewDossier(id) {
    const d = window.state.dossiers.find(x => x.id === id);
    if (!d) return;
    const [l, c] = U.gaStatus(d.status);
    const q = S.calculateQuorum(d);
    const ageLocked = S.hasPendingAgeAppeal(d.assocId, d.id);
    const editable = !["HELD", "ARCHIVED", "ACCREDITED", "CANCELED"].includes(d.status);
    const actions = `<section class="panel" style="margin-top:14px"><h3>إجراءات الطلب</h3>
      <p class="small muted">تُنفذ الخطوات من هنا وفق حالة الطلب وصلاحيات حسابك.</p><div class="row-actions">
      ${P.hasPerm("ga.request") && editable ? `<button type="button" class="btn btn-sm" onclick="AT_FLOWS.addDossierFiles('${U.esc(d.id)}')">إضافة ملفات</button>` : ""}
      ${P.hasPerm("ga.agenda") && editable ? `<button type="button" class="btn btn-sm" onclick="AT_FLOWS.addAgenda('${U.esc(d.id)}')">إضافة نقطة لجدول الأعمال</button>` : ""}
      ${P.hasPerm("ga.approve") && d.status === "PENDING" ? `<button type="button" class="btn btn-sm btn-primary" ${ageLocked ? "disabled" : ""} onclick="AT_FLOWS.approveGA('${U.esc(d.id)}')">اعتماد الطلب وتعيين ممثل</button>` : ""}
      ${P.hasPerm("ga.reject") && ["PENDING", "APPROVED"].includes(d.status) ? `<button type="button" class="btn btn-sm btn-warn" onclick="AT_FLOWS.postponeGA('${U.esc(d.id)}')">تأجيل بتعليل</button>` : ""}
      ${P.hasPerm("ga.reschedule") && editable ? `<button type="button" class="btn btn-sm" onclick="AT_FLOWS.rescheduleGA('${U.esc(d.id)}')">تعديل الموعد</button>` : ""}
      ${P.hasPerm("ga.invites") && d.status === "APPROVED" ? `<button type="button" class="btn btn-sm btn-blue" ${ageLocked ? "disabled" : ""} onclick="AT_FLOWS.sendInvites('${U.esc(d.id)}')">${d.initialInviteSent ? "إعادة الاستدعاءات / تأكيد الموعد" : "إرسال الاستدعاءات والتذكيرات"}</button>` : ""}
      ${P.hasPerm("ga.complete") && d.status === "APPROVED" ? `<button type="button" class="btn btn-sm btn-primary" ${ageLocked ? "disabled" : ""} onclick="AT_FLOWS.completeSession('${U.esc(d.id)}')">إكمال الجلسة وإصدار المحضر</button>` : ""}
      ${P.hasPerm("ga.cancel") && editable ? `<button type="button" class="btn btn-sm btn-danger" onclick="AT_FLOWS.cancelGA('${U.esc(d.id)}')">إلغاء الطلب بتعليل</button>` : ""}
      </div></section>`;
    window.UI.openModal(
      `${d.assocName} — ${U.gaType(d.type)}`,
      `<p>${U.badge(l, c)} ${ageLocked ? U.badge("مقفلة بسبب طعن معلق", "danger") : ""} &nbsp; ${U.esc(d.submittedAt)} ${U.esc(d.time || "")} — ${U.esc(d.place || "")}</p>
       ${d.repName ? `<p class="small muted" style="margin-top:4px">ممثل المديرية المكلّف: <b>${U.esc(d.repName)}</b></p>` : ""}
       ${d.decisionNote ? `<div class="alert alert-warn" style="margin-top:8px">${U.esc(U.maskSensitiveText(d.decisionNote))}</div>` : ""}
       <div class="quorum-box" style="margin-top:10px">
         <b>النصاب القانوني (${q.ratioLabel}):</b> مصوّتون مسددون: <b>${q.paidVotingCount}</b> / ${q.votingCount} — النصاب: <b>${q.quorumRequired}</b> — مستثنون دون تصويت: ${q.nonVotingCount}
       </div>
       <h3 style="margin:10px 0 4px">الوثائق المرفقة بالطلب (${d.source === "APP" ? "من تطبيق الجمعية" : "من البوابة"})</h3>
       ${renderDossierAttachmentsHtml(d.assocId, d)}
       <h3 style="margin:10px 0 4px">جدول الأعمال</h3>
       <ol style="padding-right:20px">${(d.agenda || []).map(a => `<li>${U.esc(U.maskSensitiveText(a))}</li>`).join("") || "<li>—</li>"}</ol>${actions}`
      , true
    );
  }

  /* ------------ 4. الترشحات والطعون ------------ */
  async function addCand() {
    if (!P.hasPerm("cand.submit")) return window.UI.toast("غير مخوّل لتقديم أو تسجيل ترشح.", "err");
    const v = await window.UI.formModal({
      title: "تسجيل ملف ترشح",
      desc: "إرفاق ملف الوثائق إجباري (بحد أقصى 700 كيلوبايت للملف). المناصب المتاحة: رئيس الجمعية / عضو مكتب تنفيذي.",
      ok: "حفظ الترشح",
      fields: [
        { id: "a", label: "الجمعية", type: "select", options: window.App.assocOptions(), required: true },
        { id: "n", label: "اسم المترشح", required: true },
        { id: "nin", label: "رقم التعريف الوطني (NIN)", required: true },
        { id: "p", label: "المنصب", type: "select", options: window.AT_CONST.CANDIDACY_POSITIONS.map(t => [t, t]), required: true },
        { id: "f", label: "ملف الوثائق (إجباري)", type: "file", required: true }
      ]
    });
    if (!v) return;
    const a = findA(v.a);
    const d = window.state.dossiers.filter(x => x.assocId === a.id).slice(-1)[0];
    const f = await M.uploadCore(v.f, { subject: `ملف ترشح — ${v.n}`, category: "ملف ترشح", toKey: "central", assocId: a.id, dossierId: d?.id || "" });
    if (f === false) return;

    window.state.candidates.push({
      id: U.uid("CND"), wilaya: a.wilaya, dossierId: d?.id || "", assocId: a.id,
      assocName: a.name, name: v.n, nin: v.nin, position: v.p, status: "PENDING",
      decisionNote: "", fileId: f?.id || "", driveUrl: ""
    });
    S.notify("ترشح جديد", `${v.n} (${v.p}) — ${a.name}`, a.wilaya);
    S.logAudit("تقديم ترشح", `${v.n} — ${a.name}`, a.wilaya);
    await S.saveState({ clubId: a.id, dossierId: d?.id || "", files: true, audit: true });
    window.App.render();
  }

  async function decideCand(id, ok) {
    if (!P.hasPerm("cand.decide")) return window.UI.toast("غير مخوّل للتأشير على الترشحات.", "err");
    const c = window.state.candidates.find(x => x.id === id);
    if (!c) return;
    let note = "";
    if (!ok) {
      note = await window.UI.askReason(`رفض ترشح: ${c.name}`, "الرفض يتطلب تعليلاً كتابياً إلزامياً.");
      if (note === null) return;
    } else {
      note = "ملف مستوفٍ للشروط القانونية";
    }
    c.status = ok ? "APPROVED" : "REJECTED";
    c.decisionNote = note;
    S.notify(ok ? "قبول ترشح" : "رفض ترشح", `${c.name}: ${ok ? "مقبول" : "مرفوض — " + note}`, c.assocId);
    S.logAudit(ok ? "قبول ترشح" : "رفض ترشح", `${c.name} (${c.assocName})`, c.wilaya, ok ? "" : note);
    await S.saveState({ clubId: c.assocId, audit: true });
    window.App.render();
  }

  async function referCandAsAppeal(id) {
    if (!P.hasPerm("cand.refer_appeal")) return window.UI.toast("غير مخوّل لإحالة الملفات كطعون.", "err");
    const candIndex = window.state.candidates.findIndex(x => x.id === id);
    if (candIndex === -1) return;
    const c = window.state.candidates[candIndex];
    const v = await window.UI.formModal({
      title: `إحالة ترشح مرفوض كطعن — ${c.name}`,
      desc: "يتم تحويل الملف أوتوماتيكياً من الترشحات إلى الطعون، وإحالته حصرياً إلى مدير الشباب والرياضة للبت فيه.",
      ok: "تحويل وإحالة لمدير الشباب والرياضة",
      fields: [
        { id: "email", label: "البريد الإلكتروني للمعني (للتبليغ)", type: "email", required: true },
        { id: "subj", label: "مبررات الطعن المحالة", type: "textarea", value: `طعن في رفض الترشح لمنصب ${c.position}. سبب الرفض السابق: ${c.decisionNote}`, required: true }
      ]
    });
    if (!v) return;

    window.state.candidates.splice(candIndex, 1);
    window.state.appeals.push({
      id: U.uid("APP"), wilaya: c.wilaya, dossierId: c.dossierId, assocId: c.assocId, assocName: c.assocName,
      appellant: c.name, nin: c.nin, email: v.email, appealType: "CANDIDACY", position: c.position,
      subject: v.subj, status: "PENDING", decisionNote: "", fileId: c.fileId || "", createdAt: U.today()
    });

    S.notify("إحالة طعن جديد للمدير", `طعن ${c.name} (${c.assocName}) قيد الانتظار لدى المدير`, c.wilaya);
    S.logAudit("تحويل ترشح مرفوض إلى طعن وإحالته للمدير", `${c.name} — ${c.assocName}`, c.wilaya);
    await S.saveState({ clubId: c.assocId, audit: true });
    window.App.render();
    window.UI.toast("تم تحويل الملف من الترشحات وإحالته كطعن مباشرة إلى مدير الشباب والرياضة.", "ok");
  }

  async function addAppeal() {
    if (!P.hasPerm("appeal.register")) return window.UI.toast("غير مخوّل لتسجيل الطعون.", "err");
    const v = await window.UI.formModal({
      title: "إيداع وتسجيل طعن (إحالة مباشرة لمدير الشباب والرياضة)",
      desc: "يحال الطعن فوراً وبشكل مباشر إلى السيد مدير الشباب والرياضة للبت فيه. إرفاق الملف اختياري.",
      ok: "تسجيل وإحالة للمدير",
      fields: [
        { id: "a", label: "الجمعية", type: "select", options: window.App.assocOptions(), required: true },
        { id: "type", label: "طبيعة الطعن", type: "select", options: [["CANDIDACY", "طعن في الترشح (إدراج كمترشح مقبول عند قبول الطعن)"], ["MEMBERSHIP", "طعن في قائمة الأعضاء (إدراج كعضو عند قبول الطعن)"]] },
        { id: "n", label: "اسم الطاعن", required: true },
        { id: "nin", label: "رقم التعريف الوطني (NIN)", required: true },
        { id: "pos", label: "المنصب المعني", type: "select", options: window.AT_CONST.CANDIDACY_POSITIONS.map(t => [t, t]), required: true },
        { id: "e", label: "البريد الإلكتروني للتبليغ", type: "email", required: true },
        { id: "s", label: "موضوع الطعن والأسباب", type: "textarea", required: true },
        { id: "f", label: "مرفق الطعن (اختياري، <= 700 KB)", type: "file" }
      ]
    });
    if (!v) return;
    const a = findA(v.a);
    const d = window.state.dossiers.filter(x => x.assocId === a.id).slice(-1)[0];
    let fileId = "";
    if (v.f) {
      const up = await M.uploadCore(v.f, { subject: `طعن — ${v.n}`, category: "طعن", toKey: "central", assocId: a.id, dossierId: d?.id || "" });
      if (up === false) return;
      fileId = up?.id || "";
    }

    window.state.candidates = window.state.candidates.filter(c => !(c.assocId === a.id && (c.nin === v.nin || c.name === v.n)));

    window.state.appeals.push({
      id: U.uid("APP"), wilaya: a.wilaya, dossierId: d?.id || "", assocId: a.id, assocName: a.name,
      appellant: v.n, nin: v.nin, email: v.e, appealType: v.type, position: v.pos,
      subject: v.s, status: "PENDING", decisionNote: "", fileId, createdAt: U.today()
    });
    S.notify("طعن جديد محال فوراً للمدير", `${v.n} — ${a.name}`, a.wilaya);
    S.logAudit("تسجيل طعن وإحالته مباشرة للمدير", `${v.n} — ${a.name}`, a.wilaya);
    await S.saveState({ clubId: a.id, files: Boolean(fileId), audit: true });
    window.App.render();
    window.UI.toast("تم إيداع الطعن وإحالته مباشرة إلى مدير الشباب والرياضة.", "ok");
  }

  async function decideAppeal(id, ok) {
    if (!P.hasPerm("appeal.decide")) return window.UI.toast("البت في الطعون صلاحية حصرية لمدير الشباب والرياضة لولاية المعني.", "err");
    const p = window.state.appeals.find(x => x.id === id);
    if (!p) return;
    const note = await window.UI.askReason(
      `${ok ? "قبول" : "رفض"} طعن: ${p.appellant}`,
      ok
        ? "قبول الطعن يُدرج المعني آلياً في القائمة ويرفع القفل عن الانتخابية. التعليل الرسمي إجباري."
        : "رفض الطعن يتطلب تعليلاً مكتوباً يُبلّغ لصاحب الطعن عبر البريد والإشعارات."
    );
    if (note === null) return;

    p.status = ok ? "ACCEPTED" : "REJECTED";
    p.decisionNote = note;
    p.decidedBy = U.roleLabel("DJS-DIRECTOR", p.wilaya);
    p.decidedAt = U.today();

    if (ok) {
      if (p.appealType === "MEMBERSHIP") {
        const d = window.state.dossiers.find(x => x.id === p.dossierId) || window.state.dossiers.filter(x => x.assocId === p.assocId).slice(-1)[0];
        if (d) {
          const exists = d.members.find(m => m.nin === p.nin);
          if (!exists) {
            d.members.push({ name: p.appellant, nin: p.nin, category: "GENERAL", position: p.position || "عضو جمعية عامة", paid: true });
          } else {
            exists.paid = true;
          }
        }
      } else {
        const existingCand = window.state.candidates.find(c => c.assocId === p.assocId && c.nin === p.nin);
        if (existingCand) {
          existingCand.status = "APPROVED";
          existingCand.decisionNote = `مقبول آلياً بقرار المدير: ${note}`;
        } else {
          window.state.candidates.push({
            id: U.uid("CND"), wilaya: p.wilaya, dossierId: p.dossierId, assocId: p.assocId,
            assocName: p.assocName, name: p.appellant, nin: p.nin,
            position: p.position || "رئيس الجمعية", status: "APPROVED",
            decisionNote: `أُدرج آلياً بعد قبول الطعن: ${note}`, driveUrl: ""
          });
        }
      }
    }

    const stillLocked = S.hasPendingAgeAppeal(p.assocId, p.dossierId);
    const lockMsg = stillLocked ? "توجد طعون أخرى قيد الانتظار." : "تم رفع القفل التلقائي عن الجمعية الانتخابية.";
    M.sendMail(
      `قرار ${U.roleLabel("DJS-DIRECTOR", p.wilaya)} في الطعن — ${p.appellant}`,
      `القرار: ${ok ? "مقبول (تم الإدراج الآلي)" : "مرفوض"}\nالتعليل الرسمي: ${note}\n${lockMsg}`,
      { email: p.email },
      "APPEAL_DECISION"
    );
    S.notify(`قرار تحكيمي في طعن (${ok ? "مقبول" : "مرفوض"})`, `${p.appellant} — ${p.assocName}: ${note}. ${lockMsg}`, p.assocId);
    S.logAudit(`بت المدير في طعن (${ok ? "قبول" : "رفض"})`, `${p.appellant} — ${p.assocName}`, p.wilaya, note);
    await S.saveState({ clubId: p.assocId, dossierId: p.dossierId, audit: true });
    window.App.render();
    window.UI.toast(`تم البت في الطعن وإرسال التبليغ الآلي. ${lockMsg}`, "ok");
  }

  /* ------------ 5. المفتشية: التدقيق والاعتماد والأرشفة والتنظيف ------------ */
  function openInspectionWorkbench(pvId) {
    if (!P.hasPerm("pv.accredit")) return window.UI.toast(`الاعتماد النهائي للمحضر من صلاحية ${U.roleLabel("INSPECTION", window.currentUser?.wilaya)}.`, "err");
    const r = window.state.results.find(x => x.id === pvId);
    if (!r) return;
    if (!window.App.isNat() && r.wilaya !== window.currentUser.wilaya) {
      return window.UI.toast("هذا الملف خارج النطاق الولائي للمفتشية.", "err");
    }

    const assoc = findA(r.assocId);
    const dossier = window.state.dossiers.find(d => d.id === r.dossierId) || window.state.dossiers.find(d => d.assocId === r.assocId);
    const ageLocked = r.documentKind !== "NO_QUORUM" && S.hasPendingAgeAppeal(r.assocId, r.dossierId);
    const minLen = Number(P.getSettings().minVisaLength || 3);
    const enforceSix = r.documentKind !== "NO_QUORUM" && P.getSettings().enforceSixDocsLock !== false;
    const preChecked = new Set(r.checkedDocs || []);
    const defaultDate = U.today();
    const autoVisa = r.inspectionVisa || U.generateAutoVisa(r.wilaya, assoc?.accreditation, defaultDate);

    const docsHtml = window.AT_CONST.MANDATORY_SIX_DOCS.map(doc => `
      <label class="doc-check-item">
        <input type="checkbox" class="insp-doc-chk" value="${doc.key}" ${preChecked.has(doc.key) ? "checked" : ""}>
        <span>${U.esc(doc.label)}</span>
      </label>
    `).join("");

    const allDossierAtts = [
      ...(Array.isArray(r.attachments) ? r.attachments : []),
      ...(Array.isArray(dossier?.attachments) ? dossier.attachments : [])
    ];
    const uniqueAtts = Array.from(new Map(allDossierAtts.map(a => [a.id || a.name, a])).values());
    const portalFiles = (window.state.files || []).filter(f =>
      (r.dossierId && f.dossierId === r.dossierId) || f.assocId === r.assocId
    );

    const attachedListHtml = (uniqueAtts.length || portalFiles.length)
      ? `<ul style="padding-right:18px;margin:6px 0">
          ${uniqueAtts.map(a => `<li><b>${U.esc(a.name)}</b> <span class="badge b-info">${U.esc(a.category || "وثيقة التطبيق / الجمعية")}</span> <span class="small muted">(${U.fmtSize(a.size || 0)})</span></li>`).join("")}
          ${portalFiles.map(f => `<li><b>${U.esc(f.name)}</b> <span class="badge b-ok">${U.esc(f.category)}</span> <button type="button" class="btn btn-sm" onclick="AT_MAIL.openFile('${f.id}')">معاينة الملف</button></li>`).join("")}
        </ul>`
      : `<div class="small muted">لا توجد ملفات مرفقة مسجلة لهذا المحضر.</div>`;

    window.UI.openModal(
      `تدقيق واعتماد محضر — ${r.assocName}`,
      `
      ${ageLocked ? `<div class="alert alert-danger"><i class="fas fa-lock"></i> <b>قفل الانتخابية مفعل:</b> لا يمكن اعتماد النتائج لوجود طعن قيد الانتظار لدى ${U.esc(U.roleLabel("DJS-DIRECTOR", r.wilaya))}.</div>` : ""}
      <div class="pv-header-grid">
        <div class="alert alert-info" style="flex:1;margin:0">
          <b>الجمعية:</b> ${U.esc(r.assocName)} (${U.esc(U.wName(r.wilaya))}) — ${U.gaType(r.type)}<br>
          <b>رقم الاعتماد:</b> <span class="ltr">${U.esc(assoc?.accreditation || "—")}</span> • <b>تاريخ ومكان الانعقاد:</b> ${U.esc(r.heldAt || dossier?.submittedAt || "—")} — ${U.esc(r.place || "—")}<br>
          <b>الحضور المسجّل:</b> ${r.presentCount || "—"} (النصاب: ${r.quorumRequired || "—"}) • <b>الاشتراك:</b> ${U.esc(r.subscriptionFee || "—")} دج<br>
          <b>المحضر الوارد من التطبيق:</b> ${U.esc(r.appReport || r.summary)}
        </div>
        <div id="inspQrPreview">${U.renderQrHtml({ ...r, inspectionVisa: autoVisa, visaDate: defaultDate, heldAt: r.heldAt || dossier?.submittedAt })}</div>
      </div>

      <div class="panel" style="margin-bottom:12px;padding:12px">
        <h3 style="margin-bottom:4px"><i class="fas fa-paperclip"></i> الوثائق المرفقة من التطبيق أو المسلّمة من الجمعية</h3>
        ${attachedListHtml}
        <div class="form-group" style="margin-top:10px;margin-bottom:0">
          <label class="form-label" for="inspExtraFile">إضافة ملفات أخرى من طرف المفتشية (اختياري، <= ${P.getSettings().maxFileKB} KB)</label>
          <input class="form-input" type="file" id="inspExtraFile" multiple>
        </div>
      </div>

      ${r.documentKind === "NO_QUORUM" ? `<div class="alert alert-info">هذا محضر إثبات عدم اكتمال النصاب؛ يُدقق ويؤشر دون قفل الوثائق الست الخاصة بمحضر انعقاد الجمعية.</div>` : `<h3 style="margin-bottom:6px">مطابقة الوثائق الإجبارية الست:</h3><div class="doc-check-list">${docsHtml}</div>`}

      <div class="grid2" style="margin-top:10px">
        <div class="form-group">
          <label class="form-label" for="inspVisa">تأشيرة المفتشية الأوتوماتيكية (تتغير حسب الولاية والسنة والاعتماد) *</label>
          <input class="form-input ltr" id="inspVisa" value="${U.esc(autoVisa)}" readonly style="background:#f4fbf7;font-weight:800;color:var(--primary)">
        </div>
        <div class="form-group">
          <label class="form-label" for="inspDate">تاريخ التأشير *</label>
          <input class="form-input" type="date" id="inspDate" value="${U.esc(defaultDate)}" readonly>
        </div>
      </div>
      <div class="form-group">
        <label class="form-label" for="inspNote">ملاحظات الرقابة الميدانية والمستندية</label>
        <textarea class="form-input" id="inspNote" placeholder="سجل أي ملاحظات تدقيقية...">${U.esc(r.inspectionNote || "")}</textarea>
      </div>
      <div id="inspLockHint" class="alert alert-warn" style="margin-top:6px"></div>
      <div class="modal-actions">
        <button type="button" class="btn btn-primary" id="inspSubmitBtn" onclick="AT_FLOWS.confirmAccreditation('${U.esc(r.id)}')">
          <i class="fas fa-stamp"></i> الاعتماد النهائي (تأشيرة + QR) والرفع والأرشفة
        </button>
        <button class="btn" type="button" onclick="UI.closeModal()">إلغاء</button>
      </div>
      `,
      true
    );

    const evaluateLock = () => {
      const chks = Array.from(document.querySelectorAll(".insp-doc-chk"));
      const checkedCount = chks.filter(c => c.checked).length;
      const dateVal = (U.$("inspDate")?.value || "").trim();
      const visaInput = U.$("inspVisa");
      if (visaInput && !r.inspectionVisa) {
        visaInput.value = U.generateAutoVisa(r.wilaya, assoc?.accreditation, dateVal || U.today());
      }
      const visaVal = (visaInput?.value || "").trim();
      const qrBox = U.$("inspQrPreview");
      if (qrBox && visaVal) {
        qrBox.innerHTML = U.renderQrHtml({
          ...r,
          heldAt: r.heldAt || dossier?.submittedAt || U.today(),
          inspectionVisa: visaVal,
          visaDate: dateVal || U.today()
        });
      }

      const docsOk = !enforceSix || checkedCount === window.AT_CONST.MANDATORY_SIX_DOCS.length;
      const visaOk = visaVal.length >= minLen;
      const ready = docsOk && visaOk && Boolean(dateVal) && !ageLocked;

      const btn = U.$("inspSubmitBtn");
      const hint = U.$("inspLockHint");
      if (btn) btn.disabled = !ready;
      if (hint) {
        if (ready) {
          hint.className = "alert alert-ok";
          hint.innerHTML = `<i class="fas fa-unlock"></i> شروط الاعتماد مستوفاة. التأشيرة الأوتوماتيكية: <b class="ltr">${U.esc(visaVal)}</b> — سيُدرج رمز QR ويُنقل الملف للأرشيف الدائم.`;
        } else {
          hint.className = "alert alert-warn";
          hint.innerHTML = `<i class="fas fa-lock"></i> <b>قفل الاعتماد مفعّل:</b> الوثائق المؤشّرة (${checkedCount}/6)${ageLocked ? " • وجود طعن معلق" : ""}.`;
        }
      }
    };

    document.querySelectorAll(".insp-doc-chk").forEach(el => el.addEventListener("change", evaluateLock));
    U.$("inspDate")?.addEventListener("change", evaluateLock);
    evaluateLock();
  }

  async function confirmAccreditation(pvId) {
    if (!P.hasPerm("pv.accredit")) return;
    const r = window.state.results.find(x => x.id === pvId);
    if (!r) return;
    const assoc = findA(r.assocId);
    const chks = Array.from(document.querySelectorAll(".insp-doc-chk")).filter(c => c.checked).map(c => c.value);
    const visaDate = U.today();
    const visa = (U.$("inspVisa")?.value || "").trim() || U.generateAutoVisa(r.wilaya, assoc?.accreditation, visaDate);
    const note = (U.$("inspNote")?.value || "").trim();
    const minLen = Number(P.getSettings().minVisaLength || 3);

    if (r.documentKind !== "NO_QUORUM" && P.getSettings().enforceSixDocsLock !== false && chks.length < window.AT_CONST.MANDATORY_SIX_DOCS.length) {
      return window.UI.toast("يجب التأشير على جميع الوثائق الإجبارية الست لفتح قفل الاعتماد.", "err");
    }
    if (visa.length < minLen || !visaDate) {
      return window.UI.toast("تعذر توليد التأشيرة أو التاريخ.", "err");
    }
    if (r.documentKind !== "NO_QUORUM" && S.hasPendingAgeAppeal(r.assocId, r.dossierId)) {
      return window.UI.toast("لا يمكن الاعتماد لوجود طعن معلق في الجمعية الانتخابية.", "err");
    }

    const extraInput = U.$("inspExtraFile");
    const extraFiles = Array.isArray(r.extraFiles) ? [...r.extraFiles] : [];
    if (extraInput && extraInput.files && extraInput.files.length) {
      for (const file of Array.from(extraInput.files)) {
        const up = await M.uploadCore(file, {
          subject: `مرفق تدقيق المفتشية — ${r.assocName} (${visa})`,
          category: "وثيقة إدارية",
          toKey: "central",
          assocId: r.assocId,
          dossierId: r.dossierId || ""
        });
        if (up === false) return;
        if (up) extraFiles.push({ id: up.id, name: up.name, size: up.size });
      }
    }

    const dossier = window.state.dossiers.find(d => d.id === r.dossierId) || window.state.dossiers.find(d => d.assocId === r.assocId && d.status === "HELD");
    const heldAt = r.heldAt || dossier?.submittedAt || U.today();
    const qrPayload = U.buildPvQrText({
      ...r,
      heldAt,
      inspectionVisa: visa,
      visaDate,
      inspectedBy: window.currentUser?.name || U.roleLabel("INSPECTION", r.wilaya),
      issuerRole: U.roleLabel("INSPECTION", r.wilaya),
      repId: dossier?.repId || r.repId || ""
    });

    Object.assign(r, {
      accredited: true,
      accreditedAt: U.today(),
      heldAt,
      inspectionVisa: visa,
      visaDate,
      inspectionNote: note,
      checkedDocs: chks,
      extraFiles,
      qrPayload,
      inspectedBy: window.currentUser?.name || U.roleLabel("INSPECTION", r.wilaya),
      issuerRole: U.roleLabel("INSPECTION", r.wilaya)
    });

    if (dossier && r.documentKind !== "NO_QUORUM") {
      dossier.status = "ARCHIVED";
      dossier.inspectionAccreditedAt = U.today();
      dossier.inspectionVisa = visa;
      if (dossier.type === "AGE" && dossier.triggeredByDossierId && r.outcome === "APPROVED_BY_MAJORITY" && assoc) {
        assoc.executiveBoardStatus = "RENEWED";
        assoc.electionRequired = false;
      }
    }

    if (!window.state.archive.some(arc => arc.pvId === r.id)) {
      window.state.archive.unshift({
        id: U.uid("ARC"),
        pvId: r.id,
        dossierId: dossier?.id || r.dossierId || "",
        source: r.source || dossier?.source || "",
        wilaya: r.wilaya,
        repId: dossier?.repId || r.repId || "",
        assocId: r.assocId,
        assocName: r.assocName,
        documentKind: r.documentKind || "PV",
        outcome: r.outcome || "",
        boardResignationRequired: Boolean(r.boardResignationRequired),
        type: r.type,
        fiscalYear: r.fiscalYear || String(heldAt || U.today()).slice(0, 4),
        heldAt,
        startTime: r.startTime || dossier?.time || "16:00",
        endTime: r.endTime || "19:00",
        repName: r.repName || dossier?.repName || "ممثل مديرية الشباب والرياضة",
        openingNote: r.openingNote || dossier?.openingNote || "",
        accreditedAt: U.today(),
        inspectionVisa: visa,
        visaDate,
        inspectionNote: note,
        inspectedBy: r.inspectedBy,
        issuerRole: r.issuerRole,
        presidentName: r.presidentName || "",
        presidentNin: r.presidentNin || "",
        subscriptionFee: r.subscriptionFee || "",
        place: r.place || "",
        presentCount: r.presentCount || 0,
        presentUnpaidCount: r.presentUnpaidCount || 0,
        presentNonVotingCount: r.presentNonVotingCount || 0,
        totalVotingCount: r.totalVotingCount || 0,
        execPresentCount: r.execPresentCount || 0,
        generalPresentCount: r.generalPresentCount || 0,
        quorumRequired: r.quorumRequired || 0,
        votingMethod: r.votingMethod || "الاقتراع السري",
        agenda: r.agenda || dossier?.agenda || [],
        voteItems: r.voteItems || dossier?.voteItems || [],
        attendanceSheet: r.attendanceSheet || dossier?.attendanceSheet || [],
        voteCodesSheet: r.voteCodesSheet || dossier?.voteCodesSheet || [],
        summary: r.summary,
        extraFiles,
        qrPayload,
        cleanedAt: U.nowStr()
      });
    }

    // التطهير والتنظيف التلقائي لكافة الترشحات والطعون الخاصة بالجمعية فور الاعتماد
    if (r.documentKind !== "NO_QUORUM") {
      const removedCandidates = window.state.candidates.filter(c => c.assocId === r.assocId);
      const removedAppeals = window.state.appeals.filter(a => a.assocId === r.assocId);
      window.state.candidates = window.state.candidates.filter(c => c.assocId !== r.assocId);
      window.state.appeals = window.state.appeals.filter(a => a.assocId !== r.assocId);
      const removedFileIds = new Set([...removedCandidates, ...removedAppeals].map(x => x.fileId).filter(Boolean));
      window.state.files = window.state.files.filter(f => f.assocId !== r.assocId || (!removedFileIds.has(f.id) && !["ملف ترشح", "طعن"].includes(f.category)));
      window.state.dossiers.filter(x => x.assocId === r.assocId).forEach(x => {
        x.attachments = (x.attachments || []).filter(att => !removedFileIds.has(att.id) && !["ملف ترشح", "طعن"].includes(att.category));
      });
      if (removedAppeals.length) {
        const auditPhrase = `إشعار: أُغلقت ${removedAppeals.length} طعون مرتبطة بالجمعية بعد اعتماد محضرها، وأزيلت ملفاتها التشغيلية.`;
        window.state.auditLogs = window.state.auditLogs.filter(log => !(log.wilaya === r.wilaya && String(log.action || "").match(/طعن|ترشح/) && String(log.details || "").includes(r.assocName)));
        S.logAudit("إشعار طعن بعد اعتماد الجمعية", r.assocName, r.wilaya, auditPhrase);
      }
    }

    M.sendMail(
      `اعتماد رسمي لمحضر الجمعية العامة — ${r.assocName} (${visa})`,
      `تأشيرة المفتشية: ${visa} بتاريخ ${visaDate}\nبيانات QR:\n${qrPayload}\nالخلاصة: ${r.summary}`,
      assoc,
      "PV_ACCREDITED"
    );
    S.notify("اعتماد وأرشفة محضر رسمي", `${r.assocName} — تأشيرة ${visa}. تم توليد رمز QR والرفع للوزارة.`, r.assocId);
    S.logAudit("اعتماد المفتشية وأرشفة المحضر", `${r.assocName} — تأشيرة ${visa}`, r.wilaya);
    await S.saveState({ clubId: r.assocId, dossierId: dossier?.id || "", governance: true, archive: true, files: true, audit: true });

    window.UI.closeModal();
    window.App.render();
    window.UI.toast(`تم الاعتماد بالتأشيرة ${visa} وتوليد رمز QR والأرشفة الدائمة.`, "ok");
  }

  function switchPvSection(mode) {
    document.querySelectorAll(".pv-tab-btn").forEach(btn => {
      const active = btn.dataset.pvTab === mode;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll(".pv-section").forEach(sec => {
      const show = mode === "all" || sec.dataset.pvSec === mode;
      sec.classList.toggle("hidden", !show);
    });
  }

  function printPV(mode) {
    const stamp = U.$("pvPrintAttribution");
    if (stamp) stamp.textContent = stamp.dataset.printLabel;
    document.body.classList.remove("pv-print-doc", "pv-print-all");
    document.body.classList.add(mode === "all" ? "pv-print-all" : "pv-print-doc");
    const clearPrintMode = () => document.body.classList.remove("pv-print-doc", "pv-print-all");
    window.addEventListener("afterprint", clearPrintMode, { once: true });
    window.print();
    window.setTimeout(clearPrintMode, 1000);
  }

  function verifyVoteCode(pvId, codeInput) {
    const out = U.$("pvVoteVerifyResult");
    if (!out) return;
    const q = String(codeInput || "").trim().toUpperCase();
    if (!q) {
      out.innerHTML = "";
      return;
    }
    const r = window.state.results.find(x => x.id === pvId) || window.state.archive.find(x => x.id === pvId);
    const d = r && (window.state.dossiers.find(x => x.id === r.dossierId) || window.state.dossiers.find(x => x.assocId === r.assocId));
    const list = (r?.voteCodesSheet && r.voteCodesSheet.length) ? r.voteCodesSheet : (d?.voteCodesSheet || []);
    const match = list.find(v => String(v.voteCode || "").toUpperCase() === q);
    if (!match) {
      out.innerHTML = `<div class="alert alert-danger" style="margin-top:8px"><i class="fas fa-circle-xmark"></i> كود التصويت <code class="ltr">${U.esc(q)}</code> غير موجود في سجل هذا المحضر.</div>`;
      return;
    }
    const choicesHtml = Object.entries(match.choices || {})
      .map(([k, val]) => `<li><b>${U.esc(k)}:</b> ${U.badge(val, val === "نعم" ? "ok" : val === "لا" ? "danger" : "info")}</li>`)
      .join("");
    out.innerHTML = `<div class="alert alert-ok" style="margin-top:8px">
      <i class="fas fa-circle-check"></i> <b>تم التحقق من الكود <code class="ltr">${U.esc(match.voteCode)}</code></b> (${U.esc(match.method || "تصويت إلكتروني")} — ${U.esc(match.recordedAt || "—")}):
      <ul style="padding-right:18px;margin-top:6px">${choicesHtml}</ul>
    </div>`;
  }

  function viewPV(id) {
    const r = window.state.results.find(x => x.id === id) || window.state.archive.find(x => x.id === id);
    if (!r) return;
    const dossier = window.state.dossiers.find(d => d.id === r.dossierId) || window.state.dossiers.find(d => d.assocId === r.assocId);
    const assoc = findA(r.assocId);
    const noQuorumReport = r.documentKind === "NO_QUORUM";
    const attsList = Array.isArray(r.attendanceSheet) ? r.attendanceSheet : [];
    const voteList = Array.isArray(r.voteItems) ? r.voteItems : [];
    const extraFilesList = Array.isArray(r.extraFiles) ? r.extraFiles : [];

    const qrBlock = U.renderQrHtml(r);

    const docSection = `
      <div class="pv-section" data-pv-sec="doc">
        <div class="pv-doc-paper">
          <div class="pv-header-grid" style="border:none;margin-bottom:6px;padding-bottom:0">
            <div style="flex:1">
              <div style="font-weight:800;color:var(--primary);font-size:13px">الجمهورية الجزائرية الديمقراطية الشعبية</div>
              <div style="font-weight:700;font-size:12px;color:var(--muted)">وزارة الشباب والرياضة • ${U.esc(U.roleLabel("INSPECTION", r.wilaya))}</div>
              <div class="pv-doc-title">${noQuorumReport ? "محضر عدم اكتمال النصاب القانوني للجمعية العامة" : `محضر رسمــي لاعتماد الجمعية العامة ${U.gaType(r.type)}`}</div>
              <div class="pv-doc-club">${U.esc(r.assocName)} (${U.esc(U.wName(r.wilaya))})</div>
            </div>
            <div class="pv-qr-stack">
              ${qrBlock}
              <div class="pv-print-attribution" id="pvPrintAttribution" data-print-label="وثيقة رسمية معتمدة برمجياً • التأشيرة: ${U.esc(r.inspectionVisa || "—")} • ${U.esc(r.accreditedAt || U.today())}"></div>
            </div>
          </div>

          <div class="pv-doc-para">
            بتاريخ <b>${U.esc(r.heldAt || "—")}</b> على الساعة <b>${U.esc(r.startTime || "09:30")}</b>، بقاعة <b>${U.esc(r.place || "المقر الرسمي")}</b>، انعقدت الجمعية العامة <b>${U.gaType(r.type)}</b> لجمعية <b>${U.esc(r.assocName)}</b> المسجلة تحت رقم الاعتماد <b class="ltr">${U.esc(assoc?.accreditation || "—")}</b>، بحضور <b>${U.esc(r.presentCount || "0")}</b> عضواً قانونياً مسدداً للاشتراك السنوي المحدد بـ <b>${U.esc(r.subscriptionFee || "1500")} دج</b>، بحضور ممثل مديرية الشباب والرياضة السيد(ة) <b>${U.esc(r.repName || "ممثل المديرية")}</b>.
          </div>

          ${noQuorumReport ? `
            <div class="alert alert-warn" style="margin:12px 0">
              <b>نتيجة الجلسة الأولى:</b> تعذر انعقاد الجمعية لعدم اكتمال النصاب القانوني (${r.presentCount}/${r.quorumRequired}). تُعقد الجلسة الثانية في الموعد المحدد قانوناً وتصح مهما كان عدد الحاضرين.
            </div>
          ` : `
            <div class="pv-doc-para">
              <b>جدول الأعمال المعالج والمصادق عليه:</b>
              <ol class="pv-doc-list">${(r.agenda || []).map(a => `<li>${U.esc(U.maskSensitiveText(a))}</li>`).join("")}</ol>
            </div>

            <div class="pv-doc-votes-block">
              <b>نتائج التصويت والاقتراع (${U.esc(r.votingMethod || "العلني")}):</b>
              <ul style="padding-right:16px;margin-top:6px">
                ${voteList.map(v => `<li><b>${U.esc(U.maskSensitiveText(v.title))}:</b> نعم: <b>${v.yes}</b> | لا: <b>${v.no}</b> | ممتنعون: <b>${v.abstain}</b> ${v.unanimous ? U.badge("بالإجماع", "ok") : ""}</li>`).join("") || "<li>—</li>"}
              </ul>
            </div>
          `}

          <div class="pv-doc-para">
            <b>الخلاصة الإدارية والقرار النهائي:</b><br>
            ${U.esc(U.maskSensitiveText(r.summary))}
          </div>

          <div class="pv-doc-meta-box">
            <dl class="kv">
              <dt>تأشيرة الاعتماد</dt><dd class="ltr"><b>${U.esc(r.inspectionVisa || "—")}</b></dd>
              <dt>تاريخ الاعتماد</dt><dd>${U.esc(r.accreditedAt || r.visaDate || "—")}</dd>
              <dt>جهة التأشير</dt><dd>${U.esc(r.inspectedBy || "المفتشية الولائية")}</dd>
              <dt>الرئيس الممارس</dt><dd>${U.esc(r.presidentName || "—")} (NIN: <span class="ltr">${U.esc(U.maskNin(r.presidentNin))}</span>)</dd>
            </dl>
          </div>
        </div>
      </div>
    `;

    const attSection = `
      <div class="pv-section hidden" data-pv-sec="att">
        <div class="panel">
          <div class="pv-att-header">
            <div class="pv-att-badge">بطاقة حضور الأعضاء المسجلين وتوثيق النصاب</div>
            <div class="small muted" style="margin-top:4px">${U.esc(r.assocName)} — ${U.gaType(r.type)} بتاريخ ${U.esc(r.heldAt || "—")}</div>
          </div>
          <div class="table-wrap">
            <table class="pv-att-table">
              <thead>
                <tr>
                  <th style="width:40px">#</th>
                  <th>اسم العضو الكامل</th>
                  <th>رقم التعريف الوطني (NIN)</th>
                  <th>الصفة / المنصب</th>
                  <th>فئة العضوية</th>
                  <th>حالة الاشتراك</th>
                  <th>التوقيع / الحضور</th>
                </tr>
              </thead>
              <tbody>
                ${attsList.map((m, idx) => {
                  const cat = window.AT_CONST.MEMBER_CATEGORIES[m.category] || window.AT_CONST.MEMBER_CATEGORIES.GENERAL;
                  const isNonVoting = m.category === "NON_VOTING";
                  return `<tr>
                    <td class="pv-att-num">${String(idx + 1).padStart(2, "0")}</td>
                    <td><b>${U.esc(m.name)}</b></td>
                    <td class="ltr">${U.esc(U.maskNin(m.idNumber || m.nin))}</td>
                    <td>${U.esc(m.position || "—")}</td>
                    <td>${U.badge(cat.label.split("(")[0].trim(), cat.badgeClass)}</td>
                    <td>${isNonVoting ? U.badge("مستثنى", "gray") : U.badge(m.paid ? "مسدد" : "غير مسدد", m.paid ? "ok" : "danger")}</td>
                    <td class="pv-att-sign">${m.signed ? U.badge("حاضر ومصادق", "ok") : U.badge("غائب", "gray")}</td>
                  </tr>`;
                }).join("") || `<tr><td colspan="7" class="empty">لا توجد قائمة حضور مسجلة.</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    window.UI.openModal(
      `معاينة وتوثيق المحضر — ${r.assocName}`,
      `
      <div class="tabs no-print" role="tablist">
        <button type="button" class="tab-btn pv-tab-btn active" data-pv-tab="all" onclick="AT_FLOWS.switchPvSection('all')"><i class="fas fa-layer-group"></i> العرض الشامل</button>
        <button type="button" class="tab-btn pv-tab-btn" data-pv-tab="doc" onclick="AT_FLOWS.switchPvSection('doc')"><i class="fas fa-file-contract"></i> نص المحضر والتأشيرة</button>
        <button type="button" class="tab-btn pv-tab-btn" data-pv-tab="att" onclick="AT_FLOWS.switchPvSection('att')"><i class="fas fa-users-viewfinder"></i> بطاقة الحضور والنصاب</button>
      </div>
      <div id="pv">
        ${docSection}
        ${attSection}
      </div>
      <div class="modal-actions no-print">
        <button type="button" class="btn btn-primary" onclick="AT_FLOWS.printPV('doc')"><i class="fas fa-print"></i> طباعة المحضر والتأشيرة</button>
        <button type="button" class="btn btn-blue" onclick="AT_FLOWS.printPV('all')"><i class="fas fa-file-pdf"></i> طباعة الوثيقة الكاملة مع جدول الحضور</button>
        <button type="button" class="btn" onclick="UI.closeModal()">إغلاق</button>
      </div>
      `,
      true
    );
  }

  return {
    installDemoModel,
    clearDemoData,
    createAssoc,
    setAssocStatus,
    regenCode,
    deleteAssoc,
    viewAssoc,
    addMember,
    removeMember,
    togglePaid,
    importMembers,
    addDossierFiles,
    requestGA,
    approveGA,
    rescheduleGA,
    postponeGA,
    cancelGA,
    addAgenda,
    sendInvites,
    completeSession,
    viewDossier,
    addCand,
    decideCand,
    referCandAsAppeal,
    addAppeal,
    decideAppeal,
    openInspectionWorkbench,
    confirmAccreditation,
    switchPvSection,
    printPV,
    verifyVoteCode,
    viewPV
  };
})();
