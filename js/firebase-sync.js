/* ===================== محرك المزامنة السحابية Firebase Realtime Database (مقيّد بالولاية + حل التعارضات) ===================== */
window.AT_SYNC = (() => {
  const U = window.AT_UTILS;
  const ROOT = "associatech_dz_rtdb";

  const inFlightOps = new Set();
  const seenDocMeta = new Map(); // docKey -> { updatedAt, rev }
  let lastSyncTime = null;
  let lastSyncError = "";
  let isSyncing = false;
  let nationalLoaded = false;
  let unsubscribers = [];

  function sanitizeDoc(obj) {
    if (window.AT_STATE?.sanitizeForFirestore) {
      return window.AT_STATE.sanitizeForFirestore(obj);
    }
    if (Array.isArray(obj)) return obj.map(sanitizeDoc);
    if (obj && typeof obj === "object") {
      const clean = {};
      for (const [k, v] of Object.entries(obj)) {
        if (v !== undefined) clean[k] = sanitizeDoc(v);
      }
      return clean;
    }
    return obj === undefined ? null : obj;
  }

  function rtdbPath(...parts) {
    const clean = parts.filter(Boolean).map(p => String(p).replace(/^\/+|\/+$/g, ""));
    return [ROOT, ...clean].join("/");
  }

  function getLastSyncTime() {
    return lastSyncTime;
  }

  function isCloudLoading() {
    return isSyncing;
  }

  function getActiveScope() {
    const u = window.currentUser;
    if (!u) return { preLogin: true, isNat: false, wilaya: "00" };
    const isNat = window.AT_CONST.NATIONAL_ROLES.includes(u.role);
    return { preLogin: false, isNat, wilaya: u.wilaya || "00" };
  }

  function setCloud(ok, label = "") {
    const el = U.$("cloudStatus");
    if (!el) return;
    if (label) {
      el.textContent = label;
      return;
    }
    const dirtyCount = Number(window.state?.sessionDirty?.count || 0);
    const queueCount = window.AT_STATE.getSyncQueue().length;
    const mode = window.AT_PERMS.getSettings().syncMode || "realtime";

    if (!ok) {
      const pending = dirtyCount + queueCount;
      el.textContent = pending > 0
        ? `🟠 محلي (${pending} في الطابور)`
        : "🟠 وضع محلي (Offline-First)";
      return;
    }
    if (queueCount > 0) {
      el.textContent = `🟡 طابور إعادة المحاولة (${queueCount})`;
      return;
    }
    if (mode === "session" && dirtyCount > 0) {
      el.textContent = `🟡 جلسة محلية (${dirtyCount} بانتظار المزامنة)`;
    } else {
      el.textContent = mode === "realtime"
        ? "🟢 متزامن لحظياً (RTDB)"
        : "🟢 متزامن (وضع الجلسة - RTDB)";
    }
  }

  function buildPlatformSummary() {
    const clubsByWilaya = {};
    const heldByWilaya = {};
    (window.state.associations || []).forEach(a => {
      if (a?.wilaya) clubsByWilaya[a.wilaya] = (clubsByWilaya[a.wilaya] || 0) + 1;
    });
    (window.state.archive || []).forEach(r => {
      if (r?.wilaya) heldByWilaya[r.wilaya] = (heldByWilaya[r.wilaya] || 0) + 1;
    });
    (window.state.results || []).filter(r => r.accredited).forEach(r => {
      if (r?.wilaya && !window.state.archive.some(arc => arc.pvId === r.id)) {
        heldByWilaya[r.wilaya] = (heldByWilaya[r.wilaya] || 0) + 1;
      }
    });
    return sanitizeDoc({
      rev: Number(window.state.meta?.rev || 1),
      updatedAt: new Date().toISOString(),
      originDevice: U.getDeviceId(),
      actor: window.currentUser?.username || "system",
      totals: {
        associations: window.state.associations.length,
        activeAssociations: window.state.associations.filter(a => a.status === "نشطة").length,
        dossiersPending: window.state.dossiers.filter(d => d.status === "PENDING").length,
        dossiersApproved: window.state.dossiers.filter(d => d.status === "APPROVED").length,
        resultsAccredited: window.state.results.filter(r => r.accredited).length,
        archiveTotal: (window.state.archive || []).length,
        appealsPending: window.state.appeals.filter(a => a.status === "PENDING").length,
        filesTotal: window.state.files.length
      },
      clubsByWilaya,
      heldByWilaya,
      settings: window.state.settings || {}
    });
  }

  function shouldAcceptDoc(docKey, data) {
    if (!data) return false;
    const myDevice = U.getDeviceId();
    if (data.opId && inFlightOps.has(data.opId)) return false;
    const seen = seenDocMeta.get(docKey);
    if (data.originDevice === myDevice && seen && !window.AT_STATE.isNewerRecord(data.updatedAt, seen.updatedAt, data.rev, seen.rev)) {
      return false;
    }
    if (seen && !window.AT_STATE.isNewerRecord(data.updatedAt, seen.updatedAt, data.rev, seen.rev)) {
      return false;
    }
    seenDocMeta.set(docKey, { updatedAt: data.updatedAt || "", rev: Number(data.rev || 0) });
    return true;
  }

  async function flushSessionChanges(forceAll = false) {
    const rt = window.FB_RTDB;
    if (!rt?.db) {
      setCloud(false);
      return false;
    }

    // تنظيف أي مهام Firestore قديمة عالقة في الطابور
    if (Array.isArray(window.state?.syncQueue)) {
      window.state.syncQueue = window.state.syncQueue.filter(op => op?.kind !== "FIRESTORE_BATCH");
    }
    window.AT_STATE?.dequeueSyncOp?.("FIRESTORE_FLUSH");

    const dirty = window.state.sessionDirty || window.AT_STATE.emptyDirty();
    if (!forceAll && Number(dirty.count || 0) === 0) {
      window.AT_STATE.dequeueSyncOp("RTDB_FLUSH");
      setCloud(true);
      return true;
    }

    const opId = U.uid("OP");
    inFlightOps.add(opId);

    try {
      const nowIso = new Date().toISOString();
      const myDevice = U.getDeviceId();
      const nextRev = Number(window.state.meta?.rev || 0) + 1;
      const updates = {};

      window.state.meta = sanitizeDoc({
        schemaVersion: window.AT_STATE.SCHEMA_VERSION,
        rev: nextRev,
        updatedAt: nowIso,
        originDevice: myDevice,
        actor: window.currentUser?.username || "system"
      });

      // 1) الجمعيات المتأثرة + المحذوفة + فهرس الملفات
      const affectedClubIds = forceAll
        ? window.state.associations.map(a => a.id)
        : Array.from(new Set([
            ...(dirty.clubs || []),
            ...(dirty.deletedClubs || []),
            ...window.state.dossiers.filter(d => (dirty.dossiers || []).includes(d.id)).map(d => d.assocId)
          ])).filter(Boolean);

      const existingClubIds = new Set(window.state.associations.map(a => a.id));
      affectedClubIds.forEach(cid => {
        const club = window.state.associations.find(a => a.id === cid);
        const docKey = `club:${cid}`;
        seenDocMeta.set(docKey, { updatedAt: nowIso, rev: nextRev });

        if (!club || !existingClubIds.has(cid)) {
          const wFallback = window.currentUser?.wilaya || (dirty.wilayas && dirty.wilayas[0]) || "00";
          updates[rtdbPath("clubs", cid)] = sanitizeDoc({
            clubId: cid,
            wilaya: wFallback,
            deleted: true,
            updatedAt: nowIso,
            rev: nextRev,
            originDevice: myDevice,
            opId
          });
          return;
        }

        const clubDossiers = window.state.dossiers.filter(d => d.assocId === cid);
        const clubCandidates = window.state.candidates.filter(c => c.assocId === cid);
        const clubAppeals = window.state.appeals.filter(p => p.assocId === cid);
        const clubResults = window.state.results.filter(r => r.assocId === cid);

        updates[rtdbPath("clubs", cid)] = sanitizeDoc({
          clubId: club.id,
          wilaya: club.wilaya || "00",
          status: club.status || "نشطة",
          deleted: false,
          club,
          dossiers: clubDossiers,
          candidates: clubCandidates,
          appeals: clubAppeals,
          results: clubResults,
          updatedAt: nowIso,
          rev: nextRev,
          originDevice: myDevice,
          opId
        });

        clubDossiers.forEach(d => {
          if (!d?.id) return;
          updates[rtdbPath("dossiers", d.id)] = sanitizeDoc({
            dossierId: d.id,
            assocId: d.assocId || "",
            wilaya: d.wilaya || club.wilaya || "00",
            status: d.status || "PENDING",
            type: d.type || "AGO",
            submittedAt: d.submittedAt || "",
            updatedAt: nowIso
          });
        });
      });

      // 2) الحوكمة والإعدادات ومصفوفة الصلاحيات
      if (forceAll || dirty.governance || (dirty.wilayas || []).length) {
        const scopeWilayas = forceAll
          ? ["00"]
          : (dirty.wilayas?.length ? dirty.wilayas : [window.currentUser?.wilaya || "00"]);

        scopeWilayas.forEach(w => {
          const isNatScope = !w || w === "00";
          const govDocId = isNatScope ? "national_summary" : `wilaya_${w}`;
          seenDocMeta.set(`gov:${govDocId}`, { updatedAt: nowIso, rev: nextRev });

          updates[rtdbPath("governance", govDocId)] = sanitizeDoc({
            scope: govDocId,
            wilaya: w || "00",
            accounts: isNatScope ? window.state.accounts : window.state.accounts.filter(a => a.wilaya === w),
            entities: isNatScope ? window.state.entities : window.state.entities.filter(e => e.wilaya === w),
            directorates: isNatScope ? window.state.directorates : window.state.directorates.filter(d => d.wilaya === w),
            representatives: isNatScope ? window.state.representatives : window.state.representatives.filter(r => r.wilaya === w),
            notifications: (window.state.notifications || []).slice(0, 150),
            settings: window.state.settings || {},
            permissions: window.state.permissions || {},
            updatedAt: nowIso,
            rev: nextRev,
            originDevice: myDevice,
            opId
          });
        });
      }

      // 3) الملفات الوصفية فقط (تجريد dataBase64 قبل الرفع)
      if (forceAll || dirty.files) {
        (window.state.files || []).slice(0, 80).forEach(f => {
          if (!f?.id) return;
          const { dataBase64, ...cleanMeta } = f;
          seenDocMeta.set(`file:${f.id}`, { updatedAt: nowIso, rev: nextRev });
          updates[rtdbPath("files", f.id)] = sanitizeDoc({
            fileId: f.id,
            wilaya: f.wilaya || "00",
            assocId: f.assocId || "",
            deleted: Boolean(f.deleted),
            file: cleanMeta,
            updatedAt: nowIso,
            rev: nextRev,
            originDevice: myDevice,
            opId
          });
        });
      }

      // 4) الأرشيف الدائم
      if (forceAll || dirty.archive) {
        (window.state.archive || []).slice(0, 120).forEach(arc => {
          if (!arc?.id) return;
          seenDocMeta.set(`arc:${arc.id}`, { updatedAt: nowIso, rev: nextRev });
          updates[rtdbPath("archive", arc.id)] = sanitizeDoc({
            ...arc,
            updatedAt: nowIso,
            rev: nextRev,
            originDevice: myDevice,
            opId
          });
        });
      }

      // 5) السجل الرقمي (مقسم حسب الولاية والشهر)
      if (forceAll || dirty.audit) {
        const w = window.currentUser?.wilaya || "00";
        const ym = new Date().toISOString().slice(0, 7).replace("-", "");
        updates[rtdbPath("audit", `logs_${w}_${ym}`)] = sanitizeDoc({
          wilaya: w,
          logs: (window.state.auditLogs || []).filter(l => w === "00" || l.wilaya === w).slice(0, 60),
          updatedAt: nowIso
        });
      }

      // 6) ملخص المنصة الخفيف
      const summaryData = buildPlatformSummary();
      updates[rtdbPath("summary")] = summaryData;
      updates[rtdbPath("stateMeta")] = sanitizeDoc({
        summary: summaryData,
        rev: nextRev,
        updatedAt: nowIso
      });

      await rt.update(rt.ref(rt.db), updates);

      window.state.sessionDirty = window.AT_STATE.emptyDirty();
      window.AT_STATE.dequeueSyncOp("FIRESTORE_FLUSH");
      window.AT_STATE.dequeueSyncOp("RTDB_FLUSH");
      window.AT_STATE.persistLocal();
      lastSyncTime = new Date().toLocaleTimeString("fr-DZ");
      lastSyncError = "";
      setCloud(true);
      window.AT_STATE.emit("sync:status", { ok: true, lastSyncTime });
      return true;
    } catch (err) {
      lastSyncError = err?.message || "تعذّر الحفظ في Realtime Database";
      console.warn("تعذرت المزامنة مع Realtime Database:", err);
      window.AT_STATE.enqueueSyncOp({
        id: "RTDB_FLUSH",
        kind: "RTDB_BATCH",
        label: `دفعة تعديلات RTDB (${dirty.count || 1})`,
        lastError: lastSyncError
      });
      setCloud(false);
      window.AT_STATE.emit("sync:status", { ok: false, error: lastSyncError });
      return false;
    } finally {
      setTimeout(() => { inFlightOps.delete(opId); }, 1500);
    }
  }

  function mergeClubMap(clubsObj, scope) {
    if (!clubsObj || typeof clubsObj !== "object") return false;
    let changed = false;
    const clubMap = new Map(window.state.associations.map(a => [a.id, a]));
    const dossierMap = new Map(window.state.dossiers.map(d => [d.id, d]));
    const candMap = new Map(window.state.candidates.map(c => [c.id, c]));
    const appealMap = new Map(window.state.appeals.map(p => [p.id, p]));
    const resMap = new Map(window.state.results.map(r => [r.id, r]));
    const deletedIds = new Set();

    Object.entries(clubsObj).forEach(([key, data]) => {
      if (!data || typeof data !== "object") return;
      const w = data.wilaya || data.club?.wilaya || "00";
      if (!scope.isNat && scope.wilaya !== "00" && w !== scope.wilaya) return;

      const docKey = `club:${data.clubId || key}`;
      if (!shouldAcceptDoc(docKey, data)) return;

      changed = true;
      if (data.deleted && data.clubId) {
        clubMap.delete(data.clubId);
        deletedIds.add(data.clubId);
        return;
      }
      if (data.club && data.club.id) {
        const localClub = clubMap.get(data.club.id);
        if (!localClub || window.AT_STATE.isNewerRecord(data.updatedAt, localClub.updatedAt, data.rev)) {
          clubMap.set(data.club.id, { ...data.club, updatedAt: data.updatedAt || data.club.updatedAt });
        }
      }
      if (Array.isArray(data.dossiers)) data.dossiers.forEach(d => d?.id && dossierMap.set(d.id, d));
      if (Array.isArray(data.candidates)) data.candidates.forEach(c => c?.id && candMap.set(c.id, c));
      if (Array.isArray(data.appeals)) data.appeals.forEach(p => p?.id && appealMap.set(p.id, p));
      if (Array.isArray(data.results)) data.results.forEach(r => r?.id && resMap.set(r.id, r));
    });

    if (!changed) return false;
    window.state.associations = Array.from(clubMap.values());
    window.state.dossiers = Array.from(dossierMap.values()).filter(d => !deletedIds.has(d.assocId));
    window.state.candidates = Array.from(candMap.values()).filter(c => !deletedIds.has(c.assocId));
    window.state.appeals = Array.from(appealMap.values()).filter(p => !deletedIds.has(p.assocId));
    window.state.results = Array.from(resMap.values()).filter(r => !deletedIds.has(r.assocId));
    return true;
  }

  function mergeGovMap(govObj, filterIds = null) {
    if (!govObj || typeof govObj !== "object") return false;
    let changed = false;
    const repMap = new Map(window.state.representatives.map(r => [r.id, r]));
    const accMap = new Map(window.state.accounts.map(a => [a.username, a]));
    const entMap = new Map(window.state.entities.map(e => [e.id, e]));
    const nMap = new Map(window.state.notifications.map(n => [n.id, n]));

    Object.entries(govObj).forEach(([id, g]) => {
      if (Array.isArray(filterIds) && !filterIds.includes(id)) return;
      if (!g || typeof g !== "object") return;
      if (!shouldAcceptDoc(`gov:${id}`, g)) return;
      changed = true;
      if (Array.isArray(g.accounts)) g.accounts.forEach(a => a?.username && accMap.set(a.username, a));
      if (Array.isArray(g.entities)) g.entities.forEach(e => e?.id && entMap.set(e.id, e));
      if (Array.isArray(g.representatives)) g.representatives.forEach(r => r?.id && repMap.set(r.id, r));
      if (Array.isArray(g.notifications)) g.notifications.forEach(n => n?.id && nMap.set(n.id, n));
      if (g.scope === "national_summary" || id === "national_summary") {
        if (g.settings) window.state.settings = { ...window.state.settings, ...g.settings };
        if (g.permissions) window.state.permissions = { ...window.state.permissions, ...g.permissions };
      }
    });

    repMap.forEach(rep => {
      if (!rep || rep.status !== "PENDING") return;
      const noticeId = `NOTICE-${rep.id}`;
      if (nMap.has(noticeId)) return;
      nMap.set(noticeId, {
        id: noticeId,
        repId: rep.id,
        title: "طلب تسجيل ممثل مديرية جديد",
        body: `${rep.fullName || "ممثل جديد"} — ${rep.grade || "ممثل مديرية"} — الولاية ${rep.wilaya || ""}. يرجى مراجعة الطلب في إطار ممثلي المديرية.`,
        target: `ROLE:DJS-BUREAU:W:${rep.wilaya || "00"}`,
        sentAt: rep.submittedAt || new Date().toISOString(),
        by: "تطبيق ممثل المديرية"
      });
      changed = true;
    });

    if (!changed) return false;
    window.state.accounts = Array.from(accMap.values());
    window.state.entities = Array.from(entMap.values());
    window.state.representatives = Array.from(repMap.values());
    window.state.notifications = Array.from(nMap.values()).slice(0, 150);
    return true;
  }

  function mergeFilesMap(filesObj, scope) {
    if (!filesObj || typeof filesObj !== "object") return false;
    let changed = false;
    const fMap = new Map(window.state.files.map(f => [f.id, f]));
    Object.entries(filesObj).forEach(([key, fd]) => {
      if (!fd || typeof fd !== "object") return;
      const w = fd.wilaya || fd.file?.wilaya || "00";
      if (!scope.isNat && scope.wilaya !== "00" && w !== scope.wilaya) return;
      if (!shouldAcceptDoc(`file:${key}`, fd)) return;
      const fid = fd.fileId || fd.file?.id || key;
      if (fd.deleted) {
        if (fMap.delete(fid)) changed = true;
        return;
      }
      if (fd.file && fd.file.id) {
        const localF = fMap.get(fd.file.id);
        if (!localF || window.AT_STATE.isNewerRecord(fd.updatedAt, localF.updatedAt, fd.rev)) {
          fMap.set(fd.file.id, { ...fd.file, updatedAt: fd.updatedAt || fd.file.updatedAt });
          changed = true;
        }
      }
    });
    if (changed) window.state.files = Array.from(fMap.values());
    return changed;
  }

  function mergeArchiveMap(arcObj, scope) {
    if (!arcObj || typeof arcObj !== "object") return false;
    let changed = false;
    const arcMap = new Map((window.state.archive || []).map(x => [x.id, x]));
    Object.entries(arcObj).forEach(([key, ad]) => {
      if (!ad || typeof ad !== "object") return;
      const w = ad.wilaya || "00";
      if (!scope.isNat && scope.wilaya !== "00" && w !== scope.wilaya) return;
      const id = ad.id || key;
      if (id && shouldAcceptDoc(`arc:${id}`, ad)) {
        arcMap.set(id, { ...ad, id });
        changed = true;
      }
    });
    if (changed) window.state.archive = Array.from(arcMap.values());
    return changed;
  }

  function mergeFieldReportsMap(reportsObj, scope) {
    if (!reportsObj || typeof reportsObj !== "object") return false;
    let changed = false;
    const results = new Map(window.state.results.map(r => [r.id, r]));
    const dossiers = new Map(window.state.dossiers.map(d => [d.id, d]));
    const fieldReportsMap = new Map((window.state.fieldReports || []).map(r => [r.id, r]));

    Object.entries(reportsObj).forEach(([key, report]) => {
      if (!report || typeof report !== "object") return;
      const w = report.wilaya || "00";
      if (!scope.isNat && scope.wilaya !== "00" && w !== scope.wilaya) return;
      const id = report.id || key;
      if (!id || !report.assocId || !shouldAcceptDoc(`field-report:${id}`, report)) return;

      fieldReportsMap.set(id, {
        ...report,
        id,
        source: "APP",
        accredited: false,
        documentKind: report.documentKind || (report.isCancelledForQuorum ? "NO_QUORUM" : "PV"),
        place: report.place || report.reportData?.place || "",
        presentCount: Number(report.presentCount ?? report.reportData?.presentCount ?? 0),
        quorumRequired: Number(report.quorumRequired ?? report.reportData?.quorumRequired ?? 0),
        updatedAt: report.updatedAt || report.submittedAt
      });

      const existing = results.get(id);
      if (!existing || !existing.accredited) {
        results.set(id, {
          ...report,
          id,
          source: "APP",
          accredited: false,
          documentKind: report.documentKind || (report.isCancelledForQuorum ? "NO_QUORUM" : "PV"),
          place: report.place || report.reportData?.place || "",
          presentCount: Number(report.presentCount ?? report.reportData?.presentCount ?? 0),
          quorumRequired: Number(report.quorumRequired ?? report.reportData?.quorumRequired ?? 0),
          updatedAt: report.updatedAt || report.submittedAt
        });
      }

      const dossier = dossiers.get(report.dossierId);
      if (dossier && report.dossierStatus) {
        dossiers.set(dossier.id, {
          ...dossier,
          status: report.dossierStatus,
          secondConvocationDate: report.secondConvocationDate || dossier.secondConvocationDate
        });
      }
      changed = true;
    });

    if (changed) {
      window.state.fieldReports = Array.from(fieldReportsMap.values());
      window.state.results = Array.from(results.values());
      window.state.dossiers = Array.from(dossiers.values());
    }
    return changed;
  }

  async function pullFromCloudOnStartup() {
    const rt = window.FB_RTDB;
    if (!rt?.db) {
      setCloud(false);
      return false;
    }

    const scope = getActiveScope();
    isSyncing = true;
    setCloud(true, "🔄 جارٍ المزامنة مع RTDB...");
    window.AT_STATE.emit("sync:loading", true);

    try {
      if (Number(window.state.sessionDirty?.count || 0) > 0) {
        await flushSessionChanges(false);
      }

      const sumSnap = await rt.get(rt.ref(rt.db, rtdbPath("summary")));
      if (sumSnap.exists()) {
        const sum = sumSnap.val();
        if (sum && typeof sum === "object") {
          window.state.cloudSummary = sum;
          if (sum.rev) window.state.meta.rev = Math.max(Number(window.state.meta.rev || 1), Number(sum.rev));
          if (sum.settings) window.state.settings = { ...window.state.settings, ...sum.settings };
        }
      }

      if (scope.preLogin) {
        const govSnap = await rt.get(rt.ref(rt.db, rtdbPath("governance")));
        const hasGov = govSnap.exists();
        if (hasGov) mergeGovMap(govSnap.val());
        if (!sumSnap.exists() && !hasGov) {
          await flushSessionChanges(true);
        }
      } else if (scope.isNat) {
        const [clubsSnap, govSnap, filesSnap, archiveSnap, reportsSnap] = await Promise.all([
          rt.get(rt.ref(rt.db, rtdbPath("clubs"))),
          rt.get(rt.ref(rt.db, rtdbPath("governance"))),
          rt.get(rt.ref(rt.db, rtdbPath("files"))),
          rt.get(rt.ref(rt.db, rtdbPath("archive"))),
          rt.get(rt.ref(rt.db, rtdbPath("fieldReports")))
        ]);
        if (clubsSnap.exists()) mergeClubMap(clubsSnap.val(), scope);
        if (govSnap.exists()) mergeGovMap(govSnap.val());
        if (filesSnap.exists()) mergeFilesMap(filesSnap.val(), scope);
        if (archiveSnap.exists()) mergeArchiveMap(archiveSnap.val(), scope);
        if (reportsSnap.exists()) mergeFieldReportsMap(reportsSnap.val(), scope);
        nationalLoaded = true;
      } else {
        const w = scope.wilaya;
        const [clubsSnap, natGovSnap, wGovSnap, filesSnap, archiveSnap, reportsSnap] = await Promise.all([
          rt.get(rt.ref(rt.db, rtdbPath("clubs"))),
          rt.get(rt.ref(rt.db, rtdbPath("governance", "national_summary"))),
          rt.get(rt.ref(rt.db, rtdbPath("governance", `wilaya_${w}`))),
          rt.get(rt.ref(rt.db, rtdbPath("files"))),
          rt.get(rt.ref(rt.db, rtdbPath("archive"))),
          rt.get(rt.ref(rt.db, rtdbPath("fieldReports")))
        ]);
        if (clubsSnap.exists()) mergeClubMap(clubsSnap.val(), scope);
        const govBundle = {};
        if (natGovSnap.exists()) govBundle["national_summary"] = natGovSnap.val();
        if (wGovSnap.exists()) govBundle[`wilaya_${w}`] = wGovSnap.val();
        if (Object.keys(govBundle).length) mergeGovMap(govBundle);
        if (filesSnap.exists()) mergeFilesMap(filesSnap.val(), scope);
        if (archiveSnap.exists()) mergeArchiveMap(archiveSnap.val(), scope);
        if (reportsSnap.exists()) mergeFieldReportsMap(reportsSnap.val(), scope);
      }

      window.AT_STATE.persistLocal();
      lastSyncTime = new Date().toLocaleTimeString("fr-DZ");
      lastSyncError = "";
      isSyncing = false;
      setCloud(true);
      window.AT_STATE.emit("sync:loading", false);
      window.AT_STATE.emit("state:changed", { source: "remote" });
      return true;
    } catch (e) {
      lastSyncError = e?.message || "فشلت المزامنة الأولية مع RTDB";
      console.warn("فشلت المزامنة الأولية مع RTDB:", e);
      isSyncing = false;
      setCloud(false);
      window.AT_STATE.emit("sync:loading", false);
      return false;
    }
  }

  async function loadNationalOverviewData() {
    const rt = window.FB_RTDB;
    if (!rt?.db || nationalLoaded) return false;
    try {
      const [clubsSnap, archiveSnap] = await Promise.all([
        rt.get(rt.ref(rt.db, rtdbPath("clubs"))),
        rt.get(rt.ref(rt.db, rtdbPath("archive")))
      ]);
      const scope = { preLogin: false, isNat: true, wilaya: "00" };
      if (clubsSnap.exists()) mergeClubMap(clubsSnap.val(), scope);
      if (archiveSnap.exists()) mergeArchiveMap(archiveSnap.val(), scope);
      nationalLoaded = true;
      window.AT_STATE.persistLocal();
      window.AT_STATE.emit("state:changed", { source: "remote" });
      return true;
    } catch {
      return false;
    }
  }

  function stopListeners() {
    unsubscribers.forEach(fn => { try { fn(); } catch {} });
    unsubscribers = [];
    nationalLoaded = false;
  }

  function attachRealtimeListeners() {
    stopListeners();
    const rt = window.FB_RTDB;
    if (!rt?.db) return;
    const mode = window.AT_PERMS.getSettings().syncMode || "realtime";
    if (mode !== "realtime") return;

    const scope = getActiveScope();
    if (scope.preLogin) return;

    const onRemoteChange = () => {
      lastSyncTime = new Date().toLocaleTimeString("fr-DZ");
      window.AT_STATE.persistLocal();
      setCloud(true);
      window.AT_STATE.emit("state:changed", { source: "remote" });
    };

    try {
      unsubscribers.push(
        rt.onValue(rt.ref(rt.db, rtdbPath("summary")), snap => {
          if (!snap.exists()) return;
          const sum = snap.val();
          if (!sum || sum.originDevice === U.getDeviceId()) return;
          window.state.cloudSummary = sum;
          if (sum.settings) window.state.settings = { ...window.state.settings, ...sum.settings };
          onRemoteChange();
        }),
        rt.onValue(rt.ref(rt.db, rtdbPath("clubs")), snap => {
          if (snap.exists() && mergeClubMap(snap.val(), scope)) onRemoteChange();
        }),
        rt.onValue(rt.ref(rt.db, rtdbPath("files")), snap => {
          if (snap.exists() && mergeFilesMap(snap.val(), scope)) onRemoteChange();
        }),
        rt.onValue(rt.ref(rt.db, rtdbPath("archive")), snap => {
          if (snap.exists() && mergeArchiveMap(snap.val(), scope)) onRemoteChange();
        }),
        rt.onValue(rt.ref(rt.db, rtdbPath("fieldReports")), snap => {
          if (snap.exists() && mergeFieldReportsMap(snap.val(), scope)) onRemoteChange();
        })
      );

      if (scope.isNat) {
        unsubscribers.push(
          rt.onValue(rt.ref(rt.db, rtdbPath("governance")), snap => {
            if (snap.exists() && mergeGovMap(snap.val())) onRemoteChange();
          })
        );
      } else {
        const w = scope.wilaya;
        unsubscribers.push(
          rt.onValue(rt.ref(rt.db, rtdbPath("governance", "national_summary")), snap => {
            if (snap.exists() && mergeGovMap({ national_summary: snap.val() }, ["national_summary"])) onRemoteChange();
          }),
          rt.onValue(rt.ref(rt.db, rtdbPath("governance", `wilaya_${w}`)), snap => {
            if (snap.exists() && mergeGovMap({ [`wilaya_${w}`]: snap.val() }, [`wilaya_${w}`])) onRemoteChange();
          })
        );
      }
    } catch (e) {
      console.warn("تعذر تشغيل مستمعي Realtime Database:", e);
    }
  }

  async function onSessionOpened() {
    await pullFromCloudOnStartup();
    attachRealtimeListeners();
  }

  function startRealtime() {
    if (startRealtime.started) return;
    startRealtime.started = true;
    pullFromCloudOnStartup().then(() => attachRealtimeListeners());
  }

  async function retrySyncQueue() {
    window.UI?.toast?.("جارٍ إعادة محاولة مزامنة الطابور العالق…");
    const rtOk = await flushSessionChanges(false);
    const mailRes = window.AT_MAIL?.retryPendingFiles
      ? await window.AT_MAIL.retryPendingFiles()
      : { total: 0, succeeded: 0 };

    const noticeOps = window.AT_STATE.getSyncQueue().filter(x => x.kind === "EMAIL_NOTICE" && x.payload);
    let noticesOk = 0;
    for (const op of noticeOps) {
      const r = await window.AT_MAIL.bridgePost(op.payload);
      if (r.ok && r.confirmed) {
        window.AT_STATE.dequeueSyncOp(op.id);
        noticesOk++;
      }
    }

    setCloud(Boolean(window.FB_RTDB?.db && rtOk));
    window.App?.render?.();
    const msg = `RTDB: ${rtOk ? "متزامن" : "معلّق"} | الملفات: ${mailRes.succeeded}/${mailRes.total} | البريد: ${noticesOk}/${noticeOps.length}`;
    window.UI?.toast?.(msg, rtOk && mailRes.succeeded === mailRes.total ? "ok" : "warn");
  }

  function openSyncQueueModal() {
    const queue = window.AT_STATE.getSyncQueue();
    const dirtyCount = Number(window.state?.sessionDirty?.count || 0);
    const mode = window.AT_PERMS.getSettings().syncMode || "realtime";
    const scope = getActiveScope();

    const rows = queue.map(q => `<tr>
      <td><b>${U.esc(q.label)}</b><div class="small muted">${U.esc(q.kind)}</div></td>
      <td class="small">${U.esc(q.lastError || "—")}</td>
      <td>${Number(q.retries || 1)}</td>
      <td class="small">${U.esc((q.updatedAt || "").replace("T", " ").slice(0, 19))}</td>
    </tr>`);

    window.UI.openModal(
      "حالة المزامنة وطابور العمليات",
      `<div class="cards" style="margin-bottom:12px">
        <div class="stat"><b>${window.FB_RTDB?.db ? "RTDB متصل" : "محلي"}</b><span>قاعدة البيانات</span></div>
        <div class="stat blue"><b>${mode === "realtime" ? "لحظية" : "جلسة"}</b><span>نمط المزامنة</span></div>
        <div class="stat ${dirtyCount ? "warn" : ""}"><b>${dirtyCount}</b><span>تعديلات غير مرفوعة</span></div>
        <div class="stat ${queue.length ? "dang" : ""}"><b>${queue.length}</b><span>عمليات بانتظار الإعادة</span></div>
      </div>
      <div class="alert alert-info">
        <b>نطاق الاستعلام الفعّال:</b> ${scope.isNat ? "الوطن كامل (صلاحية وطنية)" : `مقيّد بولاية ${U.esc(U.wName(scope.wilaya))}`}<br>
        <b>آخر مزامنة ناجحة:</b> ${U.esc(lastSyncTime || "لم تتم بعد")}
        ${lastSyncError ? `<br><span style="color:var(--danger)"><b>آخر خطأ:</b> ${U.esc(lastSyncError)}</span>` : ""}
      </div>
      ${window.UI.table(["العملية / الملف", "تفاصيل الخطأ", "المحاولات", "آخر محاولة"], rows, "طابور إعادة المحاولة فارغ — جميع العمليات متزامنة.")}
      <div class="modal-actions">
        <button type="button" class="btn btn-primary" onclick="AT_SYNC.retrySyncQueue()"><i class="fas fa-rotate"></i> إعادة محاولة المزامنة الآن</button>
        <button type="button" class="btn" onclick="UI.closeModal()">إغلاق</button>
      </div>`,
      true
    );
  }

  return {
    getLastSyncTime,
    isCloudLoading,
    setCloud,
    flushSessionChanges,
    pullFromCloudOnStartup,
    loadNationalOverviewData,
    attachRealtimeListeners,
    stopListeners,
    onSessionOpened,
    startRealtime,
    retrySyncQueue,
    openSyncQueueModal
  };
})();
