# نقشهٔ بات تلگرام تجربه

این فایل نقشهٔ کوتاه بات است: ماژول‌ها، تب‌ها، نقش‌ها و مسیرهای اصلی. شرح فنی کامل، دام‌ها و تاریخچه در اسکیل
`.claude/skills/tajrobeh-bot/SKILL.md` است. تاریخچهٔ نسخه‌ها در `CHANGELOG.md` ریشهٔ مخزن است.

**قاعده:** هر PR که ماژول، تب، نقش، کار زمان‌دار یا مسیر اصلی بات را عوض کند، همین فایل را در همان PR به‌روز می‌کند.
بخش خودکار پایین با `node .github/scripts/bot-map.mjs` ساخته می‌شود و اگر با کد یکی نباشد، بررسی PR قرمز می‌شود.
بخش دستی (همین بالا) را خودت به‌روز کن.

در این فایل هیچ شناسهٔ شیت، کانال، توکن، شماره یا اسم آدم نمی‌آید.

## ۱. ماژول‌ها

| فایل | کارش | پیشوند نام‌ها |
|---|---|---|
| `Code.gs` | درِ ورودی: وبهوک تلگرام (با `update_id`)، فرم‌های سایت، واتس‌اپ، کلیک تماس | بی‌پیشوند |
| `telegram.gs` | منطق اصلی بات: منوها، نقش‌ها، پذیرش و لید، معارفه و رزرو، جلسهٔ درمان، مدرسه، مجله، اطلاعیه، مینی‌اپ (`?api=`)، کارهای زمان‌دار، تست‌ها | `tg` و `TG_` |
| `building.gs` | هاب ساختمان پزشکان ونک؛ عمداً جدا از بقیهٔ بات | `vk` و `VK_` |
| `social.gs` | میز سوشال و صف ارسال زمان‌دار | `so` و `SO_` |
| `partners.gs` | تجربه پارتنرز: فضاها، اتاق‌ها، ساعت حضوری، روز بسته | `pt` |
| `maint.gs` | نقطهٔ اجرای دستی توابع نگهداری از ادیتور | `maintRun` |
| `v162.gs` | رویدادهای مدرسه، جذب تراپیست برای پذیرش، تکرار وقت‌ها | `tg` |
| `mag_contrib.gs` | مشارکت در مجله: بازبینی علمی، صدای نویسنده، افزوده | `mc` |
| `author.gs` | حساب نویسندهٔ وردپرس، خودسرویس | `tgAu` |
| `voice.gs` | موتور صدا: ویس به متن، مچ‌میکینگ صوتی، صدای نویسنده | `vx` |
| `sitepub.gs` | نتیجهٔ هر کار بات ← سایت در تب «نتیجهٔ انتشار سایت»، صف تلاش دوباره (۱، ۴، ۱۲ ساعت؛ سه شکست ← کار)، آشتی شبانهٔ هاب و سایت (v170.23.3) | `spl` |
| `seo_gemini.gs` | پیشنهاد سئوی مجله با Gemini (فقط محتوای منتشرشده) | `seo` |
| `gemini_setup.gs` | اتصال Gemini؛ کلید فقط در Script Properties | `gem` |
| `ws.gs` | موتور میز کار (`/desk/` سایت): همگام‌سازی، رویدادها، سنجش، مهلت‌ها و سلامت، همه از برگه‌های پیکربندی هاب تجربه | `ws` و `WS_`، `deskPost`، `deskLink` |
| `ci.gs` | مسیر دیپلوی خودکار: کلید یک‌بارمصرف، توقف کارهای زمان‌دار، تست، پایش خطا، اجرای یک‌باره | `ci` |
| `ebi.gs` | کمپین «پلی‌لیستِ ابی» (C-004، v170.15 به بعد): اکشن `ebi_check` درگاه، کدهای start `ebi…`، ویس درمانگران، تب آینهٔ ثبت‌نام‌ها، راهبران از تنظیمات | `ebi` و `EBI_` |
| `guard.gs` | نگهبان مهلت‌ها (برد فرآیندها، v170.23.30): لید مدرسه J-04، فهرست انتظار روان‌پزشکی J-02، پروفایل ناقص درمانگر تازه J-06؛ هر ساعت در ۹ تا ۱۸ از `tgWatchdog`، بی هوش مصنوعی؛ هر هشدار یک سطر در «رویدادهای لید»؛ J-01 همان `tgSlaTick_` با `tgSlaWant_` | `grd` |
| `changes.gs` | کنترل تغییر C-01 (v170.23.31): «📝 درخواست تغییر» برای تیم (سه پرسش، کد CR-xxx، تب «درخواست‌های تغییر» هاب عملیات، تأیید یا رد با دلیل از یاسر)؛ «اعلان‌های نسخه» با «خواندم»، یادآوری ۴۸ ساعته و نخوانده‌ها در جمع‌بندی یاسر | `chg`، `vn` |
| `version.gs` | شمارهٔ نسخهٔ کد (`TG_CODE_VERSION`) | |

منوی دانشجو با روشن‌بودن کلید ژورنال کلاب، مینی‌اپ احرازشدهٔ بریج را در همان چت خصوصی باز می‌کند. فهرست وقوع، ظرفیت، ثبت‌نام، انصراف و رسید در بریج خوانده و ثبت می‌شوند.

رلهٔ `edge/relay` بدنهٔ پاسخ خصوصی به کارت تیکت را همراه نشان نسخه‌دار همان کارت به بریج می‌فرستد. بریج مالک اعتبارسنجی نشان و ثبت پاسخ است.

ترتیب اجرای فایل‌ها مهم است و در `bot/.clasp.json` (`filePushOrder`) ثابت شده: اول `Code.gs`، بعد `telegram.gs`.

## ۲. داده کجاست

