"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FeatureFlagModel = void 0;
const mongoose_1 = require("mongoose");
const featureFlagSchema = new mongoose_1.Schema({
    key: { type: String, required: true, unique: true, index: true },
    enabled: { type: Boolean, default: false },
    description: { type: String },
}, { timestamps: true });
exports.FeatureFlagModel = (0, mongoose_1.model)('FeatureFlag', featureFlagSchema);
