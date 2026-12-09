/**
 * 🔌 NikPal Payment Gateway — Server-to-Server adapter
 * ============================================================================
 * مستندات رسمی (همان قراردادی که این سرویس پیاده می‌کند):
 *
 *   POST   /api/v1/payments                     → ایجاد پرداخت
 *   POST   /api/v1/payments/:paymentId/verify  → تأیید نهایی (بدون body)
 *   GET    /api/v1/payments/:paymentId         → استعلام وضعیت
 *   GET    /api/v1/payments/:paymentId/redirect→ ریدایرکت مرورگر به درگاه
 *
 *   Headers: Authorization: Bearer <NIKPAL_API_KEY>
 *            Content-Type : application/json   (فقط برای درخواست‌های POST)
 *
 * قواعد غیرقابل مذاکره:
 *  - کلید API فقط در `config/nikpal.ts` خوانده می‌شود و هرگز لاگ/پاسخ نمی‌شود.
 *  - مبلغ ارسالی به درگاه به **ریال** است؛ مبلغ داخلی سیستم **تومان** است و
 *    تبدیل فقط همین‌جا (مرز درگاه) انجام می‌شود — `utils/currency.ts`.
 *  - پاسخ callback/browser مدرک نهایی نیست؛ حتماً Verify فراخوانی می‌شود.
 *  - خطاها با کد درگاه + HTTP status + عملیات لاگ می‌شوند (بدون اطلاعات حساس).
 */

import { nikpalConfig } from '../config/nikpal';
import { tomanToRial } from '../utils/currency';

// ==================== Types / Contracts ====================

/** بدنه‌ی سیمی (wire) درخواست Create — مبلغ به ریال (IRR) */
export interface NikpalCreatePaymentRequest {
  amount: number;
  orderId: string;
  callbackUrl: string;
}

/** ورودی لایه‌ی اپلیکیشن — مبلغ به تومان (واحد داخلی دیتابیس) */
export interface NikpalCreatePaymentInput {
  amountToman: number;
  orderId: string;
  callbackUrl: string;
}

/** وضعیت‌های مستندشده + سایر مقادیر احتمالی درگاه */
export type NikpalPaymentStatus =
  | 'PAID'
  | 'FAILED'
  | 'CANCELED'
  | 'PENDING'
  | 'VERIFIED'
  | (string & {});

export interface NikpalCreatePaymentResponse {
  paymentId: string;
  orderId: string;
  paymentUrl: string;
}

export interface NikpalVerifyPaymentResponse {
  paymentId: string;
  orderId: string;
  status: NikpalPaymentStatus;
  /** مبلغ تأییدشده به ریال */
  amount: number;
  referenceId?: string;
}

export interface NikpalPaymentStatusResponse {
  paymentId: string;
  orderId: string;
  amount: number;
  status: NikpalPaymentStatus;
  referenceId?: string;
  createdAt: string;
  paidAt?: string;
}

/** پاکت استاندارد پاسخ‌های NikPal: { success, message, data, errors } */
export interface NikpalEnvelope<T> {
  success: boolean;
  message?: string;
  data?: T;
  /** برخی مسیرها کد خطا را در بدنه‌ی اصلی می‌گذارند */
  code?: string;
  /** برخی مسیرها از `error` استفاده می‌کنند */
  error?: { code?: string; message?: string } | string;
  /** مستندات رسمی: `{ errors: { code: 'INVALID_AMOUNT', ... } }` */
  errors?: { code?: string; message?: string } | { code?: string; message?: string }[];
}

/** کدهای خطای مستندشده/رایج درگاه */
export const NIKPAL_ERROR_CODES = {
  INVALID_AMOUNT: 'مبلغ پرداخت نامعتبر است',
  INVALID_ORDER_ID: 'شناسه سفارش الزامی است',
  INVALID_CALLBACK_URL: 'آدرس بازگشت نامعتبر است',
  INVALID_PAYMENT_ID: 'شناسه پرداخت الزامی است',
  UNAUTHENTICATED: 'کلید API پذیرنده معتبر نیست یا ارسال نشده است',
  PAYMENT_CREATE_FAILED: 'ایجاد درخواست پرداخت در درگاه ناموفق بود',
  PAYMENT_NOT_FOUND: 'تراکنش در درگاه یافت نشد',
  MERCHANT_INACTIVE: 'پذیرنده فعال نیست',
  NO_DEFAULT_GATEWAY: 'درگاه پیش‌فرضی برای پذیرنده تنظیم نشده است',
  NO_AVAILABLE_GATEWAY: 'درگاه فعالی در دسترس نیست',
  INVALID_RESPONSE: 'پاسخ نامعتبر از درگاه پرداخت',
  NETWORK_ERROR: 'خطای ارتباط با درگاه پرداخت',
  PAYMENT_DISABLED: 'سرویس پرداخت غیرفعال است',
  TIMEOUT: 'مهلت ارتباط با درگاه پرداخت به پایان رسید',
} as const;

