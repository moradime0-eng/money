import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subject, takeUntil } from 'rxjs';
import { PaymentService } from '../../../core/services/payment.service';
import { TomanPipe } from '../../../shared/pipes/toman.pipe';

/**
 * صفحه‌ی واحد نتیجه‌ی تراکنش NikPal
 * ---------------------------------------------------------------
 * بکاند بعد از Verify سروربهسرور، مرورگر را به این مسیر میفرستد:
 *   /payment/result?status=PAID&refId=...&orderId=...&paymentId=...
 *
 * نکته‌ی امنیتی: query params صرفاً برای **نمایش** هستند؛ وضعیت واقعی
 * تراکنش از API بکاند (GET /payments/:id) خوانده میشود.
 */
interface PaymentResultDetails {
  orderNumber?: string;
  finalAmount?: number;
  paidAt?: string;
  status?: string;
  gatewayRefId?: string;
  courses?: { title: string }[];
}

type ResultState = 'success' | 'failed' | 'canceled' | 'pending';

@Component({
  selector: 'app-payment-result',
  standalone: true,
  imports: [CommonModule, RouterLink, TomanPipe],
  templateUrl: './payment-result.component.html',
  styleUrl: './payment-result.component.scss',
})
export class PaymentResultComponent implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private paymentService = inject(PaymentService);
  private destroy$ = new Subject<void>();

  state: ResultState = 'pending';
  rawStatus = '';
  refId = '';
  orderId = '';
  paymentId = '';
  amountFromUrl: number | null = null;
  errorCode = '';
  details: PaymentResultDetails | null = null;
  loadingDetails = false;
  copied = false;

  private readonly errorMessages: Record<string, string> = {
    INVALID_CALLBACK: 'اطلاعات بازگشت از درگاه ناقص یا نامعتبر است.',
    PAYMENT_NOT_FOUND: 'تراکنش موردنظر یافت نشد.',
    ALREADY_PROCESSED: 'این تراکنش قبلاً پردازش شده است.',
    VERIFY_FAILED: 'تأیید نهایی تراکنش انجام نشد. لطفاً چند لحظه دیگر دوباره تلاش کنید.',
    VERIFY_NOT_PAID: 'درگاه پرداخت، تراکنش را تأیید نکرد.',
    PAYMENT_NOT_PAID: 'پرداخت انجام نشد یا توسط درگاه رد شد.',
    AMOUNT_MISMATCH: 'مبلغ تراکنش با مبلغ سفارش همخوانی ندارد. با پشتیبانی تماس بگیرید.',
    DB_ERROR: 'پرداخت انجام شد ولی ثبت نتیجه با خطا روبهرو شد؛ بهزودی بررسی میشود.',
    INTERNAL_ERROR: 'خطای غیرمنتظرهای رخ داد. لطفاً با پشتیبانی تماس بگیرید.',
  };

  ngOnInit(): void {
    const query = this.route.snapshot.queryParamMap;
    this.rawStatus = (query.get('status') ?? '').toUpperCase();
    this.refId = query.get('refId') ?? '';
    this.orderId = query.get('orderId') ?? '';
    this.paymentId = query.get('paymentId') ?? '';
    this.errorCode = (query.get('error') ?? '').toUpperCase();
    const rawAmount = query.get('amount');
    this.amountFromUrl = rawAmount !== null && !Number.isNaN(Number(rawAmount))
      ? Number(rawAmount)
      : null;

    this.state = this.resolveState(this.rawStatus, this.errorCode);
    this.loadDetails();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  private resolveState(status: string, error: string): ResultState {
    if (['CANCELED', 'CANCELLED', 'CANCEL'].includes(status)) return 'canceled';
    if (['PAID', 'SUCCESS', 'COMPLETED'].includes(status)) {
      // خطاهای نهایی (مثل اختلاف مبلغ) نباید بهعنوان موفق نمایش داده شوند
      if (['AMOUNT_MISMATCH', 'VERIFY_NOT_PAID', 'PAYMENT_NOT_PAID'].includes(error)) {
        return 'failed';
      }
      return 'success';
    }
    if (['FAILED', 'INVALID', 'ERROR'].includes(status) || error) return 'failed';
    return 'pending';
  }

  /** وضعیت قطعی را از سرور میگیریم (نه از query string مرورگر) */
  loadDetails(): void {
    if (!this.paymentId) return;
    this.loadingDetails = true;
    this.paymentService
      .getPaymentDetails(this.paymentId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res: any) => {
          const data: PaymentResultDetails = res?.data ?? res;
          this.details = data ?? null;
          this.loadingDetails = false;
          if (data?.status === 'success') this.state = 'success';
          else if (data?.status === 'failed') this.state = 'failed';
          this.refId = this.refId || data?.gatewayRefId || '';
          this.orderId = this.orderId || data?.orderNumber || '';
        },
        error: () => {
          // نبود دسترسی / خطای شبکه نباید پیام موفقیت query را تغییر دهد
          this.loadingDetails = false;
        },
      });
  }

  get title(): string {
    if (this.state === 'success') return 'پرداخت موفق';
    if (this.state === 'canceled') return 'پرداخت لغو شد';
    if (this.state === 'pending') return 'در حال بررسی تراکنش';
    return 'پرداخت ناموفق';
  }

  get description(): string {
    if (this.state === 'success') {
      return 'پرداخت شما تأیید شد و دورهها به حساب کاربری شما اضافه شدند.';
    }
    if (this.state === 'canceled') {
      return 'شما از ادامهی پرداخت انصراف دادید. سبد خرید شما حفظ شده است.';
    }
    if (this.state === 'pending') {
      return 'وضعیت تراکنش هنوز نهایی نشده است. در صورت کسر وجه، بهصورت خودکار بررسی و اصلاح میشود.';
    }
    return (
      this.errorMessages[this.errorCode] ||
      'متأسفانه پرداخت انجام نشد. میتوانید دوباره تلاش کنید یا با پشتیبانی تماس بگیرید.'
    );
  }

  get displayAmount(): number | null {
    return this.details?.finalAmount ?? this.amountFromUrl;
  }

  get displayOrderId(): string {
    return this.orderId || this.details?.orderNumber || '';
  }

  get displayRefId(): string {
    return this.refId || this.details?.gatewayRefId || '';
  }

  copyRefId(): void {
    const value = this.displayRefId;
    if (!value || typeof navigator === 'undefined' || !navigator.clipboard) return;
    navigator.clipboard.writeText(value).then(() => {
      this.copied = true;
      setTimeout(() => (this.copied = false), 2000);
    });
  }
}
