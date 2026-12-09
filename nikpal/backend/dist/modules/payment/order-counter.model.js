"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrderCounterModel = void 0;
const mongoose_1 = require("mongoose");
const orderCounterSchema = new mongoose_1.Schema({
    key: { type: String, required: true, unique: true, default: 'payment_order_id' },
    seq: { type: Number, required: true, default: 0 },
}, { timestamps: true });
exports.OrderCounterModel = (0, mongoose_1.model)('OrderCounter', orderCounterSchema);
