"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.gatewaysController = exports.GatewaysController = void 0;
const api_response_1 = require("../../shared/api-response");
const gateway_service_1 = require("./gateway.service");
const gateway_model_1 = require("./gateway.model");
class GatewaysController {
    async dashboard(req, res) {
        const summary = await gateway_service_1.gatewayService.dashboardSummary();
        return (0, api_response_1.sendSuccess)(res, 200, 'خلاصه داشبورد دریافت شد.', summary);
    }
    async listAllTerminals(req, res) {
        const gateways = await gateway_model_1.GatewayModel.find({ deletedAt: { $exists: false }, providerCode: { $ne: 'dummy' } })
            .select('code displayName providerCode environment status')
            .lean();
        const result = [];
        for (const gw of gateways) {
            const terminals = await gateway_model_1.GatewayTerminalModel.find({ gatewayId: String(gw._id), deletedAt: { $exists: false } })
                .select('terminalId terminalName status priority weight successRate responseTime psp acceptorId merchantId')
                .lean();
            for (const t of terminals) {
                result.push({ ...t, gatewayId: String(gw._id), gatewayName: gw.displayName, gatewayProvider: gw.providerCode, gatewayStatus: gw.status });
            }
        }
        return (0, api_response_1.sendSuccess)(res, 200, 'لیست پایانه‌ها دریافت شد.', { terminals: result });
    }
    async list(req, res) {
        const page = Number(req.query.page || 1);
        const pageSize = Number(req.query.pageSize || 20);
        const sortBy = req.query.sort || 'priority';
        const sortDir = req.query.sortDir === 'desc' ? -1 : 1;
        const sort = { [sortBy]: sortDir };
        const result = await gateway_service_1.gatewayService.list(req.query, page, pageSize, sort);
        return (0, api_response_1.sendSuccess)(res, 200, 'فهرست درگاه‌ها دریافت شد.', result);
    }
    async get(req, res) {
        const doc = await gateway_service_1.gatewayService.getById(String(req.params.id));
        if (!doc)
            return (0, api_response_1.sendError)(res, 404, 'درگاه یافت نشد.');
        return (0, api_response_1.sendSuccess)(res, 200, 'اطلاعات درگاه دریافت شد.', { gateway: doc });
    }
    async create(req, res) {
        const actorId = req.user?.id;
        if (!actorId)
            return (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        try {
            const doc = await gateway_service_1.gatewayService.create(req.body, actorId);
            return (0, api_response_1.sendSuccess)(res, 201, 'درگاه ایجاد شد.', { gateway: doc });
        }
        catch (error) {
            return (0, api_response_1.sendError)(res, 409, error instanceof Error ? error.message : 'خطای ایجاد درگاه.');
        }
    }
    async update(req, res) {
        const actorId = req.user?.id;
        if (!actorId)
            return (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        try {
            const doc = await gateway_service_1.gatewayService.update(String(req.params.id), req.body, actorId);
            if (!doc)
                return (0, api_response_1.sendError)(res, 404, 'درگاه یافت نشد.');
            return (0, api_response_1.sendSuccess)(res, 200, 'درگاه بروزرسانی شد.', { gateway: doc });
        }
        catch (error) {
            return (0, api_response_1.sendError)(res, 409, error instanceof Error ? error.message : 'خطای بروزرسانی درگاه.');
        }
    }
    async patchStatus(req, res) {
        const actorId = req.user?.id;
        if (!actorId)
            return (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        try {
            const doc = await gateway_service_1.gatewayService.patchStatus(String(req.params.id), req.body.status, req.body.reason, actorId);
            if (!doc)
                return (0, api_response_1.sendError)(res, 404, 'درگاه یافت نشد.');
            return (0, api_response_1.sendSuccess)(res, 200, 'وضعیت درگاه بروزرسانی شد.', { gateway: doc });
        }
        catch (error) {
            return (0, api_response_1.sendError)(res, 409, error instanceof Error ? error.message : 'خطای تغییر وضعیت درگاه.');
        }
    }
    async remove(req, res) {
        const actorId = req.user?.id;
        if (!actorId)
            return (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        const doc = await gateway_service_1.gatewayService.softDelete(String(req.params.id), actorId);
        if (!doc)
            return (0, api_response_1.sendError)(res, 404, 'درگاه یافت نشد.');
        return (0, api_response_1.sendSuccess)(res, 200, 'درگاه حذف شد.', { gateway: doc });
    }
    async health(req, res) {
        const snapshot = await gateway_service_1.gatewayService.health(String(req.params.id));
        if (!snapshot)
            return (0, api_response_1.sendError)(res, 404, 'درگاه یافت نشد.');
        return (0, api_response_1.sendSuccess)(res, 200, 'وضعیت سلامت دریافت شد.', snapshot);
    }
    terminalError(err, res) {
        const msg = err.message;
        if (msg === 'TERMINAL_ID_REQUIRED')
            return (0, api_response_1.sendError)(res, 422, 'شناسه پایانه الزامی است.');
        if (msg === 'MELLAT_USERNAME_REQUIRED')
            return (0, api_response_1.sendError)(res, 422, 'نام کاربری Mellat الزامی است.');
        if (msg === 'MELLAT_PASSWORD_REQUIRED')
            return (0, api_response_1.sendError)(res, 422, 'گذرواژه Mellat الزامی است.');
        if (msg.startsWith('TERMINAL_VALIDATION_FAILED:')) {
            const fields = msg.split(':')[1] || '';
            return (0, api_response_1.sendError)(res, 422, `خطا در ذخیره پایانه. فیلدهای نامعتبر: ${fields}`);
        }
        return (0, api_response_1.sendError)(res, 500, 'خطا در ایجاد پایانه.');
    }
    async analytics(req, res) {
        const data = await gateway_service_1.gatewayService.analytics(String(req.params.id));
        if (!data)
            return (0, api_response_1.sendError)(res, 404, 'درگاه یافت نشد.');
        return (0, api_response_1.sendSuccess)(res, 200, 'تحلیل‌ها دریافت شد.', data);
    }
    async timeline(req, res) {
        const doc = await gateway_service_1.gatewayService.getById(String(req.params.id));
        if (!doc)
            return (0, api_response_1.sendError)(res, 404, 'درگاه یافت نشد.');
        const timeline = [
            { type: 'created', title: 'درگاه ایجاد شد', at: doc.createdAt?.toISOString?.() ?? new Date().toISOString(), actor: doc.createdBy?.toString?.() ?? 'system' },
            { type: 'updated', title: 'آخرین بروزرسانی', at: doc.updatedAt?.toISOString?.() ?? new Date().toISOString(), actor: doc.updatedBy?.toString?.() ?? 'system' },
        ];
        return (0, api_response_1.sendSuccess)(res, 200, 'تاریخچه دریافت شد.', { timeline });
    }
    // Notes
    async listNotes(req, res) {
        const list = await gateway_service_1.gatewayService.listNotes(String(req.params.id));
        return (0, api_response_1.sendSuccess)(res, 200, 'یادداشت‌ها دریافت شدند.', { notes: list });
    }
    async addNote(req, res) {
        const actorId = req.user?.id;
        if (!actorId)
            return (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        const id = await gateway_service_1.gatewayService.addNote(String(req.params.id), { title: req.body.title, content: req.body.content, author: actorId });
        return (0, api_response_1.sendSuccess)(res, 201, 'یادداشت افزوده شد.', { id });
    }
    async updateNote(req, res) {
        const actorId = req.user?.id;
        if (!actorId)
            return (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        await gateway_service_1.gatewayService.updateNote(String(req.params.id), String(req.params.noteId), { title: req.body.title, content: req.body.content }, actorId);
        return (0, api_response_1.sendSuccess)(res, 200, 'یادداشت بروزرسانی شد.');
    }
    async removeNote(req, res) {
        const actorId = req.user?.id;
        if (!actorId)
            return (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        await gateway_service_1.gatewayService.removeNote(String(req.params.id), String(req.params.noteId), actorId);
        return (0, api_response_1.sendSuccess)(res, 200, 'یادداشت حذف شد.');
    }
    // Terminals
    async listTerminals(req, res) {
        const terminals = await gateway_service_1.gatewayService.listTerminals(String(req.params.id));
        return (0, api_response_1.sendSuccess)(res, 200, 'پایانه‌ها دریافت شدند.', { terminals });
    }
    async addTerminal(req, res) {
        const actorId = req.user?.id;
        if (!actorId)
            return (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        try {
            const terminal = await gateway_service_1.gatewayService.addTerminal(String(req.params.id), req.body, actorId);
            return (0, api_response_1.sendSuccess)(res, 201, 'پایانه ایجاد شد.', { terminal });
        }
        catch (err) {
            return this.terminalError(err, res);
        }
    }
    async updateTerminal(req, res) {
        const actorId = req.user?.id;
        if (!actorId)
            return (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        try {
            const terminal = await gateway_service_1.gatewayService.updateTerminal(String(req.params.id), String(req.params.terminalId), req.body, actorId);
            if (!terminal)
                return (0, api_response_1.sendError)(res, 404, 'پایانه یافت نشد.');
            return (0, api_response_1.sendSuccess)(res, 200, 'پایانه بروزرسانی شد.', { terminal });
        }
        catch (err) {
            return this.terminalError(err, res);
        }
    }
    async removeTerminal(req, res) {
        const actorId = req.user?.id;
        if (!actorId)
            return (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        try {
            const terminal = await gateway_service_1.gatewayService.removeTerminal(String(req.params.id), String(req.params.terminalId), actorId);
            if (!terminal)
                return (0, api_response_1.sendError)(res, 404, 'پایانه یافت نشد.');
            return (0, api_response_1.sendSuccess)(res, 200, 'پایانه حذف شد.');
        }
        catch (err) {
            return this.terminalError(err, res);
        }
    }
    // Routing rules
    async listRoutingRules(req, res) {
        const rules = await gateway_service_1.gatewayService.listRoutingRules();
        return (0, api_response_1.sendSuccess)(res, 200, 'قوانین مسیریابی دریافت شدند.', { rules });
    }
    async createRoutingRule(req, res) {
        const actorId = req.user?.id;
        if (!actorId)
            return (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        const rule = await gateway_service_1.gatewayService.createRoutingRule(req.body, actorId);
        return (0, api_response_1.sendSuccess)(res, 201, 'قانون مسیریابی ایجاد شد.', { rule });
    }
    async updateRoutingRule(req, res) {
        const actorId = req.user?.id;
        if (!actorId)
            return (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        const rule = await gateway_service_1.gatewayService.updateRoutingRule(String(req.params.ruleId), req.body, actorId);
        if (!rule)
            return (0, api_response_1.sendError)(res, 404, 'قانون یافت نشد.');
        return (0, api_response_1.sendSuccess)(res, 200, 'قانون مسیریابی بروزرسانی شد.', { rule });
    }
    async removeRoutingRule(req, res) {
        const actorId = req.user?.id;
        if (!actorId)
            return (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        const rule = await gateway_service_1.gatewayService.removeRoutingRule(String(req.params.ruleId), actorId);
        if (!rule)
            return (0, api_response_1.sendError)(res, 404, 'قانون یافت نشد.');
        return (0, api_response_1.sendSuccess)(res, 200, 'قانون مسیریابی حذف شد.');
    }
    // Settlement
    async getSettlement(req, res) {
        const config = await gateway_service_1.gatewayService.getSettlement(String(req.params.id));
        if (!config)
            return (0, api_response_1.sendError)(res, 404, 'درگاه یافت نشد.');
        return (0, api_response_1.sendSuccess)(res, 200, 'تنظیمات تسویه دریافت شد.', config);
    }
    async testConnection(req, res) {
        const result = await gateway_service_1.gatewayService.testConnection(String(req.params.id));
        if (result.success) {
            return (0, api_response_1.sendSuccess)(res, 200, result.message, result.details);
        }
        return (0, api_response_1.sendError)(res, 400, result.message);
    }
    async updateSettlement(req, res) {
        const actorId = req.user?.id;
        if (!actorId)
            return (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        const config = await gateway_service_1.gatewayService.updateSettlement(String(req.params.id), req.body, actorId);
        if (!config)
            return (0, api_response_1.sendError)(res, 404, 'درگاه یافت نشد.');
        return (0, api_response_1.sendSuccess)(res, 200, 'تنظیمات تسویه بروزرسانی شد.', config);
    }
}
exports.GatewaysController = GatewaysController;
exports.gatewaysController = new GatewaysController();