export type NikpalErrorCode = keyof typeof NIKPAL_ERROR_CODES | (string & {});

/** پیام قابل فهم برای لاگ/پشتیبانی؛ پیام خود درگاه در اولویت است */
export function describeNikpalErrorCode(code?: string): string | undefined {
  if (!code) return undefined;
  return (NIKPAL_ERROR_CODES as Record<string, string>)[code];
}

// ==================== Custom Error Class ====================
export class NikpalError extends Error {
  constructor(
    message: string,
    public statusCode: number,
    public errorCode?: NikpalErrorCode,
    public operation?: string,
  ) {
    super(message);
    this.name = 'NikpalError';
  }
}

// ==================== Constants ====================
const MAX_NETWORK_RETRIES = nikpalConfig.maxRetries; // 2
const NETWORK_RETRY_DELAY_MS = 2000;

const NETWORK_ERROR_CODES = [
  'ECONNREFUSED',
  'ETIMEDOUT',
  'ECONNRESET',
  'ECONNABORTED',
  'ENOTFOUND',
  'EAI_AGAIN',
];

// ==================== Logging helpers ====================

/**
 * لاگ ساخت‌یافته و امن: فقط مسیر نسبی، متد، کد خطا و وضعیت HTTP.
 * هرگز `apiKey`، هدر Authorization یا بدنه‌ی کامل پاسخ لاگ نمی‌شود.
 */
function logGatewayError(
  operation: string,
  detail: {
    httpStatus?: number;
    code?: string;
    message: string;
    attempt?: number;
    path?: string;
  },
): void {
  const mapped = describeNikpalErrorCode(detail.code);
  console.error(
    `[NIKPAL] ERROR op=${operation}` +
      ` path=${detail.path ?? '-'}` +
      ` httpStatus=${detail.httpStatus ?? '-'}` +
      ` code=${detail.code ?? '-'}` +
      (mapped ? ` codeMeaning=${mapped}` : '') +
      ` attempt=${detail.attempt ?? '-'}` +
      ` message=${detail.message}`,
  );
}