- **هاب تجربه** (شیت اصلی): درمانگران، لیدها، اسلات معارفه، وقت‌های هفتگی، افراد و نقش‌ها، کارها، خطاها، تست‌ها.
- **هاب مدرسه**: لیدها و عضویت مدرسه، رویدادها، دانش‌آموختگان.
- **هاب محتوا**: مجله، مشارکت مجله، صف ارسال سوشال.
- **هاب آمار**: آمار روزانه، سئو.
- **شیت‌های ساختمان**: جدا، فقط برای `building.gs`.
- **Script Properties**: توکن‌ها و کلیدها، وضعیت‌های کوتاه (صف کشیک، صف تکرار لید، آمار زمان اجرا). هیچ‌کدام در گیت نیست.

فهرست کامل تب‌ها در بخش خودکار پایین است.

## ۳. نقش‌ها

نقش هر حساب از سه منبع جمع می‌شود: تب «درمانگران»، تیم پذیرش، و تب «افراد» (`tgRolesOf_`).
یک نفر می‌تواند چند نقش داشته باشد و منو از مجموعهٔ نقش‌ها ساخته می‌شود. همه نقش پایهٔ «مراجع» را هم دارند.
دستورها و دکمه‌های تیمی فقط با نقش تیمی باز می‌شوند (v166.9، مجموعهٔ تست «دسترسی‌ها»).

## ۴. مسیرهای اصلی

| کیست | مسیر | کجای کد |
|---|---|---|
| مراجع | شروع ← پرسش‌های پذیرش ← شماره ← لید در «لیدها» با کد لید و صاحب از «نوبت پذیرش» ← کارت «برداشتم» با قول ۱۵ دقیقه (شب: صبح ۹ با قول ۳۰) ← نفر بعدی و سرپرست؛ تماس اول ۱۵ دقیقه از شروع ساعت کاری صاحب لید (یادآوری ۱۰، سرپرست ۱۵؛ کلید LEAD_SLA) | `tgOnPhone_`، `tgAppendLead_`، `tgDutyTick`، `lcStep_` (`leadclaim.gs`) |
| مراجع | وقت معارفه: فهرست وقت‌های خالی ← رزرو (دوباره با شیت سنجیده می‌شود) ← توقف پیگیری فرم همان لید پس از ذخیره یا مشاهدهٔ رزرو ساختاریافته در پل ← «وقت معارفهٔ من» و لغو | `tgSlotBookable_`، `tgMeetGet_` |
| مراجع | مینی‌اپ: گالری درمانگران، مچ‌میکینگ، رزرو | `?api=` در `tgApiRoute_` |
| فرم سایت | فرم وردپرس ← `doPost` ← لید (زیر قفل، تکراری حذف) | `Code.gs` |
| پذیرش | کارت لید، تماس اول، پیگیری دوساعته، واگذاری، گزارش روزانه | `tgLeadCardText_`، `tgSlaTick_` |
| نتیجهٔ معارفه | نبود رسید درمانگر همان دور به پذیرش می‌رسد. نخستین پاسخ معتبر همان رزرو ثبت می‌شود. در رزرو دوباره، نسخهٔ کارت عوض و نشانهٔ یادآوری قبلی پاک می‌شود. | `v168MeetStep_`، `tgIntroNoticeSend_`، `tgClaimMeetOutcome_` |
| لید بات و مینی‌اپ | با `BRIDGE_LEAD_RECEIPTS`، لید تلگرامی همراه وضعیت «منتظر بریج» در همان سطر ذخیره می‌شود. کار زمان‌دار حداکثر چهار سطر را در هر نوبت زیر بودجهٔ اجرا برمی‌دارد. استعلام امضاشدهٔ کد لید وضعیت را به «تأیید در بریج» می‌رساند. اطلاعات تماس ناقص یا پاسخ ۴۰۰/۴۲۲ با «نیاز به بررسی» مشخص می‌شود و پس از اصلاح، پذیرش می‌تواند وضعیت سطر را به مقدار `منتظر بریج\|0\|0` برگرداند. برای راه‌اندازی آزمایشی ابتدا `RECEPTION_BOT_NURTURE_SYNC_ENABLED` در بریج فعال شود. | `tgAppendLead_`، `brLeadSheetTick_` |
| رخداد پذیرش در بریج | با `BRIDGE_RECEPTION_EVENT_FEED` برای نتیجهٔ صریح «صحبت شد» شناسهٔ رخداد در همان سطر دفتر ثبت می‌شود. کار زمان‌دار فقط پس از بازخوانی رسید ثبت تأییدشدهٔ همان کد و مقصد، رخداد را با امضا ارسال می‌کند. در تلاش مجدد همان بدنه و شناسه حفظ می‌شوند. | `tgOnLead_`، `brLeadSheetTick_`، `brReceptionTick_` |
| پیش‌نمایش انتقال پروفایل | با `BRIDGE_PUBLIC_PROFILE_PREVIEW` کارت بازبینی تیم نسخهٔ عمومی تأییدشدهٔ بریج را با ردیف یکتای پروفایل سایت و صفحه و کارت‌های پیوندخوردهٔ وردپرس مقایسه می‌کند. مسیر فقط خواندنی است. | `tgPrCb_`، `prqPublicProfilePreview_` |
| انتقال نسخه‌دار پروفایل | با دو کلید پیش‌نمایش و انتشار، تأیید کارکنان به نسخهٔ بریج، صفحهٔ یکتا و کارت‌های پیوندخورده وابسته است. پس از ثبت، رسید و همان مقصد جداگانه بازخوانی می‌شوند. | `prqPublicTransferShow_`، `prqPublicTransferCommit_` |
| ادامهٔ اختیاری در بریج | با `BRIDGE_CONTINUE`، کاربر می‌تواند بعد از درخواست به انتخاب درمانگر، بعد از رزرو به جلسه‌های من و با `/wallet` به کیف پول بریج برود. ورود تلگرام یا شماره مقصد یکسان دارد. | `lgContinueRows_`، `lgStart_` |
| درمانگر | اتصال خودسرویس: نام و شماره ← درخواست ← تأیید پذیرش یا یاسر با یک لمس (v166.21) ← منوی درمانگر، وقت‌ها، جلسه‌ها | `tgTherSignup_`، `tgTqRequest_`، `tgOnTq_` |
| همکار | «🪪 نقش دیگری دارم»: نام ← درخواست ← تأیید پذیرش یا یاسر (v166.21) | `tgRoleClaimName_`، `tgTqRequest_` |
| درمانگر | جلسهٔ درمان و یادآوری (۲۴ ساعته، «امروز» یا «فردا») | `tgMeetTick`، `tgSoonWord_` |
| مدرسه | لید مدرسه، رویدادها، عضویت، کامیونیتی | `tgSch*`، `v162.gs` |
| مجله | نویسنده، بازبینی، صدا، انتشار | `mag_contrib.gs`، `author.gs`، `voice.gs` |
| ساختمان | شارژ، پرداخت (کارت از نقش «روان‌پزشکی» در «افراد»)، هزینه، اطلاعیه | `building.gs` |
| پرداخت | پرداخت تتر برای خارج از ایران، مشاهدهٔ وضعیت فاکتور و بررسی کد تراکنش در چت | `tgPayCheck_`، `tgPayTxText_`، `tgPayTick` برای اسکن زمان‌بندی‌شده |
| تیم | «🗂 میز کار» ← لینک امضاشدهٔ هفت‌روزه به `/desk/` ← کنش‌ها از `ws-outbox` ← قاعدهٔ «میز کار · رویدادها» (نوشتن در برگه + پیام به نقش) | `wsRoute_`، `wsTick`، `wsEventsRun_` |
| هر کس | بحران (v170.23.19، تصمیم یاسر): فقط جمله‌های صریح خودکشی و آسیب به خود (`TG_CRISIS_WORDS`)، پیش از هر تطبیق و پیش از جمنای ← فقط پیام ثابت `T_CRISIS` با ۱۲۳، ۱۱۵ و ۱۴۸۰. بی کارت فوری، بی لید، بی تحویل؛ متن پیام هیچ‌جا نمی‌رود. همین در دستیار، گروه و ویس | `tgIsCrisis_`، `tgOnCrisis_`، `asAsk_` |
| مراجع | دستیار «سؤال دارم»: ابزارها ← دانش تأییدشده (اولویت مخاطب) ← نمایهٔ سایت و رویدادهای پیش‌رو (برگهٔ پنهان «نمایهٔ دانش»، گردش کار `assist-index.yml`) ← سه موضوع نزدیک و پذیرش | `asAsk_`، `asSiteAnswer_`، `asIdxIngest_` |
| تیم | نگهبان مهلت (v170.23.30): لید L- فوری ۳۰ دقیقه یا عادی ۲ ساعت ← مسئول لید، ۲۴ ساعت بعد ← مسئول پذیرش، ۲۴ ساعت بعد ← جمع‌بندی یاسر؛ لید S- دو ساعت کاری ← مسئول مدرسه، بعد مسئول ارشد، بعد یاسر | `tgSlaTick_`، `grdTick_`، `grdDigestLines_` |
| کمپین C-004 | `ebi<id>-<hex>` اتصال ثبت‌نام سایت · `ebi-<نوع>` نام و شماره ← `/tj/v1/ebi-join` ← اتصال · `ebi-list` نوشتن و دیدن فهرست · `ebi-voice` ویس درمانگر با اجازه ← راهبران. تب‌ها: «پلی‌لیست ابی · ویس‌ها» و «پلی‌لیست ابی · ثبت‌نام‌ها» (هاب پذیرش، بی شماره). راهبران: کلید «راهبران C-004» در «تنظیمات خصوصی بات» | `ebiRoute_`، `ebiCb_`، `ebiHourly_` |

