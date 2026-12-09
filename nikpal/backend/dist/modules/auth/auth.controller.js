"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.authController = exports.AuthController = void 0;
const config_1 = require("../../platform/config/config");
const api_response_1 = require("../../shared/api-response");
const auth_service_1 = require("./auth.service");
function requestContext(req) {
    return {
        ip: req.ip,
        userAgent: req.headers['user-agent'],
    };
}
function setRefreshCookie(res, refreshToken) {
    const cfg = (0, config_1.getConfig)();
    res.cookie(cfg.jwt.refreshCookieName, refreshToken, {
        httpOnly: true,
        secure: cfg.jwt.secureCookies,
        sameSite: 'strict',
        path: '/api/auth',
    });
}
function clearRefreshCookie(res) {
    const cfg = (0, config_1.getConfig)();
    res.clearCookie(cfg.jwt.refreshCookieName, { path: '/api/auth' });
}
class AuthController {
    async login(req, res) {
        const result = await auth_service_1.authService.login({
            identifier: req.body.identifier,
            password: req.body.password,
            totpCode: req.body.totpCode,
            context: requestContext(req),
        });
        setRefreshCookie(res, result.tokens.refreshToken);
        return (0, api_response_1.sendSuccess)(res, 200, 'ورود با موفقیت انجام شد.', { user: result.user, accessToken: result.tokens.accessToken });
    }
    async logout(req, res) {
        if (req.user?.id) {
            await auth_service_1.authService.logout(req.user.id, requestContext(req));
        }
        clearRefreshCookie(res);
        return (0, api_response_1.sendSuccess)(res, 200, 'خروج با موفقیت انجام شد.');
    }
    async refresh(req, res) {
        const cfg = (0, config_1.getConfig)();
        const refreshToken = req.cookies?.[cfg.jwt.refreshCookieName] || req.body.refreshToken;
        if (!refreshToken) {
            throw new auth_service_1.AuthError(401, 'نشست معتبر نیست.');
        }
        const tokens = await auth_service_1.authService.refresh(refreshToken, requestContext(req));
        setRefreshCookie(res, tokens.refreshToken);
        return (0, api_response_1.sendSuccess)(res, 200, 'نشست با موفقیت تمدید شد.', { accessToken: tokens.accessToken });
    }
    async changePassword(req, res) {
        await auth_service_1.authService.changePassword(req.user.id, req.body.currentPassword, req.body.newPassword, requestContext(req));
        clearRefreshCookie(res);
        return (0, api_response_1.sendSuccess)(res, 200, 'رمز عبور با موفقیت تغییر کرد.');
    }
    async forgotPassword(req, res) {
        await auth_service_1.authService.forgotPassword(req.body.identifier, requestContext(req));
        return (0, api_response_1.sendSuccess)(res, 200, 'در صورت وجود حساب، راهنمای بازیابی ارسال می‌شود.');
    }
    async resetPassword(req, res) {
        await auth_service_1.authService.resetPassword(req.body.identifier, req.body.token, req.body.newPassword, requestContext(req));
        return (0, api_response_1.sendSuccess)(res, 200, 'رمز عبور با موفقیت بازنشانی شد.');
    }
    async me(req, res) {
        const user = await auth_service_1.authService.getMe(req.user.id);
        return (0, api_response_1.sendSuccess)(res, 200, 'اطلاعات کاربر دریافت شد.', { user });
    }
    async merchantRegister(req, res) {
        try {
            const result = await auth_service_1.authService.merchantRegister({
                businessName: req.body.businessName,
                ownerFullName: req.body.ownerFullName,
                nationalId: req.body.nationalId,
                mobile: req.body.mobile,
                email: req.body.email,
                username: req.body.username,
                password: req.body.password,
                context: requestContext(req),
            });
            return (0, api_response_1.sendSuccess)(res, 201, 'ثبت‌نام با موفقیت انجام شد. حساب شما در انتظار تأیید است.', { user: result.user, merchant: result.merchant });
        }
        catch (error) {
            if (error instanceof auth_service_1.AuthError)
                return (0, api_response_1.sendError)(res, error.statusCode, error.message);
            return (0, api_response_1.sendError)(res, 500, 'خطای سرور.');
        }
    }
}
exports.AuthController = AuthController;
exports.authController = new AuthController();
