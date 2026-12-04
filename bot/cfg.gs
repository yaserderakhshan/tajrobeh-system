/**
 * cfg.gs · v170.8 و v170.9 · ۱۲ مهر ۱۴۰۵ · تنظیمات خصوصی بیرون از کد (مخزن عمومی)
 *
 * - cfg_(کلید، پیش‌فرض خالی) در Code.gs: Script Property «TG_CFG» (یک JSON). از v170.9 هیچ مقدار واقعی در کد نیست؛
 *   اجرای محلی TG_CFG ساختگی از .github/scripts/bot-cfg-fixture.mjs می‌گیرد.
 * - تب پنهان و قفل «تنظیمات خصوصی بات» در هاب: کلید · مقدار · توضیح. جای ویرایش آدمی؛ هر ساعت از tgWatchdog
 *   (و دستی با tgCfgSync) در TG_CFG می‌نشیند. شناسهٔ هاب (TG_SHEET_ID) فقط در Property است، چون تب را با آن پیدا می‌کنیم.
 * - یک‌بارهٔ tgV1708Cfg: مقدار فعلی همهٔ کلیدها در Property و تب. رفتار بات عوض نمی‌شود (همان مقدارها).
 * - مقدار هیچ کلیدی در لاگ، گزارش یا پیام نمی‌آید؛ فقط نام و شمار.
 */
