"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.featureFlagsController = exports.FeatureFlagsController = void 0;
const api_response_1 = require("../../shared/api-response");
const feature_flags_model_1 = require("./feature-flags.model");
class FeatureFlagsController {
    async list(_req, res) {
        const flags = await feature_flags_model_1.FeatureFlagModel.find().lean();
        return (0, api_response_1.sendSuccess)(res, 200, 'پرچم‌ها دریافت شد.', { flags });
    }
    async upsert(req, res) {
        const { key, enabled, description } = req.body;
        const doc = await feature_flags_model_1.FeatureFlagModel.findOneAndUpdate({ key }, { $set: { enabled, description } }, { upsert: true, new: true });
        return (0, api_response_1.sendSuccess)(res, 200, 'پرچم ذخیره شد.', { flag: doc });
    }
}
exports.FeatureFlagsController = FeatureFlagsController;
exports.featureFlagsController = new FeatureFlagsController();
