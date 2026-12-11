/* ===================== النماذج التجريبية ومولد البيانات الأولية ===================== */
window.AT_SEED = (() => {
  // تم تحميل وحدة البذرة قبل وحدة state.js، لذلك نستخدم Proxy كسول لتجنب capture لـ AT_UTILS غير المعرّف بعد.
  const U = new Proxy({}, {
    get(_target, prop) {
      return window.AT_UTILS?.[prop];
    }
  });

  function buildClean() {
    const defaultAccounts = [
      { username: "ADMIN-2026", code: "ADMIN-2026", role: "ADMIN-ALL", wilaya: "00", name: "مسؤول النظام العام" },
      { username: "MIN-2026-9999", code: "MIN-2026-9999", role: "MJS-MINISTER", wilaya: "00", name: "السيد وزير الشباب والرياضة" },
      { username: "MJS-2026-1111", code: "MJS-2026-1111", role: "MJS-ADMIN", wilaya: "00", name: "الإدارة المركزية لوزارة الشباب والرياضة" },
      { username: "DIR-04-7777", code: "DIR-04-7777", role: "DJS-DIRECTOR", wilaya: "04", name: "مدير الشباب والرياضة — ولاية أم البواقي", entityId: "DIR-04" },
      { username: "DJS-04-8821", code: "DJS-04-8821", role: "DJS-BUREAU", wilaya: "04", name: "مكتب الجمعيات — ولاية أم البواقي", entityId: "DJS-04" },
      { username: "INS-04-5555", code: "INS-04-5555", role: "INSPECTION", wilaya: "04", name: "المفتشية الولائية — ولاية أم البواقي", entityId: "INS-04" },
      { username: "DIR-16-7777", code: "DIR-16-7777", role: "DJS-DIRECTOR", wilaya: "16", name: "مدير الشباب والرياضة — ولاية الجزائر", entityId: "DIR-16" },
      { username: "DJS-16-8821", code: "DJS-16-8821", role: "DJS-BUREAU", wilaya: "16", name: "مكتب الجمعيات — ولاية الجزائر", entityId: "DJS-16" },
      { username: "INS-16-5555", code: "INS-16-5555", role: "INSPECTION", wilaya: "16", name: "المفتشية الولائية — ولاية الجزائر", entityId: "INS-16" }
    ];

    const defaultEntities = [
      { id: "DIR-04", type: "DIRECTORATE", wilaya: "04", code: "DIR-04-7777", email: "djs04@mjs.gov.dz", name: "مديرية الشباب والرياضة — ولاية أم البواقي", active: true },
      { id: "DJS-04", type: "BUREAU", wilaya: "04", code: "DJS-04-8821", email: "bureau04@mjs.gov.dz", name: "مكتب الجمعيات والأنشطة — أم البواقي", active: true },
      { id: "INS-04", type: "INSPECTION", wilaya: "04", code: "INS-04-5555", email: "inspection04@mjs.gov.dz", name: "المفتشية الولائية — أم البواقي", active: true },
      { id: "DIR-16", type: "DIRECTORATE", wilaya: "16", code: "DIR-16-7777", email: "djs16@mjs.gov.dz", name: "مديرية الشباب والرياضة — ولاية الجزائر", active: true },
      { id: "DJS-16", type: "BUREAU", wilaya: "16", code: "DJS-16-8821", email: "bureau16@mjs.gov.dz", name: "مكتب الجمعيات والأنشطة — الجزائر", active: true },
      { id: "INS-16", type: "INSPECTION", wilaya: "16", code: "INS-16-5555", email: "inspection16@mjs.gov.dz", name: "المفتشية الولائية — الجزائر", active: true }
    ];

    const defaultDirectorates = window.AT_CONST.PILOT_WILAYAS.map(([w, name]) => ({
      wilaya: w, name: `مديرية الشباب والرياضة لولاية ${name}`
    }));

    return {
      schemaVersion: 2,
      meta: {
        schemaVersion: 2,
        rev: 1,
        updatedAt: new Date().toISOString(),
        originDevice: U.getDeviceId(),
        actor: "system",
        modelName: "نظام موحد خالي (بدون معطيات)"
      },
      settings: window.AT_PERMS.DEFAULT_SETTINGS,
      permissions: window.AT_PERMS.cloneDefaults(),
      accounts: defaultAccounts,
      entities: defaultEntities,
      directorates: defaultDirectorates,
      representatives: [],
      associations: [],
      dossiers: [],
      candidates: [],
      appeals: [],
      results: [],
      archive: [],
      fieldReports: [],
      files: [],
      notifications: [],
      auditLogs: []
    };
  }

  function buildModel1() {
    const clean = buildClean();
    clean.meta.modelName = "النموذج التجريبي 1: الجمعيات والنشاط الميداني";

    clean.associations = [
      { id: "club-04-01", wilaya: "04", name: "نادي اتحاد أم البواقي لكرة القدم", level: "بلدية", accreditation: "2021/04/102", email: "champdetirainmlila@gmail.com", status: "نشطة", accessCode: "CLB04-102" },
      { id: "club-04-02", wilaya: "04", name: "جمعية أمل عين مليلة للجمباز", level: "بلدية", accreditation: "2020/04/205", email: "popip0001000@gmail.com", status: "نشطة", accessCode: "CLB04-205" },
      { id: "club-16-01", wilaya: "16", name: "نادي مولودية الجزائر للسباحة", level: "ولائية", accreditation: "2019/16/088", email: "mca.swimming@gmail.com", status: "نشطة", accessCode: "CLB16-088" },
      { id: "club-25-01", wilaya: "25", name: "رابطة قسنطينة للشطرنج", level: "رابطة", accreditation: "2018/25/301", email: "chess.constantine@gmail.com", status: "نشطة", accessCode: "CLB25-301" }
    ];

    clean.accounts.push(
      { username: "club-04-01", code: "CLB04-102", role: "CLUB", wilaya: "04", name: "نادي اتحاد أم البواقي", assocId: "club-04-01" },
      { username: "club-04-02", code: "CLB04-205", role: "CLUB", wilaya: "04", name: "جمعية أمل عين مليلة", assocId: "club-04-02" }
    );

    clean.dossiers = [
      {
        id: "DOS-04-01", wilaya: "04", assocId: "club-04-01", assocName: "نادي اتحاد أم البواقي لكرة القدم",
        type: "AGO", status: "APPROVED", submittedAt: U.today(), time: "09:30", place: "القاعة المتعددة الرياضات أم البواقي",
        repName: "الأستاذ رشيد المفتش", repId: "INS-04",
        agenda: ["المصادقة على التقرير الأدبي", "المصادقة على التقرير المالي", "برنامج النشاط السنوي"],
        members: [
          { name: "عمر بن بلقاسم", nin: "1985040100011111", category: "EXECUTIVE", position: "رئيس الجمعية", paid: true },
          { name: "كمال زروقي", nin: "1988040100022222", category: "EXECUTIVE", position: "الأمين العام", paid: true },
          { name: "سليم مدرب", nin: "1980040100033333", category: "NON_VOTING", position: "مدرب الفئات", paid: true }
        ]
      }
    ];

    clean.auditLogs = [
      { id: "LOG-M1-01", timestamp: U.nowStr(), wilaya: "04", actor: "ADMIN-ALL", action: "تنصيب النموذج التجريبي 1", details: "تم تحميل نموذج الجمعيات والنشاط الميداني" }
    ];

    return clean;
  }

  function buildModel2() {
    const clean = buildClean();
    clean.meta.modelName = "النموذج التجريبي 2: الجمعيات الانتخابية والطعون وتعدد العهدات";

    clean.associations = [
      { id: "club-04-01", wilaya: "04", name: "نادي اتحاد أم البواقي لكرة القدم", level: "بلدية", accreditation: "2021/04/102", email: "champdetirainmlila@gmail.com", status: "نشطة", accessCode: "CLB04-102", executiveBoardStatus: "RESIGNATION_REQUIRED", electionRequired: true },
      { id: "club-16-02", wilaya: "16", name: "جمعية شباب بلوزداد للكرة الطائرة", level: "بلدية", accreditation: "2022/16/404", email: "crb.vball@gmail.com", status: "نشطة", accessCode: "CLB16-404" },
      { id: "club-31-01", wilaya: "31", name: "جمعية رائد وهران للملاكمة", level: "ولائية", accreditation: "2020/31/505", email: "boxing.oran@gmail.com", status: "نشطة", accessCode: "CLB31-505" }
    ];

    clean.accounts.push(
      { username: "club-04-01", code: "CLB04-102", role: "CLUB", wilaya: "04", name: "نادي اتحاد أم البواقي", assocId: "club-04-01" },
      { username: "club-16-02", code: "CLB16-404", role: "CLUB", wilaya: "16", name: "جمعية شباب بلوزداد", assocId: "club-16-02" }
    );

    clean.dossiers = [
      {
        id: "DOS-04-AGE", wilaya: "04", assocId: "club-04-01", assocName: "نادي اتحاد أم البواقي لكرة القدم",
        type: "AGE", status: "APPROVED", submittedAt: U.today(), time: "10:00", place: "مقر ولاية أم البواقي",
        repName: "ممثل مديرية الشباب والرياضة", repId: "DJS-04",
        agenda: ["حصيلة العهدة المنتهية", "تنصيب لجنة الترشيحات والطعون", "انتخاب رئيس وأعضاء المكتب التنفيذي"],
        members: [
          { name: "جمال الدين العابي", nin: "1975040100099999", category: "EXECUTIVE", position: "رئيس الجمعية", paid: true },
          { name: "فوزي قاسمي", nin: "1982040100088888", category: "EXECUTIVE", position: "عضو مكتب تنفيذي", paid: true },
          { name: "عبد القادر مسعودي", nin: "1990040100077777", category: "GENERAL", position: "عضو جمعية عامة", paid: true }
        ]
      }
    ];

    clean.candidates = [
      {
        id: "CND-01", wilaya: "04", dossierId: "DOS-04-AGE", assocId: "club-04-01", assocName: "نادي اتحاد أم البواقي لكرة القدم",
        name: "عبد القادر مسعودي", nin: "1990040100077777", position: "عضو مكتب تنفيذي", status: "APPROVED",
        decisionNote: "ملف مستوفٍ للشروط القانونية"
      }
    ];

    clean.appeals = [
      {
        id: "APP-01", wilaya: "04", dossierId: "DOS-04-AGE", assocId: "club-04-01", assocName: "نادي اتحاد أم البواقي لكرة القدم",
        appellant: "جمال الدين العابي", nin: "1975040100099999", email: "djaghalifateh@gmail.com", appealType: "CANDIDACY", position: "رئيس الجمعية",
        subject: "طعن محال فوراً للمدير في قرار لجنة الترشيحات الأولية", status: "PENDING", decisionNote: "", createdAt: U.today()
      }
    ];

    clean.auditLogs = [
      { id: "LOG-M2-01", timestamp: U.nowStr(), wilaya: "04", actor: "ADMIN-ALL", action: "تنصيب النموذج التجريبي 2", details: "تم تحميل نموذج الجمعيات الانتخابية والطعون وتعدد العهدات" }
    ];

    return clean;
  }

  function buildModel3() {
    const clean = buildClean();
    clean.meta.modelName = "النموذج التجريبي 3: التغطية الوطنية والمفتشية والأرشيف الشامل";

    clean.associations = [
      { id: "club-04-01", wilaya: "04", name: "نادي اتحاد أم البواقي لكرة القدم", level: "بلدية", accreditation: "2021/04/102", email: "champdetirainmlila@gmail.com", status: "نشطة", accessCode: "CLB04-102" },
      { id: "club-16-01", wilaya: "16", name: "نادي مولودية الجزائر للسباحة", level: "ولائية", accreditation: "2019/16/088", email: "mca.swimming@gmail.com", status: "نشطة", accessCode: "CLB16-088" },
      { id: "club-25-01", wilaya: "25", name: "رابطة قسنطينة للشطرنج", level: "رابطة", accreditation: "2018/25/301", email: "chess.constantine@gmail.com", status: "نشطة", accessCode: "CLB25-301" },
      { id: "club-31-01", wilaya: "31", name: "جمعية رائد وهران للملاكمة", level: "ولائية", accreditation: "2020/31/505", email: "boxing.oran@gmail.com", status: "نشطة", accessCode: "CLB31-505" }
    ];

    clean.archive = [
      {
        id: "ARC-04-2025", pvId: "PV-04-2025", dossierId: "DOS-04-2025", wilaya: "04", assocId: "club-04-01", assocName: "نادي اتحاد أم البواقي لكرة القدم",
        documentKind: "PV", outcome: "APPROVED_BY_MAJORITY", type: "AGO", fiscalYear: "2025", heldAt: "2025-03-15",
        startTime: "09:30", endTime: "12:30", repName: "الأستاذ رشيد المفتش", inspectionVisa: "INSP-04-2025-0012", visaDate: "2025-03-18",
        inspectedBy: "المفتشية الولائية — أم البواقي", presidentName: "عمر بن بلقاسم", presidentNin: "1985040100011111", subscriptionFee: "1500",
        presentCount: 22, quorumRequired: 15, totalVotingCount: 22, votingMethod: "التصويت الإلكتروني بالرمز",
        summary: "انعقدت الجمعية العامة العادية المصادقة على التقرير الأدبي والمالي لعام 2025 بالأغلبية المطلقة وتم الاعتماد النهائي من المفتشية."
      },
      {
        id: "ARC-16-2025", pvId: "PV-16-2025", dossierId: "DOS-16-2025", wilaya: "16", assocId: "club-16-01", assocName: "نادي مولودية الجزائر للسباحة",
        documentKind: "PV", outcome: "APPROVED_BY_MAJORITY", type: "AGO", fiscalYear: "2025", heldAt: "2025-02-10",
        startTime: "14:00", endTime: "17:00", repName: "مفتشية ولاية الجزائر", inspectionVisa: "INSP-16-2025-0088", visaDate: "2025-02-12",
        inspectedBy: "المفتشية الولائية — الجزائر", presidentName: "مراد محي الدين", presidentNin: "1978160100033333", subscriptionFee: "2000",
        presentCount: 35, quorumRequired: 24, totalVotingCount: 35, votingMethod: "التصويت العلني",
        summary: "اعتماد نتائج التقرير الأدبي والمالي والميزانية التقديرية لنادي مولودية الجزائر للسباحة."
      }
    ];

    clean.auditLogs = [
      { id: "LOG-M3-01", timestamp: U.nowStr(), wilaya: "00", actor: "ADMIN-ALL", action: "تنصيب النموذج التجريبي 3", details: "تم تحميل نموذج التغطية الوطنية والمفتشية الشاملة والأرشيف" }
    ];

    return clean;
  }

  function build(modelIndex = 0) {
    if (modelIndex === 1) return buildModel1();
    if (modelIndex === 2) return buildModel2();
    if (modelIndex === 3) return buildModel3();
    return buildClean();
  }

  return {
    buildClean,
    buildModel1,
    buildModel2,
    buildModel3,
    build
  };
})();
