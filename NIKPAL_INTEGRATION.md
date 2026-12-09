# NikPal Payment Gateway — تحلیل و پیادهسازی

> اجرای درخواست «بررسی کدبیس ← پیادهسازی/اصلاح درگاه NikPal منطبق بر مستندات رسمی».
> تاریخ: 2026-12-09 · شاخه: `arena/3adf781f-money`

---

## ۱. فاز اول: کشف ساختار پروژه (قبل از هر تغییری)

| بخش | مسیر | وضعیت قبل از تغییر |
| --- | --- | --- |
| کانفیگ درگاه | `backend/src/config/nikpal.ts` | آدرس production اشتباه (`https://nikpal.ir` بهجای `https://api.nikpal.ir`)؛ `NIKPAL_BASE_URL` در حالت sandbox نادیده گرفته میشد؛ در `.env.example` تعریف نشده بود |
| سرویس درگاه | `backend/src/services/nikpal.service.ts` | درست کار میکرد ولی `sandbox` اضافی در body مینوشت (در API رسمی وجود ندارد و سمت NikPal خوانده نمیشد)، نگاشت/لاگ کدهای خطا ناقص بود، تایپها ناقص بودند |
| کنترلر | `backend/src/controllers/paymentController.ts` | محاسبه مبلغ سمت سرور ✅، verify ✅، ولی ریدایرکت فقط `paymentId` داشت (بدون `status/refId/orderId`) و نهاییسازی در برابر اجرای همزمان اتمیک نبود |
| روتها | `backend/src/routes/paymentRoutes.ts` | `GET/POST /api/v1/payments/callback` بدون احراز هویت ✅ |
| مدل | `backend/src/models/Payment.ts` | `gatewayAuthority`, `gatewayRefId`, `verifiedAt`, `verifyAttemptCount` ✅ |
| کیف پول | `walletController.topupWallet` + `finalizeGatewayPayment` | شارژ کیف پول همان جریان verify را استفاده میکند ✅ |
| تطبیق | `backend/src/jobs/reconciliationJob.ts` | استعلام PENDING/FAILED هر ۵ دقیقه ✅ |
| فرانتاند | `checkout`, `payment-success`, `payment-failure`, `core/services/payment.service.ts` | ریدایرکت با `window.location.href` ✅؛ **صفحه `/payment/result` وجود نداشت**؛ RefId نمایش داده نمیشد |
| سرور درگاه | `nikpal/backend/src/modules/payment/public-payment.*` | منبع حقیقت قرارداد API: `POST /api/v1/payments`، `POST /:id/verify`، `GET /:id`، ریدایرکت 303 با `paymentId/orderId/status/refId` |

### علتهای شکست قبلی که پیدا شد
1. آدرس پایه با مستندات همخوان نبود و `NIKPAL_BASE_URL` در محیط dev اعمال نمیشد → تنظیم `.env` بیتأثیر بود.
2. فیلد `sandbox` در بدنه Create ارسال میشد، درحالیکه `public-payment.controller` فقط `amount/orderId/callbackUrl` را میخواند؛ یعنی این «فیکس» قبلی عملاً هیچ اثری روی انتخاب درگاه آزمایشی نداشت.
3. نبود صفحه نتیجه فرانتاند و نبود اطلاعات تراکنش در URL بازگشت.
4. امکان پردازش دوباره در صورت callback تکراری/همزمان (ثبتنام و واریز سهم مدرس دوبار).

---

## ۲. قرارداد رسمی پیادهمشده

| گام | درخواست | توضیح |
| --- | --- | --- |
| A | `POST {BASE}/api/v1/payments` | هدر `Authorization: Bearer <NIKPAL_API_KEY>` + `Content-Type: application/json`؛ بدنه دقیقاً `{ amount, orderId, callbackUrl }` |
| B | ریدایرکت 303 مرورگر | `.../callback?paymentId=...&orderId=...&status=PAID\|FAILED\|CANCELED&refId=...` |
| C | `POST {BASE}/api/v1/payments/:paymentId/verify` | **بدون body**؛ تنها مدرک نهایی پرداخت |
| D | `GET {BASE}/api/v1/payments/:paymentId` | استعلام/بازیابی |

- `BASE` پیشفرض: `https://api.nikpal.ir` · محیط local: `http://localhost:3000` (یا `NIKPAL_BASE_URL`).
- کلید API فقط در `process.env` بکاند (و `NIKPAL_API_KEY_FILE` برای داکر)؛ هرگز به مرورگر فرستاده نمیشود.
- مبلغ داخلی = **تومان**؛ مبلغ درگاه = **ریال**؛ تبدیل فقط در `nikpal.service.ts` با `tomanToRial` انجام میشود. مبلغ کلاینت مطلقاً خوانده نمیشود.

---

## ۳. تغییرات اعمالشده

