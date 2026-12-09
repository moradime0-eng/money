import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';

export interface ErrorInfo {
  code: string;
  title: string;
  description: string;
  suggestion: string;
}

@Component({
  selector: 'app-payment-failure',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './payment-failure.component.html',
  styleUrls: ['./payment-failure.component.scss'],
})
export class PaymentFailureComponent implements OnInit {
  private route = inject(ActivatedRoute);

  rawErrorCode = '';
  errorInfo: ErrorInfo | null = null;
  copiedField: string | null = null;
  showDetails = false;

  private readonly errorMap: Record<string, Omit<ErrorInfo, 'code'>> = {
    INSUFFICIENT_FUNDS: {
      title: 'موجودی ناکافی',
      description: 'موجودی حساب بانکی شما برای انجام این تراکنش کافی نیست.',
      suggestion: 'لطفاً موجودی حساب خود را بررسی کرده و مجدداً تلاش کنید.',
    },
    CARD_DECLINED: {
      title: 'کارت بانکی رد شد',
      description: 'بانک صادرکننده کارت، این تراکنش را تأیید نکرد.',
      suggestion: 'با بانک خود تماس بگیرید یا از کارت دیگری استفاده کنید.',
    },
    EXPIRED_CARD: {
      title: 'کارت منقضی‌شده',
      description: 'تاریخ انقضای کارت بانکی شما به پایان رسیده است.',
      suggestion: 'لطفاً از کارت معتبر دیگری استفاده کنید.',
    },
    INCORRECT_PIN: {
      title: 'رمز اشتباه',
      description: 'رمز دوم (پویا) واردشده نادرست است.',
      suggestion: 'رمز پویای جدید دریافت کرده و دوباره تلاش کنید.',
    },
    TIMEOUT: {
      title: 'اتمام زمان تراکنش',
      description: 'مهلت انجام تراکنش به پایان رسیده است.',
      suggestion: 'لطفاً دوباره تلاش کنید و فرآیند پرداخت را سریع‌تر تکمیل نمایید.',
    },
    DUPLICATE: {
      title: 'تراکنش تکراری',
      description: 'این تراکنش قبلاً ثبت شده است.',
      suggestion: 'اگر مبلغی کسر شده، طی ۷۲ ساعت به حساب شما بازمی‌گردد.',
    },
    GATEWAY_ERROR: {
      title: 'خطای درگاه پرداخت',
      description: 'درگاه بانکی در حال حاضر در دسترس نیست.',
      suggestion: 'چند دقیقه صبر کنید و مجدداً تلاش کنید.',
    },
    VERIFY_FAILED: {
      title: 'تأیید تراکنش ناموفق',
      description: 'ارتباط با درگاه برای تأیید نهایی تراکنش برقرار نشد.',
      suggestion: 'چند لحظه صبر کنید و از تاریخچه تراکنشها وضعیت را دوباره بررسی کنید. در صورت کسر وجه، بهصورت خودکار اصلاح میشود.',
    },
    VERIFY_NOT_PAID: {
      title: 'پرداخت تأیید نشد',
      description: 'درگاه پرداخت، تراکنش را تأیید نکرد.',
      suggestion: 'در صورت کسر وجه، مبلغ طی ۷۲ ساعت به حساب شما بازمیگردد.',
    },
    AMOUNT_MISMATCH: {
      title: 'مغایرت مبلغ تراکنش',
      description: 'مبلغ اعلامشده از درگاه با مبلغ سفارش همخوانی نداشت و تراکنش نهایی نشد.',
      suggestion: 'لطفاً با پشتیبانی تماس بگیرید و کد خطا را اعلام کنید.',
    },
    DB_ERROR: {
      title: 'در حال نهاییسازی',
      description: 'پرداخت انجام شد ولی ثبت نتیجه با خطای موقت روبهرو شد.',
      suggestion: 'سیستم بهصورت خودکار تراکنش را بررسی میکند؛ کمی بعد تاریخچه تراکنشها را ببینید.',
    },
    ALREADY_PROCESSED: {
      title: 'تراکنش قبلاً پردازش شده',
      description: 'این تراکنش پیشتر نهایی شده است.',
      suggestion: 'وضعیت نهایی را در تاریخچه تراکنشها مشاهده کنید.',
    },
    PAYMENT_NOT_FOUND: {
      title: 'تراکنش یافت نشد',
      description: 'اطلاعات این تراکنش در سامانه پیدا نشد.',
      suggestion: 'لینک ممکن است منقضی شده باشد؛ از تاریخچه تراکنشها اقدام کنید.',
    },
    CANCELLED: {
      title: 'لغو توسط کاربر',
      description: 'شما فرآیند پرداخت را لغو کردید.',
      suggestion: 'هر زمان که آماده بودید، می‌توانید دوباره اقدام به پرداخت کنید.',
    },
  };

  private readonly defaultError: Omit<ErrorInfo, 'code'> = {
    title: 'پرداخت ناموفق',
    description: 'متأسفانه پرداخت شما انجام نشد. ممکن است مشکل از سمت درگاه بانکی یا شبکه باشد.',
    suggestion: 'لطفاً دوباره تلاش کنید یا با پشتیبانی تماس بگیرید.',
  };

  ngOnInit(): void {
    this.rawErrorCode =
      this.route.snapshot.queryParamMap.get('error') ?? '';

    const mapped = this.errorMap[this.rawErrorCode.toUpperCase()];
    this.errorInfo = {
      code: this.rawErrorCode,
      ...(mapped ?? this.defaultError),
    };
  }

  copyToClipboard(value: string, field: string): void {
    navigator.clipboard.writeText(value).then(() => {
      this.copiedField = field;
      setTimeout(() => (this.copiedField = null), 2000);
    });
  }

  toggleDetails(): void {
    this.showDetails = !this.showDetails;
  }
}