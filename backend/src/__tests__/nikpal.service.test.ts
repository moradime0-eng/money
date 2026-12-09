/// <reference types="jest" />
/**
 * 🧪 قرارداد رسمی NikPal — تست بدون شبکه (fetch ماک شده)
 *
 * پوشش:
 *  - پیکربندی: آدرس پایه production/local + اولویت NIKPAL_BASE_URL
 *  - Create: هدر Bearer، بدنه دقیقاً { amount, orderId, callbackUrl }، تبدیل تومان→ریال
 *  - Verify: POST بدون body
 *  - Status: GET با Bearer
 *  - نگاشت کدهای خطا: INVALID_AMOUNT / UNAUTHENTICATED / PAYMENT_CREATE_FAILED
 */

const ORIGINAL_ENV = { ...process.env };

function loadConfig() {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return require('../config/nikpal').nikpalConfig as {
    apiKey: string;
    baseUrl: string;
    callbackUrl: string;
    frontendResultUrl: string;
    isPaymentEnabled: boolean;
    isSandbox: boolean;
  };
}

function loadService() {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const service = require('../services/nikpal.service');
  return service as typeof import('../services/nikpal.service');
}

function jsonResponse(status: number, body: unknown): { ok: boolean; status: number; json: () => Promise<unknown> } {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

describe('NikPal configuration', () => {
  beforeEach(() => {
    jest.resetModules();
    process.env = { ...ORIGINAL_ENV };
    delete process.env.NIKPAL_BASE_URL;
    delete process.env.NIKPAL_SANDBOX;
    process.env.NIKPAL_API_KEY = 'test-key';
  });

  afterAll(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it('defaults to the documented production base URL', () => {
    expect(loadConfig().baseUrl).toBe('https://api.nikpal.ir');
  });

  it('uses localhost:3000 in sandbox mode', () => {
    process.env.NIKPAL_SANDBOX = 'true';
    expect(loadConfig().baseUrl).toBe('http://localhost:3000');
  });

  it('lets NIKPAL_BASE_URL override both defaults', () => {
    process.env.NIKPAL_SANDBOX = 'true';
    process.env.NIKPAL_BASE_URL = 'http://nikpal.test:8080/';
    const config = loadConfig();
    expect(config.baseUrl).toBe('http://nikpal.test:8080');
    expect(config.callbackUrl).toContain('/api/v1/payments/callback');
    expect(config.frontendResultUrl).toContain('/payment/result');
  });

  it('keeps the API key server-side and disables payments without it', () => {
    expect(loadConfig().apiKey).toBe('test-key');
    delete process.env.NIKPAL_API_KEY;
    jest.resetModules(); // config در زمان import محاسبه میشود → ماژول تازه لازم است
    expect(loadConfig().isPaymentEnabled).toBe(false);
  });
});

describe('NikPal service — official API contract', () => {
  let fetchMock: jest.Mock;
  let nikpal: ReturnType<typeof loadService>;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...ORIGINAL_ENV };
    process.env.NIKPAL_API_KEY = 'server-only-key';
    process.env.NIKPAL_BASE_URL = 'http://localhost:3000';
    process.env.NIKPAL_CALLBACK_URL = 'http://localhost:5000/api/v1/payments/callback';

    fetchMock = jest.fn();
    (global as any).fetch = fetchMock;
    nikpal = loadService();
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it('POST /api/v1/payments with Bearer token and the exact documented body', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(201, {
        success: true,
        message: 'درخواست پرداخت ایجاد شد.',
        data: {
          paymentId: 'TXN-10025',
          orderId: 'ORD-10025',
          paymentUrl: 'http://localhost:3000/api/v1/payments/TXN-10025/redirect',
        },
      }),
    );

    const result = await nikpal.nikpalService.createPayment({
      amountToman: 50000,
      orderId: 'ORD-10025',
      callbackUrl: 'http://localhost:5000/api/v1/payments/callback',
    });

    expect(result.paymentId).toBe('TXN-10025');
    expect(result.paymentUrl).toContain('/redirect');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/api/v1/payments');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer server-only-key');
    expect(init.headers['Content-Type']).toBe('application/json');
    // مبلغ داخلی تومان → ریال، و هیچ فیلد اضافهای به درگاه ارسال نمیشود
    expect(JSON.parse(init.body)).toEqual({
      amount: 500000,
      orderId: 'ORD-10025',
      callbackUrl: 'http://localhost:5000/api/v1/payments/callback',
    });
    expect(Object.keys(JSON.parse(init.body))).toHaveLength(3);
  });

  it('POST /:paymentId/verify with NO body', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        success: true,
        message: 'تراکنش تایید شد.',
        data: {
          paymentId: 'TXN-10025',
          orderId: 'ORD-10025',
          status: 'PAID',
          amount: 500000,
          referenceId: '123456789',
        },
      }),
    );

    const result = await nikpal.nikpalService.verifyPayment('TXN-10025');

    expect(result.status).toBe('PAID');
    expect(result.referenceId).toBe('123456789');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/api/v1/payments/TXN-10025/verify');
    expect(init.method).toBe('POST');
    expect(init.body).toBeUndefined();
    expect(init.headers.Authorization).toBe('Bearer server-only-key');
  });

  it('GET /:paymentId for status inquiries', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        success: true,
        message: 'وضعیت پرداخت دریافت شد.',
        data: {
          paymentId: 'TXN-10025',
          orderId: 'ORD-10025',
          amount: 500000,
          status: 'PAID',
          referenceId: '123456789',
          createdAt: '2026-12-09T00:00:00.000Z',
        },
      }),
    );

    const status = await nikpal.nikpalService.getPaymentStatus('TXN-10025');
    expect(status.status).toBe('PAID');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/api/v1/payments/TXN-10025');
    expect(init.method).toBe('GET');
  });

  it('maps gateway error codes (INVALID_AMOUNT) without retrying 4xx', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(422, {
        success: false,
        message: 'مبلغ پرداخت نامعتبر است.',
        errors: { code: 'INVALID_AMOUNT' },
      }),
    );

    await expect(
      nikpal.nikpalService.createPayment({
        amountToman: 1000,
        orderId: 'ORD-1',
        callbackUrl: 'http://localhost:5000/api/v1/payments/callback',
      }),
    ).rejects.toMatchObject({ errorCode: 'INVALID_AMOUNT', statusCode: 422 });
    expect(fetchMock).toHaveBeenCalledTimes(1); // خطای 4xx retry نمیشود
  });

  it('rejects a zero/invalid amount locally (never trust a bad total)', async () => {
    await expect(
      nikpal.nikpalService.createPayment({
        amountToman: 0,
        orderId: 'ORD-1',
        callbackUrl: 'http://localhost:5000/api/v1/payments/callback',
      }),
    ).rejects.toMatchObject({ errorCode: 'INVALID_AMOUNT', statusCode: 422 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('maps a bare 401 response to UNAUTHENTICATED', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(401, { success: false, message: 'کلید API الزامی است.' }),
    );

    await expect(nikpal.nikpalService.verifyPayment('TXN-1')).rejects.toMatchObject({
      errorCode: 'UNAUTHENTICATED',
      statusCode: 401,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1); // خطای 4xx retry نمیشود
  });

  it('rejects an invalid paymentUrl from the gateway', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(201, {
        success: true,
        data: { paymentId: 'TXN-2', orderId: 'ORD-2', paymentUrl: 'javascript:alert(1)' },
      }),
    );

    await expect(
      nikpal.nikpalService.createPayment({
        amountToman: 1000,
        orderId: 'ORD-2',
        callbackUrl: 'http://localhost:5000/api/v1/payments/callback',
      }),
    ).rejects.toMatchObject({ errorCode: 'INVALID_RESPONSE', statusCode: 502 });
  });

  it('never sends a request when the API key is missing', async () => {
    jest.resetModules();
    delete process.env.NIKPAL_API_KEY;
    (global as any).fetch = fetchMock;
    const disabled = loadService();

    await expect(disabled.nikpalService.verifyPayment('TXN-1')).rejects.toMatchObject({
      errorCode: 'PAYMENT_DISABLED',
      statusCode: 503,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