/* v170.9: نام جدا؛ «تنظیمات تیم» تب عمومی تیم (وضعیت‌های لید و...) است و v170.8 به همین دلیل تب خصوصی را نساخت */
var CFG_TAB = 'تنظیمات خصوصی بات';
var CFG_HEAD = ['کلید', 'مقدار', 'توضیح'];
var CFG_NOTE = {
  TG_SHEET_ID: 'هاب تجربه (فقط در Script Property؛ این ردیف برای دیدن است)', TG_PROFILE_SS: 'پروندهٔ کامل درمانگران', TG_CONTENT_SHEET_ID: 'هاب محتوا',
  TG_SCHOOL_SHEET_ID: 'هاب مدرسه', TG_STAT_SHEET_ID: 'هاب آمار و UTM و سئو', MC_REVIEW_SHEET: 'شیت بازبینی مشارکت مجله', SO_DRIVE_ID: 'پوشهٔ بسته‌های انتشار سوشال',
  TG_PQ_DRIVE: 'پوشهٔ فایل‌های پروفایل', TNK_HOME: 'پوشهٔ تینک', TG_OWNER_CHAT: 'chat مالک (یاسر)', TG_CIRCLE_CAL: 'تقویم هر حلقه (JSON)',
  TG_CAL_PUBLIC: 'تقویم‌های عمومی (JSON)', TG_CAL_ACCOUNT: 'تقویم حساب', PAY_ADDR_TRON: 'آدرس دریافت USDT روی TRON', PAY_ADDR_BSC: 'آدرس دریافت USDT روی BSC',
  DEFAULT_SHARE_PCT: 'سهم پیش‌فرض درمانگر ٪ (محرمانه)', PT_SHARES: 'گزینه‌های سهم فضای پارتنر ٪ (JSON، محرمانه)', RATE_LO: 'کف نرخ جلسه (تومان)',
  RATE_HI: 'سقف نرخ جلسه (تومان)', SUPRATE_LO: 'کف نرخ حمایتی (تومان)', SUPRATE_HI: 'سقف نرخ حمایتی (تومان)', VK_ADMIN_SEED: 'مدیران پایهٔ ساختمان (JSON)', VK_GUARD: 'نام نگهبان ساختمان',
  RM_FOLDER_ID: 'شناسهٔ پوشهٔ «رودمپ‌ها» در درایو (فایل فقط از همین پوشه با ?rmfile سرو می‌شود)', RECEPTION_USER: 'یوزرنیم پذیرش در پیام‌ها (اختیاری؛ خالی = مسئول پذیرش تب «تیم پذیرش»)', SCHOOL_CHIEF_USER: 'یوزرنیم مسئول ارشد مدرسه (اختیاری؛ خالی = نقش «مسئول سازمانی» در «تیم پذیرش»)',
  TG_MAIN_CHANNEL: 'شناسهٔ عددی کانال اصلی تلگرام (v170.14)', EVL_APPROVER: 'تأییدکنندهٔ رویداد سبک J-07: نام یا نقش، با ویرگول (اختیاری؛ خالی یعنی نقش «مدرسه»؛ v170.23.38)', TG_NAMES: 'نام همکاران در متن‌ها، تب‌ها و مسئول‌ها (JSON؛ v170.14؛ از v170.23.6.3 کلید v2dev = همکار نسخهٔ ۲)', TG_INP_SEED: 'دادهٔ اولیهٔ مکان و ساعت حضوری برای هاب تازه (JSON، اختیاری)',
  TG_INP_MIG68: 'دادهٔ مهاجرت v68 ساعت‌های حضوری (JSON، اختیاری؛ اجرا شده)', PT_M0924: 'گیرنده‌های پیام یک‌بارهٔ ۲ مهر پارتنرها (JSON، اختیاری؛ فرستاده شده)',
  TG_RELAY_BASE: 'نشانی رلهٔ وبهوک کلادفلر بی رمز (v170.23، اختیاری؛ فقط برای tgSwitchRelay و tgRelayTidy)',
  CM_FIX_HINTS: 'پیشنهادهای پیش‌نمایش اصلاح کامنت‌ها: {"کد لید": "badnum" | "notclient" | "later:21" | "self:7"} (JSON، اختیاری؛ v170.22.2؛ با «اوکی» اعمال نمی‌شوند)',
  CM_FIX_SKIP: 'کد لیدهایی که در پیش‌نمایش اصلاح کامنت‌ها طبق بررسی دست نمی‌خورند: ["کد لید", …] (JSON، اختیاری؛ v170.23.1)',
  GEMINI_PAID: '«بله» فقط وقتی Cowork در AI Studio دیده پروژهٔ کلید Gemini صورت‌حساب فعال دارد (Paid tier؛ داده برای آموزش استفاده نمی‌شود). بی آن، صدا و متن خصوصی به مدل نمی‌رود (v170.23.7)',
  MIG_HUB: 'شناسهٔ گوگل‌شیت «هاب مهاجرت مراجعان (محرمانه)» (v170.23.6.3؛ برگه‌ها: مراجعان، درمانگران، موج‌ها، قیف؛ ستون‌ها با نام سرستون)',
  MIG_ENABLED: 'روشن بودن مهاجرت مراجعان به نسخهٔ ۲: «بله» = دکمهٔ «مراجعان من»، start=v2mig، یادآوری‌ها و گزارش ۲۱ (v170.23.6.3)',
  MIG_CHECKLIST: 'متن چک‌لیست پیش از هر موج مهاجرت (بخش ۹ CLIENT-MIGRATION.md)؛ با دکمه‌های «شروع موج» و «صبر» برای مالک می‌رود (v170.23.6.3)',
  MIG_INVITE_TEXT: 'متن پیام قابل فوروارد درمانگر به مراجعانش؛ {link} جای لینک start=v2mig (اختیاری؛ v170.23.6.3)',
  MIG_V2_LOGIN_URL: 'آدرس ورود یک‌لمسی نسخهٔ ۲ بعد از تأیید مراجع (اختیاری، وقتی آماده شد؛ v170.23.6.3)',
  MIG_V2DEV_MSG: 'متن کامل پیام یک‌باره به همکار نسخهٔ ۲ (کلید v2dev در TG_NAMES)؛ نام‌ها فقط همین‌جا (v170.23.6.3)',
  ASSIST_ENABLED: 'روشن بودن دستیار پاسخ‌گو (assist.gs): «بله» = دکمهٔ «سؤال دارم»، متن آزاد و رابط وب assist.ask (v170.23.11)',
  ASSIST_MODE: 'حالت دستیار: «منو» (فقط دکمه، متن آزاد به پذیرش)، «جستجو» (پیش‌فرض، تطبیق داخلی بی سرویس بیرونی) یا «هوشمند» (فقط با ASSIST_GEMINI_PAID = بله) (v170.23.11)',
  ASSIST_GEMINI_PAID: '«بله» فقط وقتی یاسر بعد از فعال شدن Billing جمنای بگوید؛ تا آن موقع هیچ متن کاربری به جمنای نمی‌رود (v170.23.11)',
  ASSIST_MATCH_MIN: 'آستانهٔ امتیاز جست‌وجوی دستیار، ۰ تا ۱ (خالی = ۰٫۶، محافظه‌کار؛ با دادهٔ گزارش شبانه تنظیم می‌شود) (v170.23.11)',
  ASSIST_RATE: 'سقف پرسش هر session_id در ساعت در رابط وب دستیار (خالی = ۲۰) (v170.23.11)',
  ASSIST_REWRITE: '«بله» (از v170.23.19 بی PAID، نسخهٔ رایگان جمنای): روان کردن پاسخ دستیار از روی یک ردیف تأییدشده یا سه تکهٔ برتر نمایهٔ سایت؛ اگر خروجی عدد، نشانی، لینک یا نامی بیرون از ردیف داشت متن خود ردیف می‌رود؛ خالی = خاموش (v170.23.18)',
  ASSIST_GEMINI_DAILY: 'سقف فراخوانی جمنای دستیار در روز (روان کردن، هوشمند، پیش‌نویس)؛ خالی = ۲۰۰؛ بالای سقف برگشت به «جستجو» (v170.23.18)',
  ASSIST_GEMINI_DRAFT: '«بله» (از v170.23.19 بی PAID): پیش‌نویس ردیف از پرسش‌های بی‌جواب گزارش هفتگی، فقط متن پاک‌شده، پاسخ خالی برای تیم؛ خالی = خاموش (v170.23.18)',
  ASSIST_IDX_MIN: 'آستانهٔ امتیاز پاسخ از نمایهٔ دانش سایت، ۰ تا ۱؛ خالی = ۰٫۵ (v170.23.19)',
  ASSIST_EDGE_URL: 'نشانی ورکر دستیار در کلادفلر (https://…)؛ بعد از تأیید دانش و تعویض نمایه پینگ می‌شود تا دادهٔ تازه بگیرد. خالی = بی پینگ (v170.23.24)',
  ASSIST_WEEKLY: '«بله» = گزارش هفتگی دستیار برای هر تیم (شنبه از ساعت ۱۰ از tgWatchdog): پنج پرتکرار بی‌جواب حوزه و ردیف‌های بیش از ۹۰ روز بازبینی‌نشده، با «پاسخ می‌دهم»؛ خالی = خاموش (v170.23.17)',
  ASSIST_TOOLS: '«بله» = ابزارهای بی هوش مصنوعی دستیار: رویدادهای پیش‌رو، جست‌وجوی مجله، وضعیت من (فقط بات و فقط chat ثبت‌شده روی لید)؛ خالی = خاموش (v170.23.16)',
  ASSIST_KB_TEAMS: '«بله» = بازبینی دانش دستیار (/askreview) به تفکیک «تیم تأیید» و راه تیم‌های مالی، مدرسه، رویداد و مجله؛ خالی = فقط پذیرش و مالک، همهٔ صف (v170.23.15)',
  LEAD_SPEED_ENABLED: 'روشن بودن پاسخ زیر ۱۰ دقیقه و فهرست اولویت ۹:۳۰ پذیرش (leadspeed.gs): «بله» = روشن (v170.23.12)',
  LEAD_SCORE_WEIGHTS: 'وزن‌های امتیاز فهرست اولویت: {"fresh": 3, "complete": 2, "intro": 2, "channel": 1, "noans": -1, "due": 3} (JSON، اختیاری؛ v170.23.12)',
  BRIDGE_CONTINUE: 'ادامهٔ اختیاری مسیر مراجع در بریج (بله = روشن؛ خالی = خاموش)',
  BRIDGE_TELEGRAM_ACTIVITY: 'ثبت دسته‌ای فعالیت احرازشده و آمار منطقه‌ای ناظر (بله = روشن؛ خالی = خاموش)',
  BRIDGE_LEAD_RECEIPTS: 'ثبت لید تلگرام را با استعلام کد از پل تأیید کن (بله = روشن؛ خالی = خاموش)',
  BRIDGE_VERIFIED_TELEGRAM_INTAKE: 'ارسال لید مینی‌اپ بدون شماره یا نام کاربری از مسیر امضاشدهٔ بریج، همراه با کلید رسید لید (بله = روشن؛ خالی = خاموش)',
  BRIDGE_RECEPTION_EVENT_FEED: 'ارسال رخداد ثبت صحبت شد از پذیرش بات به خوراک بریج (بله = روشن؛ خالی = خاموش)',
  BRIDGE_NURTURE_SYNC: 'پیش از ارسال پیگیری فرم، وضعیت رزرو همان کد از پل خوانده شود (بله = روشن؛ خالی = خاموش)',
  NURTURE_ENABLED: 'روشن بودن پیگیری گیرکرده‌ها (nurture.gs): «بله» = روشن؛ ارسال واقعی فقط با «بفرست» یاسر یا پس از سه تأیید پشت‌سرهم (v170.23.13)',
  NURTURE_1: 'متن پیام ۱ «فرم بی‌معارفه» با جای {name}؛ حداکثر دو جمله (اختیاری؛ خالی = پیش‌نویس nurture.gs؛ v170.23.13)',
  NURTURE_2: 'متن پیام ۲ «فرم بی‌معارفه» با جای {name}؛ حداکثر دو جمله (اختیاری؛ خالی = پیش‌نویس nurture.gs؛ v170.23.13)',
  NURTURE_3: 'متن پیام ۳ «فرم بی‌معارفه» با جای {name}؛ حداکثر دو جمله (اختیاری؛ خالی = پیش‌نویس nurture.gs؛ v170.23.13)',
  NURTURE_INTRO_1: 'متن پیام ۱ «معارفه بی‌شروع» با جای {name}؛ حداکثر دو جمله (اختیاری؛ خالی = پیش‌نویس nurture.gs؛ v170.23.13)',
  NURTURE_INTRO_2: 'متن پیام ۲ «معارفه بی‌شروع» با جای {name}؛ حداکثر دو جمله (اختیاری؛ خالی = پیش‌نویس nurture.gs؛ v170.23.13)',
  NURTURE_INTRO_3: 'متن پیام ۳ «معارفه بی‌شروع» با جای {name}؛ حداکثر دو جمله (اختیاری؛ خالی = پیش‌نویس nurture.gs؛ v170.23.13)',
  REACTIVATE_ENABLED: 'روشن بودن بازگرداندن مراجعان قدیمی (reactivate.gs): «بله» = کارت دستهٔ روزانه برای یاسر؛ ارسال فقط با «بفرست» (v170.23.14)',
  REACTIVATE_TEXT: 'متن پیام بازگرداندن با {name} و {therapist}، حداکثر سه جمله (اختیاری؛ خالی = پیش‌نویس reactivate.gs؛ v170.23.14)',
  TG_CONTRACT_VER: 'نسخهٔ قرارداد همکاری برای ستون «پشتوانهٔ انتشار» پروفایل‌ها، مثل «۱» (v170.23.6؛ با امضای الکترونیک نسخهٔ تازه به‌روز می‌شود)',
  TG_ROUTE: 'جدول مسیریابی منتظرها: {"تیکت" | "باگ" | دستهٔ کار | "پیش‌فرض": "کلید TG_NAMES"} (JSON، اختیاری؛ v170.23.5؛ بی آن: مدیر عملیات ops)',
  CM_FIX_FORCE: 'دور دوم اصلاح کامنت‌ها: لیدهایی که با وجود قاعدهٔ «فقط مهاجرت» به این وضعیت برمی‌گردند: {"کد لید": "وضعیت"} (JSON، اختیاری؛ v170.23.4)',
  CM_FIX_CALL: 'کد لیدهای وضعیت مبهم برای کار «بررسی تلفنی وضعیت» پذیرش: ["کد لید", …] (JSON، اختیاری؛ v170.23.4)',
  PSY_WELCOME: 'متن کامل پیام خوشامد روان‌پزشک با دکمهٔ «تکمیل اطلاعات» (نام‌ها فقط اینجا؛ v170.23.9؛ خالی = خوشامد نمی‌رود)',
  PSY_NATIONAL_NET: '«بله» در روزهای اینترنت ملی: لینک‌های ویزیت به بستر جایگزین (الوکام یا اسکای‌روم) می‌رود (v170.23.9)',
  LEAD_SLA: 'قول تماس اول لید (JSON، دقیقه): {"first":15,"remind":10,"claim":15,"morningClaim":30}؛ خالی یعنی همین (v170.23.44، تصمیم D17)',
  PSY_FIRST_MIN: 'مدت ویزیت اول روان‌پزشکی به دقیقه، بین ۳۰ و ۴۰ (v170.23.9؛ پیش‌فرض ۴۰)',
  PSY_FOLLOW_MIN: 'مدت ویزیت پیگیری روان‌پزشکی به دقیقه (v170.23.9؛ پیش‌فرض ۲۰)',
  GEM_CREDIT_USD: 'اعتبار Gemini (دلار)', GEM_CREDIT_END: 'تاریخ سوختن اعتبار Gemini (yyyy-MM-dd)', GEM_SPENT_ADJ_USD: 'مصرف Gemini بیرون از دفتر هزینه (دلار، از کنسول Billing)',
  GEM_CREDIT_EUR: 'اعتبار Gemini (یورو، پیش‌فرض ۲۶۴)', GEM_MONTH_EUR: 'بودجهٔ ماهانهٔ Gemini (یورو، پیش‌فرض ۹۰)', GEM_EUR_USD: 'نرخ یورو به دلار برای گزارش Gemini (پیش‌فرض 1.15)', GEM_ALERT_PCT: 'هشدار مصرف اعتبار Gemini (درصد، پیش‌فرض ۸۰)',
  VERTEX_PROJECT: 'شناسهٔ پروژهٔ Google Cloud برای Vertex AI (اختیاری)', VERTEX_LOCATION: 'منطقهٔ Vertex AI (پیش‌فرض global)', GEM_BACKEND: 'مسیر Gemini: خالی = Vertex اگر کلیدش باشد؛ ai = مسیر قبلی',
  COVER_ON: 'کارخانهٔ کاور: خالی یا 1 روشن، 0 خاموش', COVER_DAILY: 'سقف کاور در روز (حداکثر ۱۰؛ خالی = ۱۰)', COVER_REFS: 'نشانی کاورهای مرجع سبک (JSON، حداکثر ۵)',
  MAGSEO_ON: 'بستهٔ سئو و بازبینی اول شبانه: خالی یا 1 روشن، 0 خاموش', MAGSEO_DAILY: 'سقف مقاله در هر شب برای بستهٔ سئو (خالی = ۱۵)',
  BRIDGE_PILOT_ORIGIN: 'مبدأ HTTPS بریج آزمایشی، بدون مسیر. خالی یعنی مقصد معمول. مقصد نامعتبر ارسال پایلوت را متوقف می‌کند.',
  TG_PILOT_MINI_APP_URL: 'نشانی مینی‌اپ روی Worker پایلوت. خالی یعنی رزرو در چت.',
  BRIDGE_TG_URL: 'نشانی ورودی تلگرام پل برای رونوشت آپدیت چت‌های آزمایشی (E29، E36؛ خالی = نشانی پیش‌فرض پل، off = خاموش)', BRIDGE_TEST_MUTE: '«بله»: بات قدیمی به چت‌های آزمایشی پل جواب نمی‌دهد و پاسخ از پل می‌آید (E36؛ خالی = بات قدیمی هم جواب می‌دهد)', BRIDGE_TEST_CHATS: 'chat_id چت‌های آزمایشی پل، با ویرگول (خالی = فقط مالک)', BRIDGE_LEAD_URL: 'نشانی پذیرش لید پل برای لید تازهٔ بات (E39؛ خالی = public-leads پل، off = خاموش)', BRIDGE_WAVE_URL: 'نشانی خوراک موج دعوت پل (E55؛ خالی = bot-feed?wave=1 پل، off = خاموش؛ فقط bridge.tajrobeh.life)', WAVE_THER_MSG: '«بله»: پیام عمومی پیوند دعوت به درمانگرهای خوراک موج (E51)؛ خالی = خاموش', BRIDGE_SCH_URL: 'نشانی ورودی مدرسهٔ پل برای ثبت فرم‌های دوره (E62؛ خالی = school/course-registrations/intake پل، off = خاموش؛ فقط bridge.tajrobeh.life)', BRIDGE_SCH_FORMS: 'شمارهٔ فرم‌های فلوئنت که به ورودی مدرسهٔ پل می‌روند، با ویرگول (خالی = 19)', BRIDGE_SLOTS_URL: 'نشانی پل برای دریافت خوراک درمانگر و وقت‌ها از بات (راه برعکس، E64، E65؛ خالی = legacy/bot-slots/intake پل، off = خاموش؛ فقط bridge.tajrobeh.life)',
  BRIDGE_CUTOVER_URL: 'پایهٔ نشانی پل برای خوراک برش هاب (E70)؛ هر بخش به <پایه>/<بخش>/intake (خالی = legacy/bot-cutover پل، off = خاموش؛ فقط bridge.tajrobeh.life)', BRIDGE_CUTOVER_EVERY_H: 'هر چند ساعت یک بار هر بخش خوراک برش دوباره برود (خالی = ۲۴؛ روز برش کمتر)',
  /* v170.124: کلیدهای ویژگی و پل؛ همه اختیاری و پیش‌فرض خاموش (خالی = خاموش، 1 = روشن) */
  TG_FEAT_TIME: 'قالب زمان تلگرام برای مراجع خارج از ایران (v170.124؛ 1 = روشن، خالی = خاموش)', TG_FEAT_BTN: 'دکمهٔ رنگی (v170.124؛ 1 = روشن)', TG_FEAT_RICH: 'پیام غنی با بخش بازشونده (v170.124؛ 1 = روشن)',
  TG_FEAT_POLL: 'نظرسنجی کارکنان /poll (v170.124؛ 1 = روشن؛ allowed_updates با ثبت دوبارهٔ وبهوک عوض می‌شود)', TG_FEAT_CARD: 'کارت زنده (ویجت) فقط چت خصوصی (v170.124؛ 1 = روشن)',
  TG_FEAT_BIZ: 'پذیرش update های حساب رسمی Business (v170.124؛ 1 = روشن؛ پاسخ واقعی فقط با TG_BIZ_LIVE)', TG_BIZ_LIVE: 'پاسخ واقعی بات روی حساب‌های رسمی (v170.124؛ 1 = روشن؛ فقط با اجازهٔ یاسر)',
  TG_CARD_QA_CHATS: 'چت‌های خصوصی مجاز برای نمونهٔ ساختگی ویجت؛ خالی = هیچ‌کس',
  BRIDGE_SCHOOL_INTEREST_QA_SLUG: 'کد دورهٔ مجاز برای آزمون پیش‌ثبت‌نام نوبت بعد',
  BRIDGE_SCHOOL_INTEREST_QA_CHATS: 'چت‌های خصوصی مجاز آزمون پیش‌ثبت‌نام؛ خالی = هیچ‌کس',
  BRIDGE_INTRO_FOLLOW_UP_QA_TARGET: 'شناسه و نسخهٔ معارفهٔ QA برای آزمون پاسخ',
  BRIDGE_INTRO_FOLLOW_UP_QA_CHATS: 'چت‌های خصوصی مجاز آزمون معارفه؛ خالی = هیچ‌کس',
  TG_POLL_CHAT: 'چت هدف نظرسنجی کارکنان (v170.124؛ خالی = همان چت سازنده)', TG_CAL_GENERAL: 'شناسهٔ تقویم عمومی مدرسه (v170.124؛ خالی = تقویم ردیف MODERN-۱)',
  BRIDGE_SCHOOL_READ: 'خواندن امضاشدهٔ برنامهٔ مدرسه از پل (v170.124، K390.3؛ 1 = روشن)', BRIDGE_SCHOOL_URL: 'نشانی برنامهٔ مدرسه در پل (v170.124؛ خالی = پیش‌فرض، off = خاموش)',
  BRIDGE_SCHOOL_JOURNAL_MINI_APP: 'ورود ژورنال کلاب از منوی دانشجو به مینی‌اپ بریج؛ 1 = روشن، خالی = خاموش',
  BRIDGE_SCHOOL_REGISTRATION_QA: 'ثبت‌نام و رضایت مدرسه فقط برای QA صریح؛ پیش‌فرض خاموش',
  BRIDGE_SCHOOL_REGISTRATION_QA_CHATS: 'آرایهٔ چت‌های خصوصی مجاز QA؛ خالی = هیچ‌کس',
  BRIDGE_SCHOOL_REGISTRATION_QA_OCCURRENCES: 'نگاشت یک‌به‌یک کد رویداد به UUID وقوع مجاز QA؛ خالی = هیچ رویداد',
  BRIDGE_PAYPAL_MINI_APP: 'ورود پی‌پال به Telegram WebApp بریج؛ پیش‌فرض خاموش',
  BRIDGE_PAYPAL_MINI_APP_CHATS: 'چت‌های خصوصی مجاز پایلوت پی‌پال؛ خالی = هیچ‌کس',
  BRIDGE_SCHOOL_PERSONAL_READ: 'برنامهٔ شخصی مدرسه با پیوند و عضویت جاری در بریج؛ فقط پس از پذیرش قرارداد chatId/requestId و همراه BRIDGE_SCHOOL_READ؛ پیش‌فرض خاموش',
  BRIDGE_CONFIRMED_PROFILE_EDUCATION: 'مصرف قرارداد نسخه‌دار تحصیلات بریج؛ پیش‌فرض خاموش',
  BRIDGE_PUBLIC_PROFILE_PREVIEW: 'خواندن پیش‌نمایش پروفایل عمومی تأییدشده از بریج و سایت؛ پیش‌فرض خاموش',
  BRIDGE_PUBLIC_PROFILE_PUBLISH: 'انتشار نسخه‌دار از کارت بازبینی تیم؛ پیش‌فرض خاموش',
  BRIDGE_CONFIRMED_PROFILE_EDUCATION_WRITE_CHATS: 'چت‌های مجاز پایلوت ویرایش تحصیلات نسخه‌دار، جداشده با ویرگول',
  BRIDGE_CONFIRMED_PROFILE_CITY_WRITE_CHATS: 'شناسه‌های چت پایلوت ثبت نسخه‌دار شهر در بریج، جداشده با ویرگول',
  BRIDGE_CONFIRMED_PROFILE_CITY: 'نمایش شهر تأییدشدهٔ بریج هنگام باز کردن سؤال شهر در بات؛ 1 = روشن',
  BRIDGE_PROFILE_QUEUE: 'تحویل تغییر پروفایل به صف پل به‌جای انتشار خودکار بات (v170.124، E11؛ 1 = روشن؛ فقط وقتی کلید پل BOT_PROFILE_CHANGES_ENABLED روشن شد)', BRIDGE_PROFILE_URL: 'نشانی صف پروفایل در پل (v170.124؛ خالی = پیش‌فرض، off = خاموش)',
  BR_FEED_MIN: 'فاصلهٔ ساخت خوراک مچ برای پل، دقیقه (v170.124؛ پیش‌فرض ۶۰)'
};
/* کلیدهایی که خالی بودنشان مجاز است (جایگزین دارند) */
var CFG_OPTIONAL = ['BRIDGE_SCHOOL_JOURNAL_MINI_APP', 'TG_PILOT_MINI_APP_URL', 'RECEPTION_USER', 'SCHOOL_CHIEF_USER', 'RM_FOLDER_ID', 'TG_INP_SEED', 'TG_INP_MIG68', 'PT_M0924', 'TG_RELAY_BASE', 'CM_FIX_HINTS', 'CM_FIX_SKIP', 'CM_FIX_FORCE', 'CM_FIX_CALL', 'TG_ROUTE', 'TG_CONTRACT_VER', 'MIG_HUB', 'MIG_ENABLED', 'MIG_CHECKLIST', 'MIG_INVITE_TEXT', 'MIG_V2_LOGIN_URL', 'MIG_V2DEV_MSG', 'GEMINI_PAID', 'PSY_WELCOME', 'PSY_NATIONAL_NET', 'PSY_FIRST_MIN', 'PSY_FOLLOW_MIN', 'ASSIST_ENABLED', 'ASSIST_MODE', 'ASSIST_GEMINI_PAID', 'ASSIST_MATCH_MIN', 'ASSIST_RATE', 'ASSIST_KB_TEAMS', 'ASSIST_TOOLS', 'ASSIST_WEEKLY', 'ASSIST_REWRITE', 'ASSIST_GEMINI_DAILY', 'ASSIST_GEMINI_DRAFT', 'ASSIST_IDX_MIN', 'ASSIST_EDGE_URL', 'LEAD_SPEED_ENABLED', 'LEAD_SCORE_WEIGHTS', 'BRIDGE_PILOT_ORIGIN', 'BRIDGE_NURTURE_SYNC', 'BRIDGE_LEAD_RECEIPTS', 'BRIDGE_TELEGRAM_ACTIVITY', 'BRIDGE_VERIFIED_TELEGRAM_INTAKE', 'BRIDGE_RECEPTION_EVENT_FEED', 'BRIDGE_CONTINUE', 'NURTURE_ENABLED', 'NURTURE_1', 'NURTURE_2', 'NURTURE_3', 'NURTURE_INTRO_1', 'NURTURE_INTRO_2', 'NURTURE_INTRO_3', 'REACTIVATE_ENABLED', 'REACTIVATE_TEXT', 'EVL_APPROVER', 'LEAD_SLA', 'GEM_CREDIT_USD', 'GEM_CREDIT_END', 'GEM_SPENT_ADJ_USD', 'GEM_CREDIT_EUR', 'GEM_MONTH_EUR', 'GEM_EUR_USD', 'GEM_ALERT_PCT', 'VERTEX_PROJECT', 'VERTEX_LOCATION', 'GEM_BACKEND', 'COVER_ON', 'COVER_DAILY', 'COVER_REFS', 'MAGSEO_ON', 'MAGSEO_DAILY', 'BRIDGE_TG_URL', 'BRIDGE_TEST_CHATS', 'BRIDGE_TEST_MUTE', 'BRIDGE_LEAD_URL', 'BRIDGE_WAVE_URL', 'WAVE_THER_MSG', 'BRIDGE_SCH_URL', 'BRIDGE_SCH_FORMS', 'BRIDGE_SLOTS_URL', 'BRIDGE_CUTOVER_URL', 'BRIDGE_CUTOVER_EVERY_H', 'TG_FEAT_TIME', 'TG_FEAT_BTN', 'TG_FEAT_RICH', 'TG_FEAT_POLL', 'TG_FEAT_CARD', 'TG_FEAT_BIZ', 'TG_BIZ_LIVE', 'TG_POLL_CHAT', 'TG_CAL_GENERAL', 'BRIDGE_SCHOOL_READ', 'BRIDGE_SCHOOL_PERSONAL_READ', 'BRIDGE_SCHOOL_URL', 'BRIDGE_PROFILE_QUEUE', 'BRIDGE_PROFILE_URL', 'BRIDGE_CONFIRMED_PROFILE_CITY', 'BRIDGE_CONFIRMED_PROFILE_CITY_WRITE_CHATS', 'BRIDGE_CONFIRMED_PROFILE_EDUCATION', 'BRIDGE_CONFIRMED_PROFILE_EDUCATION_WRITE_CHATS', 'BRIDGE_PUBLIC_PROFILE_PREVIEW', 'BRIDGE_PUBLIC_PROFILE_PUBLISH', 'BR_FEED_MIN', 'BRIDGE_SCHOOL_REGISTRATION_QA', 'BRIDGE_SCHOOL_REGISTRATION_QA_CHATS', 'BRIDGE_SCHOOL_REGISTRATION_QA_OCCURRENCES', 'BRIDGE_PAYPAL_MINI_APP', 'BRIDGE_PAYPAL_MINI_APP_CHATS', 'BRIDGE_TICKETS_MINI_APP_QA', 'BRIDGE_TICKETS_MINI_APP_QA_CHATS', 'TG_CARD_QA_CHATS', 'BRIDGE_SCHOOL_INTEREST_QA_SLUG', 'BRIDGE_SCHOOL_INTEREST_QA_CHATS', 'BRIDGE_INTRO_FOLLOW_UP_QA_TARGET', 'BRIDGE_INTRO_FOLLOW_UP_QA_CHATS'];
/* v170.9: کلیدهای لازمی که در Property خالی‌اند (فقط نام). روی دیپلوی آزمایشی سنجیده می‌شود؛ هر کدام خالی = انتشار متوقف */
function cfgMissing_() {
  var o = cfgPropGet_();
  return Object.keys(TG_CFG_SEEN).filter(function (k) { if (CFG_OPTIONAL.indexOf(k) > -1) return false; var v = o[k]; return v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'object' && v && !Array.isArray(v) && !Object.keys(v).length); }).sort();
}
var CFG_PROP_ONLY = ['TG_SHEET_ID'];
function cfgDry_() { return typeof TG_DRY !== 'undefined' && TG_DRY; }
function cfgEnc_(v) { return (v !== null && typeof v === 'object') ? JSON.stringify(v) : String(v == null ? '' : v); }
function cfgDec_(s, like) {
  s = String(s == null ? '' : s).trim();
  if (like !== null && typeof like === 'object') { try { return JSON.parse(s); } catch (e) { return undefined; } }
  if (typeof like === 'number') { var n = Number(s.replace(/[^\d.]/g, '')); return isFinite(n) && s !== '' ? n : undefined; }
  return s;
}
function cfgPropGet_() { if (cfgDry_()) { try { return JSON.parse(TG_MEM['cfg:prop'] || '{}'); } catch (e) { return {}; } } try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('TG_CFG') || '{}') || {}; } catch (e) { return {}; } }
function cfgPropSet_(o) {
  var s = JSON.stringify(o);
  if (s.length > 8500) throw new Error('TG_CFG بزرگ‌تر از سقف Script Property است');
  if (cfgDry_()) TG_MEM['cfg:prop'] = s; else PropertiesService.getScriptProperties().setProperty('TG_CFG', s);
  TG_CFG_ = o;
}
/* تب (خشک: TG_MEM['cfg:tab'] به شکل ردیف‌ها) */
function cfgTabRows_() {
  if (cfgDry_()) return TG_MEM['cfg:tab'] || null;
  var sh = SpreadsheetApp.openById(TG_SHEET_ID).getSheetByName(CFG_TAB); if (!sh) return null;
  var n = sh.getLastRow(); return n < 2 ? [] : sh.getRange(2, 1, n - 1, 3).getValues().map(function (r) { return r.map(String); });
}
function cfgTabMake_(rows) {
  if (cfgDry_()) { TG_MEM['cfg:tab'] = rows; TG_MEM['cfg:tabmeta'] = { hidden: true, protected: true }; return; }
  var ss = SpreadsheetApp.openById(TG_SHEET_ID), sh = ss.getSheetByName(CFG_TAB);
  if (!sh) { sh = ss.insertSheet(CFG_TAB); sh.setRightToLeft(true); }
  sh.clearContents();
  sh.getRange(1, 1, 1, 3).setValues([CFG_HEAD]).setFontWeight('bold');
  if (rows.length) sh.getRange(2, 1, rows.length, 3).setNumberFormat('@').setValues(rows);
  sh.setFrozenRows(1);
  try { sh.hideSheet(); } catch (eH) {}
  try { var p = sh.protect().setDescription('تنظیمات خصوصی بات · فقط مالک'); p.removeEditors(p.getEditors()); if (p.canDomainEdit()) p.setDomainEdit(false); } catch (eP) {}
}
/* تب ← Property. فقط کلیدهای شناخته‌شده؛ مقدار خالی یا ناخوانا نادیده گرفته می‌شود. */
function cfgSync_() {
  var rows = cfgTabRows_(); if (!rows) return { ok: false, why: 'tab' };
  var cur = cfgPropGet_(), n = 0, bad = [], read = 0;
  rows.forEach(function (r) {
    var k = String(r[0]).trim(); if (!k || !(k in TG_CFG_SEEN) || CFG_PROP_ONLY.indexOf(k) > -1) return;
    var v = cfgDec_(r[1], TG_CFG_SEEN[k]);
    if (v === undefined || v === '') { if (String(r[1]).trim()) bad.push(k); return; }
    read++;   /* v170.23.4: شمار کلیدهای خوانده‌شده (پیام «۰ کلید» فقط «تازه» را می‌شمرد) */
    if (cfgEnc_(cur[k]) !== cfgEnc_(v)) { cur[k] = v; n++; }
  });
  if (n) cfgPropSet_(cur);
  if (bad.length) { try { tgErr_('cfgSync_', 'مقدار ناخوانا در «' + CFG_TAB + '»: ' + bad.join('، ')); } catch (e) {} }
  /* v170.87 (E10): کلید Vertex از ردیف یک‌بارهٔ VERTEX_API_KEY_INBOX به Script Properties؛ هرگز در TG_CFG نمی‌رود */
  if (typeof vtxInbox_ === 'function') { try { vtxInbox_(rows); } catch (eV) { try { tgErr_('vtxInbox_', eV); } catch (e3) {} } }
  /* v170.99 (E27): صندوق راز عمومی، ردیف‌های <کلید>_INBOX فهرست SEC_KEYS */
  if (typeof secInbox_ === 'function') { try { secInbox_(rows); } catch (eS) { try { tgErr_('secInbox_', eS); } catch (e4) {} } }
  return { ok: true, changed: n, bad: bad, read: read };
}
function tgCfgSync() { return cfgSync_(); }
/* ساعتی از tgWatchdog؛ خطایش چیزی را نمی‌شکند */
function cfgHourly_() { try { return cfgSync_(); } catch (e) { try { tgErr_('cfgHourly_', e); } catch (e2) {} return { ok: false }; } }

