"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.merchantsController = exports.MerchantsController = void 0;
const api_response_1 = require("../../shared/api-response");
const merchant_service_1 = require("./merchant.service");
const merchant_model_1 = require("./merchant.model");
class MerchantsController {
    async list(req, res) {
        const page = Number(req.query.page || 1);
        const pageSize = Number(req.query.pageSize || 20);
        const sortBy = req.query.sortBy || 'createdAt';
        const sortDir = req.query.sortDir === 'asc' ? 1 : -1;
        const sort = { [sortBy]: sortDir };
        const result = await merchant_service_1.merchantService.list(req.query, page, pageSize, sort);
        return (0, api_response_1.sendSuccess)(res, 200, 'فهرست پذیرندگان دریافت شد.', result);
    }
    async get(req, res) {
        const doc = await merchant_service_1.merchantService.getById(String(req.params.id));
        if (!doc)
            return (0, api_response_1.sendError)(res, 404, 'پذیرنده یافت نشد.');
        return (0, api_response_1.sendSuccess)(res, 200, 'اطلاعات پذیرنده دریافت شد.', { merchant: doc });
    }
    async getAccount(req, res) {
        const account = await merchant_service_1.merchantService.getMerchantAccount(String(req.params.merchantId || req.params.id));
        if (!account)
            return (0, api_response_1.sendSuccess)(res, 200, 'حساب پنل پذیرنده وجود ندارد.', { account: null });
        return (0, api_response_1.sendSuccess)(res, 200, 'حساب پنل پذیرنده دریافت شد.', { account: { _id: account._id, merchantId: account.merchantId, username: account.username, status: account.status, lastLogin: account.lastLogin, isActive: account.status === 'active' } });
    }
    async createAccount(req, res) {
        const actorId = req.user?.id;
        if (!actorId)
            return (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        try {
            const account = await merchant_service_1.merchantService.createMerchantAccount(String(req.params.merchantId || req.params.id), req.body, actorId);
            return (0, api_response_1.sendSuccess)(res, 201, 'حساب کاربری پنل پذیرنده ایجاد شد.', { account });
        }
        catch (error) {
            return (0, api_response_1.sendError)(res, 409, error instanceof Error ? error.message : 'خطای ایجاد حساب پنل پذیرنده.');
        }
    }
    async updateAccountPassword(req, res) {
        const actorId = req.user?.id;
        if (!actorId)
            return (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        try {
            const result = await merchant_service_1.merchantService.changeMerchantAccountPassword(String(req.params.merchantId || req.params.id), req.body, actorId);
            return (0, api_response_1.sendSuccess)(res, 200, 'رمز عبور حساب پنل پذیرنده تغییر کرد.', result);
        }
        catch (error) {
            return (0, api_response_1.sendError)(res, 409, error instanceof Error ? error.message : 'خطای تغییر رمز عبور حساب پنل پذیرنده.');
        }
    }
    async toggleAccount(req, res) {
        const actorId = req.user?.id;
        if (!actorId)
            return (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        try {
            const account = await merchant_service_1.merchantService.toggleMerchantAccount(String(req.params.merchantId || req.params.id), Boolean(req.body.isActive), actorId);
            return (0, api_response_1.sendSuccess)(res, 200, 'وضعیت حساب پنل پذیرنده بروزرسانی شد.', { account });
        }
        catch (error) {
            return (0, api_response_1.sendError)(res, 409, error instanceof Error ? error.message : 'خطای تغییر وضعیت حساب پنل پذیرنده.');
        }
    }
    async create(req, res) {
        const actorId = req.user?.id;
        if (!actorId)
            return (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        try {
            const doc = await merchant_service_1.merchantService.create(req.body, actorId);
            return (0, api_response_1.sendSuccess)(res, 201, 'پذیرنده ایجاد شد.', { merchant: doc });
        }
        catch (error) {
            return (0, api_response_1.sendError)(res, 409, error instanceof Error ? error.message : 'خطای ایجاد پذیرنده.');
        }
    }
    async update(req, res) {
        const actorId = req.user?.id;
        if (!actorId)
            return (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        try {
            const doc = await merchant_service_1.merchantService.update(String(req.params.id), req.body, actorId);
            if (!doc)
                return (0, api_response_1.sendError)(res, 404, 'پذیرنده یافت نشد.');
            return (0, api_response_1.sendSuccess)(res, 200, 'پذیرنده بروزرسانی شد.', { merchant: doc });
        }
        catch (error) {
            return (0, api_response_1.sendError)(res, 409, error instanceof Error ? error.message : 'خطای بروزرسانی پذیرنده.');
        }
    }
    async generateApiCredentials(req, res) {
        const actorId = req.user?.id;
        if (!actorId)
            return (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        const result = await merchant_service_1.merchantService.generateApiCredentials(String(req.params.id), actorId);
        if (!result)
            return (0, api_response_1.sendError)(res, 404, 'پذیرنده یافت نشد.');
        return (0, api_response_1.sendSuccess)(res, 201, 'کلید دسترسی API ایجاد شد.', result);
    }
    async patchStatus(req, res) {
        const actorId = req.user?.id;
        if (!actorId)
            return (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        try {
            const doc = await merchant_service_1.merchantService.patchStatus(String(req.params.id), req.body.status, req.body.reason, actorId);
            if (!doc)
                return (0, api_response_1.sendError)(res, 404, 'پذیرنده یافت نشد.');
            return (0, api_response_1.sendSuccess)(res, 200, 'وضعیت پذیرنده بروزرسانی شد.', { merchant: doc });
        }
        catch (error) {
            return (0, api_response_1.sendError)(res, 409, error instanceof Error ? error.message : 'خطای تغییر وضعیت پذیرنده.');
        }
    }
    async remove(req, res) {
        const actorId = req.user?.id;
        if (!actorId)
            return (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        const doc = await merchant_service_1.merchantService.softDelete(String(req.params.id), actorId);
        if (!doc)
            return (0, api_response_1.sendError)(res, 404, 'پذیرنده یافت نشد.');
        return (0, api_response_1.sendSuccess)(res, 200, 'پذیرنده حذف شد.', { merchant: doc });
    }
    async listNotes(req, res) {
        const list = await merchant_service_1.merchantService.listNotes(String(req.params.id));
        return (0, api_response_1.sendSuccess)(res, 200, 'یادداشت‌ها دریافت شدند.', { notes: list });
    }
    async addNote(req, res) {
        const actorId = req.user?.id;
        if (!actorId)
            return (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        const id = await merchant_service_1.merchantService.addNote(String(req.params.id), { title: req.body.title, content: req.body.content, author: actorId });
        return (0, api_response_1.sendSuccess)(res, 201, 'یادداشت افزوده شد.', { id });
    }
    async updateNote(req, res) {
        const actorId = req.user?.id;
        if (!actorId)
            return (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        await merchant_service_1.merchantService.updateNote(String(req.params.id), String(req.params.noteId), { title: req.body.title, content: req.body.content }, actorId);
        return (0, api_response_1.sendSuccess)(res, 200, 'یادداشت بروزرسانی شد.');
    }
    async removeNote(req, res) {
        const actorId = req.user?.id;
        if (!actorId)
            return (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        await merchant_service_1.merchantService.removeNote(String(req.params.id), String(req.params.noteId), actorId);
        return (0, api_response_1.sendSuccess)(res, 200, 'یادداشت حذف شد.');
    }
    async timeline(req, res) {
        const list = await merchant_service_1.merchantService.getTimeline(String(req.params.id));
        return (0, api_response_1.sendSuccess)(res, 200, 'خط زمانی پذیرنده دریافت شد.', { timeline: list });
    }
    async updateTerminalAssignment(req, res) {
        const actorId = req.user?.id;
        if (!actorId)
            return (0, api_response_1.sendError)(res, 401, 'احراز هویت لازم است.');
        const { assignedTerminals, terminalRoutingMode } = req.body;
        if (terminalRoutingMode && !['all', 'assigned'].includes(terminalRoutingMode)) {
            return (0, api_response_1.sendError)(res, 422, 'حالت مسیریابی نامعتبر است.');
        }
        if (assignedTerminals !== undefined && !Array.isArray(assignedTerminals)) {
            return (0, api_response_1.sendError)(res, 422, 'لیست پایانه‌ها باید آرایه باشد.');
        }
        const update = {};
        if (assignedTerminals !== undefined)
            update.assignedTerminals = assignedTerminals.map(String);
        if (terminalRoutingMode !== undefined)
            update.terminalRoutingMode = terminalRoutingMode;
        const merchant = await merchant_model_1.MerchantModel.findOneAndUpdate({ _id: req.params.id, deletedAt: { $exists: false } }, { $set: update, updatedBy: new (require('mongoose').Types.ObjectId)(actorId) }, { new: true }).lean();
        if (!merchant)
            return (0, api_response_1.sendError)(res, 404, 'پذیرنده یافت نشد.');
        return (0, api_response_1.sendSuccess)(res, 200, 'پایانه‌های اختصاصی بروزرسانی شد.', {
            assignedTerminals: merchant.assignedTerminals ?? [],
            terminalRoutingMode: merchant.terminalRoutingMode ?? 'all',
        });
    }
}
exports.MerchantsController = MerchantsController;
exports.merchantsController = new MerchantsController();