function logGatewaySuccess(operation: string, detail: Record<string, string | number | undefined>): void {
  const parts = Object.entries(detail)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}=${value}`)
    .join(' | ');
  console.log(`[NIKPAL] ${operation} | ${parts} | ${new Date().toISOString()}`);
}

// ==================== Retry Logic ====================

function isNetworkError(error: unknown): boolean {
  if (error instanceof Error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code && NETWORK_ERROR_CODES.includes(code)) return true;
    if (error.name === 'AbortError' || error.name === 'TimeoutError') return true;
    if (error.message?.includes('fetch failed')) return true;
  }
  return false;
}

function isServerError(statusCode: number): boolean {
  return statusCode >= 500 && statusCode < 600;
}

function isClientError(statusCode: number): boolean {
  return statusCode >= 400 && statusCode < 500;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** استخراج علت ریشه‌ای خطای شبکه از زنجیره‌ی error.cause */
function describeNetworkCause(error: unknown): string {
  const parts: string[] = [];
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current instanceof Error && !seen.has(current)) {
    seen.add(current);
    const code = (current as NodeJS.ErrnoException).code;
    if (code) {
      parts.push(code);
    } else if (current.message && current.message !== 'fetch failed') {
      parts.push(current.message);
    }
    current = (current as { cause?: unknown }).cause;
  }
  return parts.length > 0 ? parts.join(' ← ') : 'خطای ناشناخته شبکه';
}

/** نرمال‌سازی شکل‌های مختلف `error` / `errors` در پاسخ‌های NikPal */
function errorDetails(
  response: NikpalEnvelope<unknown> | null,
): { message?: string; code?: string } {
  if (!response) return {};

  const errorObject =
    typeof response.error === 'object' && response.error !== null
      ? response.error
      : undefined;
  const errorsObject = Array.isArray(response.errors)
    ? response.errors[0]
    : response.errors;

  const message =
    response.message ||
    errorObject?.message ||
    errorsObject?.message ||
    (typeof response.error === 'string' ? response.error : undefined);

  const code =
    response.code || errorObject?.code || errorsObject?.code || undefined;

  return { message, code };
}

/**
 * استخراج پیام/کد خطا. وقتی درگاه کدی نفرستاده (مثل ۴۰۱ خام middleware)،
 * کد از روی HTTP status و نوع عملیات حدس زده می‌شود تا لاگ‌ها همیشه معنی‌دار باشند.
 */
function extractError(
  response: NikpalEnvelope<unknown> | null,
  httpStatus: number,
  operation: string,
): { message: string; code: string } {
  const { message, code } = errorDetails(response);

  let resolvedCode = code;
  if (!resolvedCode) {
    if (httpStatus === 401 || httpStatus === 403) resolvedCode = 'UNAUTHENTICATED';
    else if (httpStatus === 404) resolvedCode = 'PAYMENT_NOT_FOUND';
    else if (httpStatus === 422) resolvedCode = 'INVALID_AMOUNT';
    else if (httpStatus >= 500) resolvedCode = 'PAYMENT_CREATE_FAILED';
    else if (operation === 'CREATE_PAYMENT') resolvedCode = 'PAYMENT_CREATE_FAILED';
  }

  const mapped = describeNikpalErrorCode(resolvedCode);
  return {
    message: message || mapped || `خطای سرور پرداخت (${httpStatus})`,
    code: resolvedCode || 'UNKNOWN_GATEWAY_ERROR',
  };
}

/** بررسی اینکه URL لینک درگاه واقعاً http/https باشد (جلوگیری از ریدایرکت مخرب) */
function isSafeHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

// ==================== HTTP transport ====================

interface NikpalRequestOptions {
  method: 'GET' | 'POST';
  /** فقط برای POST /payments — Verify طبق مستندات body ندارد */
  body?: NikpalCreatePaymentRequest;
  operation: string;
}

async function nikpalRequest<T>(
  path: string,
  options: NikpalRequestOptions,
): Promise<NikpalEnvelope<T>> {
  if (!nikpalConfig.isPaymentEnabled || !nikpalConfig.apiKey) {
    const error = new NikpalError(
      NIKPAL_ERROR_CODES.PAYMENT_DISABLED,
      503,
      'PAYMENT_DISABLED',
      options.operation,
    );
    logGatewayError(options.operation, {
      message: error.message,
      code: error.errorCode,
      httpStatus: 503,
      path,
    });
    throw error;
  }

  const endpoint = `${nikpalConfig.baseUrl}${path}`;
  let lastError: unknown;

  for (let attempt = 0; attempt <= MAX_NETWORK_RETRIES; attempt++) {
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      const controller = new AbortController();
      timeoutId = setTimeout(() => controller.abort(), nikpalConfig.timeout);

      const response = await fetch(endpoint, {
        method: options.method,
        headers: {
          Authorization: `Bearer ${nikpalConfig.apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        // مستندات: Verify هیچ bodyای ندارد → undefined باقی می‌ماند
        body: options.body ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });

      clearTimeout(timeoutId);
      timeoutId = undefined;

      const httpStatus = response.status;
      let payload: NikpalEnvelope<T> | null = null;
      try {
        payload = (await response.json()) as NikpalEnvelope<T>;
      } catch {
        payload = null;
      }

      if (response.ok && payload?.success === true) {
        if (attempt > 0) {
          logGatewaySuccess('REQUEST_RECOVERED', {
            operation: options.operation,
            attempt: attempt + 1,
          });
        }
        return payload;
      }

      const { message, code } = extractError(payload, httpStatus, options.operation);
      logGatewayError(options.operation, {
        httpStatus,
        code,
        message,
        attempt: attempt + 1,
        path,
      });

      // خطای کلاینت (۴xx) → پاسخ قطعی درگاه، بدون retry
      if (isClientError(httpStatus)) {
        throw new NikpalError(message, httpStatus, code, options.operation);
      }

      // خطای سرور (۵xx) → retry توسط catch با backoff انجام میشود
      if (isServerError(httpStatus)) {
        throw new NikpalError(message, httpStatus, code, options.operation);
      }

      // ۲xx ولی بدون success:true → پاسخ نامعتبر، بدون retry
      throw new NikpalError(
        message,
        httpStatus || 500,
        code || 'INVALID_RESPONSE',
        options.operation,
      );
    } catch (error) {
      lastError = error;
      if (timeoutId) clearTimeout(timeoutId);

      if (error instanceof NikpalError) {
        // فقط خطاهای سروری retry میشوند؛ ۴xx و پاسخهای نامعتبر قطعیاند
        if (isServerError(error.statusCode) && attempt < MAX_NETWORK_RETRIES) {
          const delay = NETWORK_RETRY_DELAY_MS * Math.pow(2, attempt);
          console.warn(
            `[NIKPAL] RETRY op=${options.operation} httpStatus=${error.statusCode} code=${error.errorCode ?? '-'} attempt=${attempt + 1}/${MAX_NETWORK_RETRIES + 1} delayMs=${delay}`,
          );
          await sleep(delay);
          continue;
        }
        throw error;
      }

      if (isNetworkError(error) && attempt < MAX_NETWORK_RETRIES) {
        const delay = NETWORK_RETRY_DELAY_MS * Math.pow(2, attempt);
        console.warn(
          `[NIKPAL] RETRY op=${options.operation} reason=${describeNetworkCause(error)} attempt=${attempt + 1}/${MAX_NETWORK_RETRIES + 1} delayMs=${delay}`,
        );
        await sleep(delay);
        continue;
      }

      break;
    }
  }

  if (lastError instanceof NikpalError) {
    throw lastError;
  }

  const timedOut =
    lastError instanceof Error &&
    (lastError.name === 'AbortError' || lastError.name === 'TimeoutError');
  const message = timedOut
    ? NIKPAL_ERROR_CODES.TIMEOUT
    : `خطای ارتباط با درگاه پرداخت: ${describeNetworkCause(lastError)}`;
  const code = timedOut ? 'TIMEOUT' : 'NETWORK_ERROR';
  logGatewayError(options.operation, { message, code, path });
  throw new NikpalError(message, 500, code, options.operation);
}