## ۵. انتشار

فقط از مسیر خودکار گیت‌هاب: مرج روی شاخهٔ اصلی ← بررسی محلی ← نسخهٔ آزمایشی و همهٔ تست‌ها ← دیپلوی اصلی ← پایش خطا ← برگشت خودکار.
شرح در اسکیل بات بخش ۱۶ و در `.github/workflows/bot-deploy.yml`.

## ۶. خودکار از کد

<!-- AUTO:START (node .github/scripts/bot-map.mjs) -->
نسخهٔ کد: `v170.194`

### فایل‌ها (به ترتیب اجرا)

| فایل | خط | تابع |
|---|---|---|
| `Code.gs` | ۴۰۱ | ۳۱ |
| `telegram.gs` | ۳۹۳۱۶ | ۲۱۰۶ |
| `building.gs` | ۲۰۵۰ | ۱۶۹ |
| `social.gs` | ۴۸۹ | ۳۳ |
| `partners.gs` | ۱۹۱۹ | ۱۶۱ |
| `maint.gs` | ۴ | ۱ |
| `v162.gs` | ۸۰۰ | ۶۴ |
| `school2.gs` | ۴۳۹ | ۳۲ |
| `mag_contrib.gs` | ۱۲۳۳ | ۹۶ |
| `author.gs` | ۱۴۸ | ۱۰ |
| `voice.gs` | ۱۱۱۶ | ۹۲ |
| `review.gs` | ۶۲۱ | ۵۳ |
| `seo_gemini.gs` | ۲۱۷ | ۱۴ |
| `gemini_setup.gs` | ۵۷۹ | ۴۰ |
| `mig.gs` | ۴۲۲ | ۲۵ |
| `publish.gs` | ۱۸۳۵ | ۱۳۳ |
| `v168.gs` | ۲۶۷۰ | ۱۵۸ |
| `wppage.gs` | ۱۹۳ | ۱۵ |
| `cover.gs` | ۳۸۷ | ۲۷ |
| `magseo.gs` | ۶۱۶ | ۴۴ |
| `panel.gs` | ۲۰۹ | ۱۹ |
| `secrets.gs` | ۱۹۵ | ۱۱ |
| `bridge.gs` | ۱۷۵۰ | ۱۲۵ |
| `login.gs` | ۷۴۳ | ۴۱ |
| `wink.gs` | ۱۷۹ | ۱۱ |
| `stuck.gs` | ۵۰۹ | ۳۳ |
| `leadmodel.gs` | ۸۲۱ | ۴۴ |
| `comments.gs` | ۱۰۸۰ | ۶۸ |
| `dq.gs` | ۶۰۳ | ۴۹ |
| `cfg.gs` | ۲۳۹ | ۱۴ |
| `ops.gs` | ۱۱۳۱ | ۱۰۰ |
| `social_ig.gs` | ۳۲۹ | ۱۴ |
| `v17013.gs` | ۵۵۷ | ۴۰ |
| `ebi.gs` | ۱۱۱۹ | ۸۲ |
| `ci.gs` | ۵۵۲ | ۳۱ |
| `sitesec.gs` | ۲۷۴ | ۲۰ |
| `sec.gs` | ۱۰۷ | ۱ |
| `version.gs` | ۸ | ۰ |
| `sitepub.gs` | ۲۳۲ | ۱۵ |
| `kartable.gs` | ۴۷۷ | ۳۵ |
| `prauto.gs` | ۴۸۷ | ۳۱ |
| `statfill.gs` | ۲۰۶ | ۲۰ |
| `leadfix.gs` | ۱۲۴ | ۱۰ |
| `specialty.gs` | ۴۶۰ | ۳۵ |
| `thq.gs` | ۳۸۳ | ۴۰ |
| `ai.gs` | ۲۲۰ | ۱۶ |
| `psy2.gs` | ۱۸۴ | ۱۷ |
| `migrate.gs` | ۵۶۲ | ۵۶ |
| `psy3.gs` | ۳۴۲ | ۳۳ |
| `psyref.gs` | ۲۹۴ | ۲۲ |
| `sesslen.gs` | ۲۶۴ | ۲۶ |
| `assist.gs` | ۱۴۶۴ | ۱۱۳ |
| `leadspeed.gs` | ۱۱۴۸ | ۸۶ |
| `leadclaim.gs` | ۶۸۳ | ۴۷ |
| `nurture.gs` | ۴۰۳ | ۳۰ |
| `reactivate.gs` | ۲۴۶ | ۲۵ |
| `guard.gs` | ۳۷۸ | ۳۰ |
| `changes.gs` | ۲۶۵ | ۲۸ |
| `uptime.gs` | ۱۷۲ | ۱۲ |
| `agents.gs` | ۲۶۸ | ۲۰ |
| `evlite.gs` | ۶۹۶ | ۶۰ |
| `ws.gs` | ۱۱۱۷ | ۷۵ |
| `brschool.gs` | ۱۹۱ | ۲۳ |
| `poll.gs` | ۹۹ | ۱۱ |
| `card.gs` | ۹۶ | ۸ |
| `biz.gs` | ۱۰۹ | ۱۲ |
| `prq.gs` | ۸۹۲ | ۶۱ |
| `hubro.gs` | ۹۲ | ۲۶ |
| `audience.gs` | ۲۷۴ | ۱۴ |
| `schoolreg.gs` | ۱۰۳ | ۸ |
| `schoolentry.gs` | ۱۶۳ | ۱۲ |
| `paypal.gs` | ۳۰ | ۴ |

