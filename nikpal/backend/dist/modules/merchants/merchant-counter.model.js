"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MerchantCounterModel = void 0;
const mongoose_1 = require("mongoose");
const merchantCounterSchema = new mongoose_1.Schema({
    key: { type: String, required: true, unique: true, default: 'merchant_code' },
    seq: { type: Number, required: true, default: 0 },
}, { timestamps: true });
exports.MerchantCounterModel = (0, mongoose_1.model)('MerchantCounter', merchantCounterSchema);