/* یک‌باره بعد از انتشار: مقدارهای فعلی در Property و تب */
function tgV1708Cfg() {
  var cur = cfgPropGet_(), keys = Object.keys(TG_CFG_SEEN).sort(), put = 0;
  keys.forEach(function (k) { if (cur[k] === undefined || cur[k] === '') { cur[k] = TG_CFG_SEEN[k]; put++; } });
  cfgPropSet_(cur);
  var tab = cfgTabRows_(), made = false;
  if (!tab || !tab.length) {
    cfgTabMake_(keys.map(function (k) { return [k, cfgEnc_(cur[k]), CFG_NOTE[k] || '']; }));
    made = true;
  }
  return 'تنظیمات: ' + keys.length + ' کلید · تازه در Property: ' + put + ' · تب «' + CFG_TAB + '»: ' + (made ? 'ساخته شد (پنهان و قفل)' : 'بود');
}

/* یک‌بارهٔ v170.9: تب پنهان و قفل «تنظیمات خصوصی بات» از مقدارهای فعلی Property (اگر نیست) */
function tgV1709CfgTab() {
  var cur = cfgPropGet_(), rmNote = '';
  /* پوشهٔ «رودمپ‌ها» یک بار با نام پیدا و شناسه‌اش ثبت می‌شود؛ از این به بعد فقط با شناسه */
  if (!cur.RM_FOLDER_ID && !cfgDry_()) {
    try { var it = DriveApp.getFoldersByName('رودمپ‌ها'), ids = []; while (it.hasNext()) ids.push(it.next().getId()); if (ids.length === 1) { cur.RM_FOLDER_ID = ids[0]; cfgPropSet_(cur); rmNote = ' · پوشهٔ رودمپ: ثبت شد'; } else rmNote = ' · پوشهٔ رودمپ: ' + ids.length + ' پوشه با این نام، دستی در تب بگذارید'; } catch (eRm) { rmNote = ' · پوشهٔ رودمپ: خطا'; }
  }
  cfg_('RM_FOLDER_ID', '');
  var keys = Object.keys(TG_CFG_SEEN).sort(), tab = cfgTabRows_();
  if (tab && tab.length) return 'تب «' + CFG_TAB + '»: بود · ' + keys.length + ' کلید' + rmNote;
  cfgTabMake_(keys.map(function (k) { return [k, cfgEnc_(cur[k] === undefined ? '' : cur[k]), CFG_NOTE[k] || '']; }));
  var miss = cfgMissing_();
  return 'تب «' + CFG_TAB + '»: ساخته شد (پنهان و قفل) · ' + keys.length + ' کلید · خالی: ' + (miss.length ? miss.join('، ') : 'هیچ') + rmNote;
}