### کارهای زمان‌دار

توقف در زمان دیپلوی: «رد» یعنی این نوبت اجرا نمی‌شود، «عقب» یعنی بعد از سبز شدن تست‌ها اجرا می‌شود.

| تابع | فایل | زمان‌بندی | در زمان دیپلوی |
|---|---|---|---|
| `msBatchRun` | `magseo.gs` | onEdit / دستی | عقب |
| `ptTick` | `partners.gs` | onEdit / دستی | رد |
| `soTick` | `social.gs` | everyMinutes(5) | رد |
| `tgAnnDue` | `telegram.gs` | at(at) | عقب |
| `tgCpTick` | `telegram.gs` | everyMinutes(5) | رد |
| `tgDaily` | `telegram.gs` | atHour(21) | عقب |
| `tgDigestEvening` | `telegram.gs` | atHour(18) | عقب |
| `tgDigestMorning` | `telegram.gs` | atHour(9) | عقب |
| `tgDutyTick` | `telegram.gs` | onEdit / دستی | رد |
| `tgMeetTick` | `telegram.gs` | onEdit / دستی | رد |
| `tgMonWeekly` | `telegram.gs` | onEdit / دستی | عقب |
| `tgPayTick` | `telegram.gs` | everyMinutes(1) | رد |
| `tgTherWeekly` | `telegram.gs` | onEdit / دستی | عقب |
| `tgWatchdog` | `telegram.gs` | everyHours(1) | عقب |
| `vkTick` | `building.gs` | onEdit / دستی | رد |
| `vxTick` | `voice.gs` | after(پویا) | رد |
| `wsTick` | `ws.gs` | everyMinutes(WS_TICK_MIN) | رد |
| `ciRunDeferred` | `ci.gs` | at(پویا)، after(5000)، after(60 * 1000) | متوقف نمی‌شود |
| `evlRun` | `evlite.gs` | after(1000) | متوقف نمی‌شود |
| `lgInv2Run` | `login.gs` | at(at) | متوقف نمی‌شود |
| `lgInviteRun` | `login.gs` | at(at) | متوقف نمی‌شود |
| `tgPoll` | `telegram.gs` | everyMinutes(1) | متوقف نمی‌شود |
| `tgRun` | `telegram.gs` | after(60 * 1000)، after(1000) | متوقف نمی‌شود |
| `tgTick5` | `v168.gs` | everyMinutes(5) | متوقف نمی‌شود |
| `wkRun` | `wink.gs` | after(ms) | متوقف نمی‌شود |

### تب‌های شیت

هر ثابتی که با `getSheetByName` خوانده می‌شود. شیتی که تب در آن است از خود کد معلوم است.