// ==================== NikPal API methods ====================

function assertPaymentId(paymentId: string, operation: string): string {
  const value = typeof paymentId === 'string' ? paymentId.trim() : '';
  if (!value) {
    throw new NikpalError(
      NIKPAL_ERROR_CODES.INVALID_PAYMENT_ID,
      422,
      'INVALID_PAYMENT_ID',
      operation,
    );
  }
  return value;
}

class NikpalService {
  /**
   * 🔹 Step A — ایجاد پرداخت (Server-to-Server)
   * POST /api/v1/payments  → 201 { success, data: { paymentId, orderId, paymentUrl } }
   *
   * 💱 `amountToman` (واحد داخلی) ← `amount` به ریال (قرارداد NikPal).
   *    بدنه دقیقاً همان سه فیلد مستندات است؛ هیچ فیلد اضافه‌ای ارسال نمی‌شود.
   */
  async createPayment(params: NikpalCreatePaymentInput): Promise<NikpalCreatePaymentResponse> {
    if (!Number.isInteger(params.amountToman) || params.amountToman <= 0) {
      throw new NikpalError(
        NIKPAL_ERROR_CODES.INVALID_AMOUNT,
        422,
        'INVALID_AMOUNT',
        'CREATE_PAYMENT',
      );
    }
    if (!params.orderId || !params.orderId.trim()) {
      throw new NikpalError(
        NIKPAL_ERROR_CODES.INVALID_ORDER_ID,
        422,
        'INVALID_ORDER_ID',
        'CREATE_PAYMENT',
      );
    }
    if (!isSafeHttpUrl(params.callbackUrl)) {
      throw new NikpalError(
        NIKPAL_ERROR_CODES.INVALID_CALLBACK_URL,
        422,
        'INVALID_CALLBACK_URL',
        'CREATE_PAYMENT',
      );
    }

    const amountRial = tomanToRial(params.amountToman);
    const requestBody: NikpalCreatePaymentRequest = {
      amount: amountRial,
      orderId: params.orderId.trim(),
      callbackUrl: params.callbackUrl.trim(),
    };

    const response = await nikpalRequest<NikpalCreatePaymentResponse>(
      '/api/v1/payments',
      { method: 'POST', body: requestBody, operation: 'CREATE_PAYMENT' },
    );

    const data = response.data;
    if (!data?.paymentId || !data?.paymentUrl || !isSafeHttpUrl(data.paymentUrl)) {
      logGatewayError('CREATE_PAYMENT', {
        message: NIKPAL_ERROR_CODES.INVALID_RESPONSE,
        code: 'INVALID_RESPONSE',
        httpStatus: 201,
        path: '/api/v1/payments',
      });
      throw new NikpalError(
        NIKPAL_ERROR_CODES.INVALID_RESPONSE,
        502,
        'INVALID_RESPONSE',
        'CREATE_PAYMENT',
      );
    }

    logGatewaySuccess('CREATE_PAYMENT_OK', {
      paymentId: data.paymentId,
      orderId: data.orderId,
      amountToman: params.amountToman,
      amountRial,
    });

    return {
      paymentId: data.paymentId,
      orderId: data.orderId,
      paymentUrl: data.paymentUrl,
    };
  }