function cfgTests() {
  var out = [], pass = 0, fail = 0;
  var ok = function (t, c) { if (c) pass++; else { fail++; out.push('❌ ' + t); } };
  var was = TG_DRY, wasC = TG_CFG_; TG_DRY = true; TG_MEM = {}; TG_OUTBOX = [];
  try {
    TG_CFG_ = {};
    ok('بی Property، مقدار پشتیبان همین نسخه', cfg_('TG_OWNER_CHAT', 'x1') === 'x1');
    TG_CFG_ = { TG_OWNER_CHAT: '42' };
    ok('Property بر پشتیبان برنده است', cfg_('TG_OWNER_CHAT', 'x1') === '42');
    TG_CFG_ = { TG_OWNER_CHAT: '' };
    ok('مقدار خالی در Property ← پشتیبان', cfg_('TG_OWNER_CHAT', 'x1') === 'x1');
    TG_CFG_ = null;
    ok('همهٔ کلیدهای منتقل‌شده ثبت شده‌اند', ['TG_SHEET_ID', 'TG_PROFILE_SS', 'TG_CONTENT_SHEET_ID', 'TG_SCHOOL_SHEET_ID', 'TG_STAT_SHEET_ID', 'MC_REVIEW_SHEET', 'SO_DRIVE_ID',
      'TG_PQ_DRIVE', 'TNK_HOME', 'TG_OWNER_CHAT', 'TG_CIRCLE_CAL', 'TG_CAL_PUBLIC', 'TG_CAL_ACCOUNT', 'PAY_ADDR_TRON', 'PAY_ADDR_BSC', 'DEFAULT_SHARE_PCT', 'PT_SHARES',
      'RATE_LO', 'RATE_HI', 'SUPRATE_LO', 'SUPRATE_HI', 'VK_ADMIN_SEED', 'VK_GUARD'].every(function (k) { return k in TG_CFG_SEEN; }));
    ok('همهٔ کلیدها توضیح دارند', Object.keys(TG_CFG_SEEN).every(function (k) { return !!CFG_NOTE[k]; }));
    var msg = tgV1708Cfg(), P = JSON.parse(TG_MEM['cfg:prop']);
    ok('یک‌باره همهٔ مقدارها را در Property می‌گذارد', Object.keys(TG_CFG_SEEN).every(function (k) { return cfgEnc_(P[k]) === cfgEnc_(TG_CFG_SEEN[k]); }));
    ok('یک‌باره تب پنهان و قفل می‌سازد', TG_MEM['cfg:tab'].length === Object.keys(TG_CFG_SEEN).length && TG_MEM['cfg:tabmeta'].hidden && TG_MEM['cfg:tabmeta'].protected);
    ok('گزارش یک‌باره فقط نام و شمار دارد', /^تنظیمات: \d+ کلید · تازه در Property: \d+ · تب «[^»]+»: (ساخته شد \(پنهان و قفل\)|بود)$/.test(msg));
    /* v170.9: هیچ مقدار واقعی در کد نمی‌ماند؛ پشتیبان همهٔ کلیدها خالی است (روی v170.8 مردود) */
    ok('پشتیبان هیچ کلیدی در کد مقدار ندارد', Object.keys(TG_CFG_SEEN).every(function (k) { var v = TG_CFG_SEEN[k]; return v === '' || v === 0 || (Array.isArray(v) && !v.length) || (v && typeof v === 'object' && !Object.keys(v).length); }));
    /* ویرایش تب ← Property */
    TG_MEM['cfg:tab'].forEach(function (r) { if (r[0] === 'RATE_LO') r[1] = '1600000'; if (r[0] === 'PT_SHARES') r[1] = '[15,20]'; if (r[0] === 'TG_SHEET_ID') r[1] = 'HACK'; if (r[0] === 'TG_CIRCLE_CAL') r[1] = '{bad json'; });
    var sy = cfgSync_(); P = JSON.parse(TG_MEM['cfg:prop']);
    ok('ویرایش تب در Property می‌نشیند (عدد و JSON)', P.RATE_LO === 1600000 && JSON.stringify(P.PT_SHARES) === '[15,20]');
    ok('شناسهٔ هاب از تب عوض نمی‌شود', P.TG_SHEET_ID === TG_CFG_SEEN.TG_SHEET_ID);
    ok('JSON ناخوانا نادیده گرفته و گزارش می‌شود', sy.bad.indexOf('TG_CIRCLE_CAL') > -1 && JSON.stringify(P.TG_CIRCLE_CAL) === JSON.stringify(TG_CFG_SEEN.TG_CIRCLE_CAL));
    ok('تب بی‌ردیف ← چیزی پاک نمی‌شود', (function () { TG_MEM['cfg:tab'] = []; cfgSync_(); return JSON.parse(TG_MEM['cfg:prop']).RATE_LO === 1600000; })());
    ok('عدد پول فارسی', cfgFaMoney_(1500000) === '۱٬۵۰۰٬۰۰۰');
    TG_MEM['cfg:prop'] = JSON.stringify({ TG_SHEET_ID: 'x' });
    var miss = cfgMissing_();
    ok('سنجش تنظیمات کلید خالی را نام می‌برد و اختیاری‌ها را نه', miss.indexOf('TG_OWNER_CHAT') > -1 && miss.indexOf('TG_SHEET_ID') < 0 && miss.indexOf('RECEPTION_USER') < 0);
  } catch (e) { fail++; out.push('❌ خطا: ' + e); }
  TG_DRY = was; TG_CFG_ = wasC; TG_MEM = {}; TG_OUTBOX = [];
  Logger.log('تنظیمات خصوصی: ' + pass + ' قبول، ' + fail + ' مردود\n' + out.join('\n'));
  return { pass: pass, fail: fail, out: out };
}
try { if (TG_SUITES.every(function (s) { return s[1] !== 'cfgTests'; })) TG_SUITES.splice(TG_SUITES.length - 1, 0, ['تنظیمات خصوصی (v170.8، v170.9)', 'cfgTests']); } catch (eCf) {}