| ثابت | نام تب | فایل‌ها |
|---|---|---|
| `AB_FN_TAB` | «قیف خارج از ایران» | `leadspeed.gs` |
| `AB_FX_TAB` | «اصلاح دادهٔ لیدها · پیش‌نمایش» | `leadspeed.gs` |
| `AB_PV_TAB` | «مبنای ارجاع · پیش‌نمایش» | `kartable.gs` `leadspeed.gs` |
| `AG_COST_TAB` | «هزینهٔ ایجنت‌ها» | `agents.gs` |
| `AG_SEO_TAB` | «تغییرات سئو» | `agents.gs` |
| `AS_IDX_TAB` | «نمایهٔ دانش» | `assist.gs` |
| `AUD_ACTIVITY_TAB` | «دفتر فعالیت احرازشده» | `audience.gs` |
| `BG_TAB` | «سهمیهٔ اجرا» | `v168.gs` |
| `CFG_TAB` | «تنظیمات خصوصی بات» | `gemini_setup.gs` `secrets.gs` `cfg.gs` |
| `CM_FIX_TAB` | «اصلاح کامنت‌ها · پیش‌نمایش» | `comments.gs` |
| `CM_TAB` | «دفتر کامنت‌ها» | `comments.gs` |
| `CR_FX_TAB` | «لیدهای بحران · پیش‌نمایش» | `telegram.gs` |
| `DQ_TAB` | «صف ارسال» | `dq.gs` |
| `EBI_MIRROR_TAB` | «پلی‌لیست ابی · ثبت‌نام‌ها» | `ebi.gs` |
| `GEM_LEDGER_TAB` | «Gemini · هزینه» | `gemini_setup.gs` |
| `HUB_GUIDE` | «راهنما» | `ops.gs` |
| `HUB_MINE` | «کارهای من» | `ops.gs` |
| `HUB_QUEUES` | «صف‌ها» | `ops.gs` |
| `HUB_REPORT` | «گزارش من» | `ops.gs` |
| `HUB_TODAY` | «امروز» | `ops.gs` |
| `KTB_FX_TAB` | «اصلاح پروفایل‌ها · پیش‌نمایش» | `kartable.gs` |
| `KTB_RT_TAB` | «مسیریابی منتظرها · پیش‌نمایش» | `kartable.gs` |
| `LM_DASH` | «داشبورد لید» | `leadmodel.gs` |
| `OPS_LISTS_TAB` | «فهرست‌ها» | `ops.gs` |
| `OPS_REG_TAB` | «هاب‌ها» | `ops.gs` |
| `OPS_TAB` | «کارها» | `ops.gs` |
| `PS2_FX_TAB` | «اصلاح روان‌پزشکی · پیش‌نمایش» | `psy2.gs` |
| `SC_T_LADDER` | «نردبان دانشجو» | `school2.gs` |
| `SEO_TAB` | «سئو · پیشنهاد Gemini» | `seo_gemini.gs` |
| `SPL_TAB` | «نتیجهٔ انتشار سایت» | `sitepub.gs` |
| `STK_TAB` | «درخواست‌های متوقف» | `stuck.gs` |
| `TG_AE_TAB` | «رویدادهای بات و اپ» | `telegram.gs` `statfill.gs` |
| `TG_ANN_TAB` | «اطلاعیه‌ها» | `telegram.gs` |
| `TG_APM_TAB` | «جذب تراپیست» | `telegram.gs` |
| `TG_BOX_TAB` | «صندوق پیام» | `telegram.gs` |
| `TG_BUG_TAB` | «باگ و پیشنهاد» | `telegram.gs` `kartable.gs` |
| `TG_CFG_TAB` | «تنظیمات» | `telegram.gs` |
| `TG_COLL_TAB` | «تماس همکاران» | `telegram.gs` |
| `TG_CRM_TAB` | «🧭 CRM لیدها» | `telegram.gs` `v168.gs` |
| `TG_DAY_TAB` | «نظارت روزانه» | `telegram.gs` |
| `TG_DESK_TAB` | «تیم پذیرش» | `telegram.gs` |
| `TG_DUTY_LOG` | «نوبت پذیرش · پاسخ‌ها» | `telegram.gs` `leadspeed.gs` |
| `TG_DUTY_TAB` | «نوبت پذیرش» | `telegram.gs` |
| `TG_EFT_TAB` | «فرم ثبت‌نام EFT» | `telegram.gs` |
| `TG_ERR_TAB` | «خطاها» | `telegram.gs` |
| `TG_EVR_TAB` | «ثبت‌نام رویداد» | `telegram.gs` |
| `TG_EV_FUN` | «قیف بات و اپ» | `telegram.gs` |
| `TG_EV_TAB` | «رویدادها» | `telegram.gs` |
| `TG_FAQ` | «سؤالات متداول» | `telegram.gs` |
| `TG_FB_LOG` | «بازخوردها» | `telegram.gs` |
| `TG_FEED_ITEMS_TAB` | «محتوای تجربه» | `telegram.gs` |
| `TG_FEED_TAB` | «علاقه‌مندان محتوا» | `telegram.gs` |
| `TG_INP_CAP` | «ظرفیت حضوری» | `telegram.gs` |
| `TG_INP_CHKL` | «چک‌لیست مکان‌ها» | `telegram.gs` |
| `TG_INP_HOURS` | «ساعت‌های حضوری» | `telegram.gs` `v162.gs` |
| `TG_INP_LOG` | «بررسی حضوری» | `telegram.gs` |
| `TG_INP_PLACES` | «مکان‌های حضوری» | `telegram.gs` `v168.gs` |
| `TG_INP_ROOMS` | «اتاق‌های حضوری» | `telegram.gs` |
| `TG_INP_RULES` | «قوانین حضوری» | `telegram.gs` |
| `TG_LEADS` | «لیدها» | `Code.gs` `telegram.gs` `partners.gs` `voice.gs` `v168.gs` `bridge.gs` `leadmodel.gs` `comments.gs` `v17013.gs` `ebi.gs` `leadfix.gs` `specialty.gs` `leadspeed.gs` `leadclaim.gs` `agents.gs` |
| `TG_LEAD_EV_TAB` | «رویدادهای لید» | `telegram.gs` `bridge.gs` `comments.gs` `leadspeed.gs` |
| `TG_MAG_TOPICS_TAB` | «موضوعات مجله» | `telegram.gs` |
| `TG_MIG_TAB` | «تست مهاجرت» | `mig.gs` |
| `TG_MON_TAB` | «نظارت» | `telegram.gs` |
| `TG_MSG_LOG` | «پیام‌ها» | `telegram.gs` `ai.gs` |
| `TG_OB_TAB` | «آنبوردینگ» | `telegram.gs` |
| `TG_OCC_TAB` | «اشغال هفتگی گاندی» | `partners.gs` |
| `TG_OFF_TAB` | «مرخصی درمانگران» | `telegram.gs` |
| `TG_OUT_TAB` | «ارسال‌های بات» | `telegram.gs` |
| `TG_PEOPLE_TAB` | «افراد» | `telegram.gs` `social.gs` `ops.gs` |
| `TG_PEV_TAB` | «رویدادهای افراد» | `telegram.gs` |
| `TG_PN_TAB` | «صفحهٔ پارتنر» | `telegram.gs` `partners.gs` |
| `TG_POLICY_TAB` | «سیاست پیام» | `telegram.gs` |
| `TG_POL_TAB` | «سیاست‌ها» | `telegram.gs` |
| `TG_POOLS_TAB` | «استخرها» | `telegram.gs` `specialty.gs` |
| `TG_PQ_QTAB` | «پرسش‌نامهٔ پروفایل» | `telegram.gs` |
| `TG_PQ_TAB` | «پروفایل سایت» | `telegram.gs` |
| `TG_QUEUE_TAB` | «صف پیام» | `telegram.gs` |
| `TG_RMSTAT_TAB` | «رودمپ · آمار روزانه» | `telegram.gs` |
| `TG_RPT_DATA` | «لیدها · داده» | `telegram.gs` |
| `TG_RPT_TAB` | «📊 گزارش پذیرش» | `telegram.gs` |
| `TG_SCH_CODES_TAB` | «کدهای مدرسه» | `telegram.gs` |
| `TG_SCH_DESK_TAB` | «کارتابل مدرسه» | `telegram.gs` |
| `TG_SCH_FUNNEL_TAB` | «قیف کمپین» | `telegram.gs` |
| `TG_SCH_MOVED_TAB` | «منتقل شد ← لیدهای مدرسه» | `telegram.gs` |
| `TG_SCH_T_ALUM` | «دانش‌آموختگان» | `telegram.gs` |
| `TG_SCH_T_COMM` | «کامیونیتی» | `telegram.gs` |
| `TG_SCH_T_MEM` | «عضویت دانشجو» | `telegram.gs` |
| `TG_SCH_T_REQ` | «لیدهای مدرسه» | `telegram.gs` |
| `TG_SCH_T_REQ_OLD` | «درخواست عضویت» | `telegram.gs` |
| `TG_SEO_TAB` | «الزامات سئو» | `telegram.gs` |
| `TG_SESS` | «جلسه‌های درمان» | `telegram.gs` |
| `TG_SLOTS` | «اسلات معارفه» | `telegram.gs` `v168.gs` |
| `TG_STAT_DASH` | «داشبورد» | `telegram.gs` |
| `TG_STAT_TAB` | «آمار روزانهٔ بات» | `telegram.gs` |
| `TG_SUP_TAB` | «درخواست سوپرویژن» | `telegram.gs` |
| `TG_TEST_TAB` | «تست‌ها» | `telegram.gs` |
| `TG_THER` | «درمانگران» | `telegram.gs` `v168.gs` `specialty.gs` `thq.gs` `psy2.gs` `sesslen.gs` `leadspeed.gs` |
| `TG_TK_TAB` | «پیام‌های درمانگران» | `telegram.gs` `kartable.gs` |
| `TG_TSK_TAB` | «کارها» | `telegram.gs` |
| `TG_USERS_TAB` | «کاربران بات» | `telegram.gs` `ebi.gs` |
| `TG_UTM_TAB` | «سئو · لینک‌های UTM» | `telegram.gs` |
| `TG_WEEKLY` | «وقت‌های هفتگی» | `telegram.gs` `v162.gs` |
| `TG_WF_TAB` | «بازخورد وبینار» | `telegram.gs` |
| `UP_TAB` | «پایش سایت» | `uptime.gs` |
| `V168_T_QUEUE` | «کارتابل پیگیری» | `v168.gs` |
| `V168_T_VOCAB` | «واژگان» | `v168.gs` `specialty.gs` |
| `V17013_OF_TAB` | «کمپین‌های مراجعان» | `v17013.gs` |
| `V17013_SCHO_TAB` | «بورسیه» | `v17013.gs` |

