/**
 * ⚙️ پیکربندی درگاه پرداخت NikPal (Backend-only)
 * ============================================================================
 * این فایل **فقط در سرور** ایمپورت می‌شود. هیچ مقداری از آن (به‌ویژه
 * `NIKPAL_API_KEY`) نباید از طریق API، لاگ یا باندل فرانت‌اند در معرض مرورگر
 * قرار بگیرد.
 *
 * مستندات رسمی:
 *  - Production: https://api.nikpal.ir
 *  - Local dev : http://localhost:3000 (قابل تغییر با NIKPAL_BASE_URL)
 *  - Auth      : Authorization: Bearer <NIKPAL_API_KEY>
 *
 * اولویت `NIKPAL_BASE_URL` از `NIKPAL_SANDBOX` بالاتر است: اگر آدرسی صراحتاً
 * در `.env` داده شده باشد، همان در هر دو محیط استفاده می‌شود (مطابق مستندات:
 * «configurable via .env»).
 */

// `loadEnv` هم `.env` را می‌خواند و هم اسرار `*_FILE` داکر را resolve می‌کند.
// بنابراین NIKPAL_API_KEY_FILE نیز بدون تغییر اضافی پشتیبانی می‌شود.
import './loadEnv';

const PRODUCTION_BASE_URL = 'https://api.nikpal.ir';
const LOCAL_DEV_BASE_URL = 'http://localhost:3000';
const DEFAULT_BACKEND_URL = 'http://localhost:5000';
const DEFAULT_FRONTEND_URL = 'http://localhost:4200';

/** حذف slashهای انتهایی — جلوگیری از `//api/v1/payments` */
function normalizeBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

function firstNonEmpty(...values: (string | undefined)[]): string | undefined {
  return values.find((value) => typeof value === 'string' && value.trim().length > 0)?.trim();
}

const isSandbox = process.env.NIKPAL_SANDBOX === 'true';
const frontendUrl = normalizeBaseUrl(
  firstNonEmpty(process.env.FRONTEND_URL, process.env.CLIENT_URL) || DEFAULT_FRONTEND_URL,
);
const backendUrl = normalizeBaseUrl(
  firstNonEmpty(process.env.BACKEND_URL, process.env.API_URL) || DEFAULT_BACKEND_URL,
);
const apiKey = firstNonEmpty(process.env.NIKPAL_API_KEY) || '';

/**
 * آدرس پایه API:
 *  1. `NIKPAL_BASE_URL` (صریح، همیشه مقدم است)
 *  2. `NIKPAL_SANDBOX=true` → سرور توسعه localhost:3000
 *  3. پیش‌فرض production مستندات → https://api.nikpal.ir
 *
 * ⚠️ اگر زیرساخت deployment هنوز زیردامنه `api.nikpal.ir` را نساخته، کافیست
 * `NIKPAL_BASE_URL` را روی آدرس سرویس دهید؛ نیازی به تغییر کد نیست.
 */
const baseUrl = normalizeBaseUrl(
  firstNonEmpty(process.env.NIKPAL_BASE_URL) ||
    (isSandbox ? LOCAL_DEV_BASE_URL : PRODUCTION_BASE_URL),
);

export const nikpalConfig = {
  /** 🔒 کلید API پذیرنده — فقط سرور؛ هرگز به فرانت‌اند ارسال نمی‌شود */
  apiKey,
  baseUrl,
  /** GET /api/v1/payments/callback — آدرسی که هنگام Create Payment اعلام می‌شود */
  callbackUrl:
    firstNonEmpty(process.env.NIKPAL_CALLBACK_URL) ||
    `${backendUrl}/api/v1/payments/callback`,
  backendUrl,
  frontendUrl,
  /**
   * صفحه‌ی واحد نتیجه‌ی تراکنش (مستندات: /payment/result?status=...&refId=...).
   * با FRONTEND_PAYMENT_RESULT_URL قابل override است.
   */
  frontendResultUrl:
    firstNonEmpty(process.env.FRONTEND_PAYMENT_RESULT_URL) ||
    `${frontendUrl}/payment/result`,
  /** صفحات قدیمی — نگهداری شده برای لینک‌های از پیش صادرشده / override */
  frontendSuccessUrl:
    firstNonEmpty(process.env.FRONTEND_PAYMENT_SUCCESS_URL) ||
    `${frontendUrl}/payment/success`,
  frontendFailureUrl:
    firstNonEmpty(process.env.FRONTEND_PAYMENT_FAILURE_URL) ||
    `${frontendUrl}/payment/failure`,
  /** بدون کلید API، درگاه غیرفعال می‌شود (Graceful Degradation) */
  isPaymentEnabled: apiKey.length > 0,
  isSandbox,
  timeout: 15000,
  maxRetries: 2,
};

export default nikpalConfig;