### بکاند
- `src/config/nikpal.ts`: بازنویسی کامل — آدرس پایه مطابق مستندات، اولویت `NIKPAL_BASE_URL` بر `NIKPAL_SANDBOX`، ساخت `callbackUrl` از `BACKEND_URL`، صفحات فرانتاند از `FRONTEND_URL`، بارگذاری اسرار `*_FILE`.
- `.env.example`: اضافهشدن `NIKPAL_BASE_URL`, `FRONTEND_PAYMENT_RESULT_URL`, توضیحات امنیتی `_FILE` و دستور توسعه محلی.
- `src/services/nikpal.service.ts`: تایپهای کامل درخواست/پاسخ/پاکت خطا، بدنه دقیقاً ۳ فیلد، Verify بدون body، نگاشت کدها (`INVALID_AMOUNT`, `UNAUTHENTICATED`, `PAYMENT_CREATE_FAILED`, `PAYMENT_NOT_FOUND`, ...)، لاگ ساختاریافته بدون نشت کلید، اعتبارسنجی `paymentUrl` (فقط http/https)، retry با backoff، حذف فیلد بیتأثیر `sandbox`.
- `src/controllers/paymentController.ts`:
  - هندلر callback بازنویسی شد: لاگ `orderId` مشکوک، ریدایرکت واحد به `/payment/result?status=...&refId=...&orderId=...&paymentId=...&amount=...` با `URLSearchParams`، حفظ تمام مسیرهای خطای موقت/قطعی.
  - `finalizeGatewayPayment`: **claim اتمیک** با `findOneAndUpdate({ status: PENDING|FAILED })` داخل تراکنش → جلوگیری از ثبتنام/واریز/کوپن/اعلان تکراری.
  - لاگ کد خطا در `NIKPAL_REQUEST_FAILED` و ارسال `{ errors: { code } }` به کلاینت.
  - رد صریح روش قدیمی `zarinpal` (در کنترلر و validator).
- تست جدید: `src/__tests__/nikpal.service.test.ts` — ۱۲ تست بدون شبکه برای کانفیگ، هدرها، بدنه، تبدیل واحد، Verify بدون body، استعلام، نگاشت خطا و غیرفعالبودن بدون کلید. ✅ همگی پاس شدند.

### فرانتاند (Angular 20)
- کامپوننت جدید `features/payment/payment-result/`: نمایش وضعیت، **شناسه پیگیری (RefId)** با دکمه کپی، شماره سفارش، مبلغ، تاریخ، دورهها، پیام اختصاصی هر کد خطا و دکمه «مشاهده دورههای من / داشبورد / تاریخچه تراکنشها». وضعیت قطعی را از API سرور میخواند، نه فقط query.
- روت `/payment/result` در `app.routes.ts` + `RenderMode.Client` برای `payment/**` در `app.routes.server.ts`.
- صفحه قدیمی `/payment/success` حالا RefId را هم از query و هم از جزئیات سرور نشان میدهد.
- `checkout`: اعتبارسنجی `gatewayUrl` (فقط http/https) قبل از `window.location.href`.

---

## ۴. راهاندازی محلی

```bash
# 1) سرور درگاه NikPal (همان پوشه nikpal/backend ریپو)
cd nikpal/backend && npm start            # http://localhost:3000

# 2) بکاند
cd backend
cp .env.example .env
#   NIKPAL_API_KEY=<کلید پذیرنده>        ← فقط اینجا
#   NIKPAL_BASE_URL=http://localhost:3000  (یا NIKPAL_SANDBOX=true)
#   NIKPAL_CALLBACK_URL=http://localhost:5000/api/v1/payments/callback
#   FRONTEND_URL=http://localhost:4200
#   BACKEND_URL=http://localhost:5000
npm ci --legacy-peer-deps && npm run dev

# 3) فرانتاند
cd frontend && npm ci --legacy-peer-deps && npm start
```

برای production کافیست `NIKPAL_API_KEY` و `NIKPAL_CALLBACK_URL` و `FRONTEND_URL` واقعی تنظیم شوند؛
اگر زیرساخت DNS زیردامنه `api.nikpal.ir` را نساخته، `NIKPAL_BASE_URL` را روی آدرس سرویس درگاه بگذارید
(نیازی به تغییر کد نیست).

## ۵. بررسیها
- `backend: npx tsc --noEmit` ✅
- `backend: npx jest src/__tests__/nikpal.service.test.ts --runInBand` ✅ (12/12)
- `frontend: npx ng build --configuration development` ✅
- تستهای قدیمی مبتنی بر `mongodb-memory-server` در این محیط به باینری `mongod` نیاز دارند و اجرا نشدند
  (محدودیت دسترسی به `fastdl.mongodb.org` در sandbox)؛ تغییرات کنترلر با همان قراردادهای تست قبلی سازگار نگه داشته شدهاند.