### نقش‌ها (`TG_ROLES`)

«مراجع»، «درمانگر»، «دانشجو»، «استاد»، «سوپروایزر»، «پذیرش»، «مالی»، «مدرسه»، «سازمانی»، «روان‌پزشکی»، «ناظر»، «سردبیر»، «راهبر»، «مصاحبه‌گر»، «سوشال»، «پارتنر»، «تنخواه»، «منتور»، «نمایندهٔ کلاس»، «روان‌پزشک»

### مجموعه‌های تست (`TG_SUITES`)

| نام | تابع |
|---|---|
| تست مهاجرت | `tgMigTests` |
| چرخهٔ لید v168 | `tgV168Tests` |
| v168.9: کد start، کشور و آشنایی، ثبت مطلب | `tgV1689Tests` |
| v168.10: سهمیهٔ زمان اجرا | `tgV16810Tests` |
| روند بازبینی علمی v169 | `rvTests` |
| هاب عملیات و حضور v169.2 | `opsTests` |
| انتشار خودکار برگهٔ مینی‌اپ v169.4 | `wpPageTests` |
| صف ارسال v170 | `dqTests` |
| درگاه API: اکشن send v170.1 | `pbSendTests` |
| هشدار درخواست متوقف v170.2 | `stkTests` |
| مدل لید v170.2 | `lmTests` |
| کامنت‌های هاب پذیرش v170.2 | `cmTests` |
| v169.1: تجمیع تریگرها | `tgV1691Tests` |
| ورود اینستاگرام | `tgIgTests` |
| کمپین ثبت‌نام | `tgCpTests` |
| ساختمان ونک | `vkTests` |
| رودمپ‌ها | `tgRmTests` |
| مجله نسخهٔ ۹۹ | `tgMagV99Tests` |
| همگامی بات و مینی‌اپ | `tgParityTests` |
| کش وقت‌های معارفه | `tgSlotsCacheTests` |
| شکل عکس | `tgImgTests` |
| کارها و صندوق پیام | `tgV1Tests` |
| استخر و سئو | `tgSeoTests` |
| آمار روزانه | `tgStatTests` |
| مدرسه | `tgSchoolTests` |
| ورود از سایت | `tgSiteEntryTests` |
| نظرسنجی کارکنان | `pollTests` |
| کارت زنده | `cardTests` |
| حساب‌های رسمی | `bizTests` |
| برنامهٔ مدرسه از پل | `brsTests` |
| صف پروفایل در پل | `prqTests` |
| هاب مدرسه | `tgSchool2Tests` |
| هستهٔ نسخهٔ ۲ | `tgCoreTests` |
| موتور پیام | `tgNotifyTests` |
| پایپ‌لاین مطالب | `tgMagV150Tests` |
| روان‌پزشکی | `tgPsyTests` |
| رویدادهای مدرسه | `tgEvV152Tests` |
| غنی‌سازی | `tgEnTests` |
| همراه و مرخصی | `tgV154Tests` |
| نشانی پارتنر و سرعت | `tgV155Tests` |
| اصلاح‌های v157 | `tgV157Tests` |
| جذب تراپیست v159 | `tgV159Tests` |
| پل هویت | `tgIdBridgeTests` |
| مجله | `tgMagTests` |
| پروفایل سایت | `tgPqTests` |
| بازبینی پروفایل | `tgPrTests` |
| حضوری | `tgInpTests` |
| پرداخت تتر | `tgPayTests` |
| پروفایل در مینی‌اپ | `tgPqApiTests` |
| متن اطلاعیه | `tgAnnSafeTests` |
| مچ‌میکینگ | `tgMatchTests` |
| جلسهٔ درمان | `tgSessTests` |
| تقویم و دعوت | `tgCalTests` |
| نرخ و ظرفیت | `tgPqKTests` |
| چرخهٔ لید | `tgLeadTests` |
| چرخهٔ لید ۲ | `tgLead2Tests` |
| کارت ارجاع | `tgReferTests` |
| چرخهٔ واتس‌اپ | `tgWaTests` |
| وقت و پیگیری جلسه | `tgScTests` |
| مدرسه ۲ | `tgSchool3Tests` |
| مرز مدرسه | `tgSchBorderTests` |
| لید واحد مدرسه | `tgSchUnifyTests` |
| فرم اپلای | `tgApFormTests` |
| برچسب دکمه‌ها | `tgBtnTests` |
| تیکت درمانگران | `tgTkTests` |
| مالی و مدرسه | `tgFinSchTests` |
| ثبت‌نام خودسرویس | `tgSignupTests` |
| پروفایل درمانگر | `tgProTests` |
| تاریخ | `tgDateTests` |
| دامنهٔ گزارش | `tgScopeTests` |
| نقش‌ها | `tgRoleTests` |
| گروه | `tgGroupTests` |
| واگذاری | `tgAssignTests` |
| استخرها | `tgPoolTests` |
| نظارت | `tgMonTests` |
| گزارش روزانه | `tgDayTests` |
| کارت اطلاعیه | `tgAnnUiTests` |
| پیوستن به تجربه | `tgApV106Tests` |
| بازخورد وبینار | `tgWfTests` |
| فرم EFT | `tgEftTests` |
| تجربه پارتنرز | `tgPaTests` |
| تنخواه | `tnkTests` |
| تگ حضوری | `tgInpTagTests` |
| پیام همگانی | `tgBcTests` |
| رأی شهر | `tgCvTests` |
| مشارکت مجله | `mcTests` |
| حساب نویسنده | `tgAuTests` |
| موتور صدا | `vxTestsRun` |
| مسیر دیپلوی خودکار | `ciTests` |
| دسترسی‌ها | `tgAccessTests` |
| لید گم‌نشدنی | `tgLeadSafeTests` |
| پیگیری EFT | `tgEft166Tests` |
| رویکرد تازهٔ مدرسه | `scTests` |
| درگاه انتشار | `pbTests` |
| امنیت ورودی سایت | `ssTests` |
| اصلی ۱ از ۳ | `tgRunTests1` |
| اصلی ۲ از ۳ | `tgRunTests2` |
| لیدهای بحران قدیمی و 🆘 (v170.23.20) | `crTests` |
| اصلی ۳ از ۳ | `tgRunTests3` |
| رزرو دوباره نه v170.104 | `bookFixTests` |
| دایرکتوری صفحهٔ اصلی p3 (v170.23.2) | `tgDirP3Tests` |
| دادهٔ دکمه (v170.9.2) | `tgCbTests` |
| ویس بی Gemini v170.103 | `e35PrivTests` |
| مینی‌اپ ۲ | `tgApp2Tests` |
| نسخهٔ ۱۱۶ | `tgV116Tests` |
| پیام و بازخورد | `tgV117MsgTests` |
| شمارش لید بی مدل لید (v170.40) | `tgV17040Tests` |
| چهار خطای تب خطاها (v170.39) | `tgV17039Tests` |
| صف سوشال: نظرسنجی و تاریخ و ساعت عددی (v170.73) | `soPollTests` |
| تجربه پارتنرز ۲ | `ptTests` |
| برنامهٔ من (v118) | `tgV118Tests` |
| اشغال گاندی (v144) | `tgOccTests` |
| نسخهٔ ۱۶۲ | `tgV162Tests` |
| Gemini: هزینه و گزارش هفتگی v170.81 | `gemTests` |
| Gemini: مسیر Vertex AI v170.84 | `vtxTests` |
| بستهٔ انتشار خودکار (v170.45) | `pbPkgTests` |
| سهمیهٔ زمان اجرا (v170.23.12.5) | `bgTests` |
| سقف ماهانهٔ Gemini می‌بندد v170.103 | `gemCapTests` |
| سهمیهٔ تریگر: کارهای غیرفوری هر ۳۰ دقیقه v170.106 | `quotaTuneTests` |
| کارخانهٔ کاور v170.82 | `cvTests` |
| بستهٔ سئو و بازبینی اول v170.83 | `msTests` |
| ورود به پنل و موج دعوت v170.98 | `pnlTests` |
| صندوق راز و پاک‌سازی v170.99 | `secVaultTests` |
| اتصال حساب فقط با تأیید v170.99 | `e26Tests` |
| پیوند با پل: رونوشت، صف مشترک و پشتیبان v170.109 | `brTests` |
| خوراک برش هاب برای پل (E70) v170.123 | `coTests` |
| ورود به تجربه، لید به پل (E40)، دعوت درمانگران v170.108 | `lgTests` |
| پشتیبان مدل لید (v170.4) | `lmSafeTests` |
| اقدام بعدی لید بسته (v170.50) | `lmClosedNextTests` |
| تنظیمات خصوصی (v170.8، v170.9) | `cfgTests` |
| چشمک توتی یک‌باره v170.99 | `wkTests` |
| v170.13: سقف پذیرش، بورسیه، آفر | `v17013Tests` |
| کمپین C-004 (پلی‌لیست ابی) | `ebiTests` |
| کمپین C-004 · کدها و ویس (v170.16) | `ebiCodeTests` |
| امنیت ورودی‌ها (v170.9) | `secTests` |
| امنیت ارجاع لید (v170.23.37) | `secReferTests` |
| امنیت صندوق پیام (v170.23.35) | `secBoxTests` |
| نتیجهٔ انتشار سایت و تلاش دوباره (v170.23.3) | `splTests` |
| کارتابل تأیید یاسر (v170.23.5) | `ktbTests` |
| انتشار خودکار پروفایل و گارد (v170.56) | `praTests` |
| بازسازی آمار روزانه (v170.58) | `sfTests` |
| اصلاح یک‌بارهٔ شروع درمان (v170.61) | `lfTests` |
| K07 خط‌های تخصصی: اعلام‌شده، استخرها، مچ‌میکینگ (v170.62) | `spTests` |
| K07 برچسب لید (v170.63) | `spLabelTests` |
| K07 پرسش‌های والد کودک و نوجوان (v170.64) | `spKidTests` |
| K07 پرسش از درمانگران (v170.64) | `thqTests` |
| K07 ارسال دستهٔ اول (v170.65) | `thqGoTests` |
| جمنای به‌جای گروک (v170.23.7) | `aiTests` |
| روان‌پزشکی: نقش و اتصال (v170.23.8) | `ps2Tests` |
| مهاجرت مراجعان به نسخهٔ ۲ (v170.23.6.3) | `migTests` |
| روان‌پزشکی: ویزیت و فرم اداری (v170.23.9) | `ps3Tests` |
| روان‌پزشکی: پروندهٔ ارجاع (v170.68) | `psrTests` |
| طول جلسهٔ قابل ویرایش (v170.23.10) | `tgLenTests` |
| دستیار پاسخ‌گو (v170.23.11) | `asTests` |
| دستیار ۲ (v170.23.15) | `asTests2` |
| دستیار ۳ · ابزارها (v170.23.16) | `asTests3` |
| دستیار ۴ · یادگیری (v170.23.17) | `asTests4` |
| دستیار ۵ · جمنای با گارد (v170.23.18) | `asTests5` |
| دستیار ۷ · نمایهٔ سایت (v170.23.19) | `asTests7` |
| دستیار ۸ · دادهٔ ورکر لبه (v170.23.24) | `asTests8` |
| پاسخ زیر ۱۰ دقیقه و اولویت روزانه (v170.23.12) | `lsTests` |
| لیدهای خارج · مبنای ارجاع و داده (v170.23.21) | `abTests` |
| لیدهای خارج · راهبری پذیرش (v170.23.22) | `abTests2` |
| لیدهای خارج · قیف هفتگی (v170.23.23) | `abTests3` |
| سهمیه: پنجرهٔ تماس هر ۳ ساعت (v170.23.40) | `abQuotaTests` |
| سهمیه: کامنت‌ها فقط با تغییر فایل (v170.23.41) | `cmQuotaTests` |
| سهمیه: نوبت لید با موعد ذخیره‌شده (v170.23.42) | `dutyQuotaTests` |
| قول پاسخ لید تازه (v170.23.43) | `lcTests` |
| قول تماس اول ۱۵ دقیقه (v170.23.44، D17) | `lcSlaTests` |
| پیگیری گیرکرده‌ها (v170.23.13) | `nuTests` |
| بازگرداندن مراجعان قدیمی (v170.23.14) | `reTests` |
| نگهبان مهلت | `grdTests` |
| کنترل تغییر | `chgTests` |
| پایش سایت | `upTests` |
| ایجنت‌های کنسول | `agTests` |
| رویداد سبک J-07 | `evlTests` |
| موتور میز کار (v170.78) | `wsTests` |
| کمپین C-004 · شب‌ها و گزارش (v170.17) | `ebiNightTests` |
| فقط‌خواندنی تب هاب پس از بار پل (v170.128) | `hroTests` |

### درخواست‌های ci (فقط گردش کار دیپلوی، با کلید یک‌بارمصرف)

`ping`، `start`، `status`، `kick`، `resume`، `errs`، `stats`، `once`، `onceAuto`، `smoke`، `health`، `auth`، `props`، `pagesync`، `cfgcheck`، `pagesha`
<!-- AUTO:END -->
