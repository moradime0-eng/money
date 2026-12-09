"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RoutingRuleModel = void 0;
const mongoose_1 = require("mongoose");
const conditionSchema = new mongoose_1.Schema({
    type: {
        type: String,
        enum: ['merchant', 'currency', 'amount_min', 'amount_max', 'country', 'time_from', 'time_to', 'method'],
        required: true,
    },
    value: { type: String, required: true },
}, { _id: false });
const routingRuleSchema = new mongoose_1.Schema({
    name: { type: String, required: true, index: true },
    strategy: {
        type: String,
        enum: ['priority', 'weighted', 'round_robin', 'least_response_time', 'least_loaded', 'failover'],
        default: 'priority',
    },
    enabled: { type: Boolean, default: true },
    priority: { type: Number, default: 1 },
    gatewayIds: { type: [String], default: [] },
    backupGatewayId: { type: String },
    conditions: { type: [conditionSchema], default: [] },
    createdBy: { type: mongoose_1.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose_1.Schema.Types.ObjectId, ref: 'User' },
    deletedAt: { type: Date },
}, { timestamps: true });
exports.RoutingRuleModel = (0, mongoose_1.model)('RoutingRule', routingRuleSchema);
