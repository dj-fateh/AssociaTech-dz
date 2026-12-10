# AssociaTech-DZ — البوابة الرقمية الموحدة (النسخة المهيكلة والقابلة للتخصيص)

منصة رقمية لتسيير ومراقبة الجمعيات الرياضية والجمعيات العامة (`AGO`, `AGEx`, `AGE`) وفق مبدأ **الفصل بين المهام (Separation of Duties)**.

## هيكل المشروع
- `index.html`: الهيكل الدلالي وتحميل الوحدات.
- `css/styles.css`: منظومة التصميم المتجاوب ودعم الطباعة والتقويم.
- `js/config.js`: الثوابت الوطنية، الوثائق الست، وأنواع العضوية.
- `js/permissions.js`: **محرك الصلاحيات والإعدادات الديناميكي** (قابل للتعديل من واجهة الإدارة المركزية وحفظه في Realtime Database).
- `js/seed.js`: بيانات تجريبية أولية لاختبار كل الأدوار والحالات (بما فيها قفل الطعن الانتخابي ورصد تعدد العهدات).
- `js/state.js`: حساب النصاب القانوني (`⌈2/3⌉` باستثناء الحاضرين دون تصويت)، قفل الجمعية الانتخابية، ورصد تعدد العهدات (`NIN`).
- `js/rtdb-sync.js`: المزامنة اللحظية عبر **Firebase Realtime Database فقط** (`onChildAdded` / `onChildChanged`) والعمل الهجين (`LocalStorage`) والأرشفة وطابور إعادة المحاولة.
- `js/email-bridge.js`: جسر البريد ثنائي الاتجاه (دعم `[CAND:رقم_الملف]` و`[APPEAL:رقم_الملف]` وحد 700 كيلوبايت للملف).
- `js/ui-core.js`, `js/workflows.js`, `js/pages.js`, `js/admin-pages.js`, `js/app.js`: مسارات العمل والواجهات.
- `database.rules.json`: قواعد Realtime Database (فهرسة `wilaya` وحدود أحجام الحقول).
- `apps-script/Code.gs`: كود جسر البريد الإلكتروني وGoogle Drive جاهز للنشر في Google Apps Script.

## رموز الدخول التجريبية
- `ADMIN-2026` — اختبار شامل (Admin)
- `MIN-2026-9999` — وزير الرياضة (رقابة عليا للقراءة فقط)
- `MJS-2026-1111` — الإدارة المركزية لوزارة الرياضة
- `DIR-04-7777` — مدير الشباب والرياضة لولاية أم البواقي
- `DJS-04-8821` — مكتب الجمعيات لولاية أم البواقي
- `INS-04-5555` — المفتشية لولاية أم البواقي

## قاعدة البيانات: Realtime Database فقط
- العنوان المعتمد (ثابت في `js/config.js` → `AT_CONFIG.rtdb.databaseURL`):
  `https://associatech-web-default-rtdb.europe-west1.firebasedatabase.app/`
- لا يوجد أي استيراد أو استدعاء لـ Firestore في المشروع.
- بنية البيانات تحت العقدة `associatech_dz/`:

| العقدة | المحتوى |
|---|---|
| `clubs/{clubId}` | الجمعية + ملفاتها وترشيحاتها وطعونها ونتائجها (حقول وصفية + `json`) |
| `dossiers/{id}` | ملخص الملف (الحالة، النوع، الولاية) |
| `governance/{national_summary \| wilaya_XX}` | الحسابات والجهات والممثلون والإشعارات والإعدادات والصلاحيات |
| `files/{id}` | البيانات الوصفية للملفات فقط (الملفات نفسها في Google Drive) |
| `archive/{id}` | الأرشيف الدائم للمحاضر |
| `audit/logs_{wilaya}_{YYYYMM}` | السجل الرقمي |
| `field_reports/{id}` | تقارير تطبيق الجوال الميداني (تُقرأ كما هي) |
| `portal_state` | ملخص المنصة الخفيف |

> **تطبيقات الجوال** (تطبيق الجمعيات وتطبيق ممثل المديرية) يجب أن تكتب أيضاً في Realtime Database وبالمسارات أعلاه، خاصة `associatech_dz/field_reports/{id}` مع الحقول `id` و`assocId` و`wilaya`.

## النشر على GitHub Pages وFirebase
1. ارفع محتويات المجلد إلى مستودع GitHub وفعّل GitHub Pages.
2. في **Firebase Console → Realtime Database → Rules** انسخ محتوى `database.rules.json` وانشره.
3. انشر `apps-script/Code.gs` كـ **Web App** في Google Apps Script ثم ضع الرابط في تبويب الإعدادات والربط داخل المنصة (أو في `js/config.js`).

> **ملاحظة أمنية للإنتاج الفعلي:** المصادقة الحالية برمز الدخول تتم في المتصفح، وقواعد `database.rules.json` تسمح بالقراءة والكتابة العامة (لا توجد مصادقة Firebase)، ورمز الدخول للحسابات محفوظ ضمن `governance`. هذا مناسب لبيانات الاختبار فقط. قبل استعمال بيانات رسمية يجب ربط المصادقة بـ **Firebase Authentication** وتقييد القواعد بـ `auth != null`.