  /**
   * 🔹 Step C — تأیید نهایی (CRITICAL، Server-to-Server، بدون body)
   * POST /api/v1/payments/:paymentId/verify
   */
  async verifyPayment(paymentId: string): Promise<NikpalVerifyPaymentResponse> {
    const id = assertPaymentId(paymentId, 'VERIFY_PAYMENT');
    const response = await nikpalRequest<NikpalVerifyPaymentResponse>(
      `/api/v1/payments/${encodeURIComponent(id)}/verify`,
      { method: 'POST', operation: 'VERIFY_PAYMENT' },
    );

    const data = response.data;
    if (!data?.paymentId || !data?.status || typeof data.amount !== 'number') {
      logGatewayError('VERIFY_PAYMENT', {
        message: NIKPAL_ERROR_CODES.INVALID_RESPONSE,
        code: 'INVALID_RESPONSE',
        httpStatus: 200,
      });
      throw new NikpalError(
        NIKPAL_ERROR_CODES.INVALID_RESPONSE,
        502,
        'INVALID_RESPONSE',
        'VERIFY_PAYMENT',
      );
    }

    logGatewaySuccess('VERIFY_PAYMENT_OK', {
      paymentId: data.paymentId,
      orderId: data.orderId,
      status: data.status,
      amountRial: data.amount,
      referenceId: data.referenceId,
    });

    return {
      paymentId: data.paymentId,
      orderId: data.orderId,
      status: data.status,
      amount: data.amount,
      referenceId: data.referenceId,
    };
  }

  /**
   * 🔹 Step D — استعلام وضعیت (Fallback / Inquiry)
   * GET /api/v1/payments/:paymentId
   */
  async getPaymentStatus(paymentId: string): Promise<NikpalPaymentStatusResponse> {
    const id = assertPaymentId(paymentId, 'PAYMENT_STATUS');
    const response = await nikpalRequest<NikpalPaymentStatusResponse>(
      `/api/v1/payments/${encodeURIComponent(id)}`,
      { method: 'GET', operation: 'PAYMENT_STATUS' },
    );

    const data = response.data;
    if (!data?.paymentId || !data?.status) {
      logGatewayError('PAYMENT_STATUS', {
        message: NIKPAL_ERROR_CODES.INVALID_RESPONSE,
        code: 'INVALID_RESPONSE',
        httpStatus: 200,
      });
      throw new NikpalError(
        NIKPAL_ERROR_CODES.INVALID_RESPONSE,
        502,
        'INVALID_RESPONSE',
        'PAYMENT_STATUS',
      );
    }

    return data;
  }

  /**
   * 🔹 Helper — ساخت لینک ریدایرکت وقتی paymentId از قبل ذخیره شده
   * (مسیر concurrent-payment guard؛ اصل لینک همیشه از پاسخ Create می‌آید)
   */
  getPaymentUrl(paymentId: string): string {
    return `${nikpalConfig.baseUrl}/api/v1/payments/${encodeURIComponent(paymentId)}/redirect`;
  }
}

export const nikpalService = new NikpalService();
export default nikpalService;
