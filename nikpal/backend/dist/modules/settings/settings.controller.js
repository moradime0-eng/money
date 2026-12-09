"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.settingsController = exports.SettingsController = void 0;
const api_response_1 = require("../../shared/api-response");
const settings_model_1 = require("./settings.model");
const scheduler_1 = require("../../platform/scheduler/scheduler");
class SettingsController {
    async get(_req, res) {
        let doc = await settings_model_1.SettingsModel.findOne();
        if (!doc) {
            doc = await settings_model_1.SettingsModel.create({});
        }
        return (0, api_response_1.sendSuccess)(res, 200, 'تنظیمات دریافت شد.', { settings: doc });
    }
    async upsert(req, res) {
        const update = req.body;
        const doc = await settings_model_1.SettingsModel.findOneAndUpdate({}, { $set: update }, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true });
        // If settlementHour changed, reschedule the settlement job
        if (update.settlementHour && doc) {
            const [h, m] = doc.settlementHour.split(':');
            const schedule = `${m} ${h} * * *`;
            scheduler_1.scheduler.reschedule('prepare_daily_settlements', schedule);
        }
        return (0, api_response_1.sendSuccess)(res, 200, 'تنظیمات ذخیره شد.', { settings: doc });
    }
}
exports.SettingsController = SettingsController;
exports.settingsController = new SettingsController();
