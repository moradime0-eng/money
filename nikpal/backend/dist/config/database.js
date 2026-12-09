"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.connectDatabase = connectDatabase;
exports.disconnectDatabase = disconnectDatabase;
const mongoose_1 = __importDefault(require("mongoose"));
const logger_1 = require("../platform/logging/logger");
const config_1 = require("../platform/config/config");
const settlement_batch_model_1 = require("../modules/settlements/settlement-batch.model");
async function connectDatabase(uri = (0, config_1.getConfig)().database.mongoUri) {
    mongoose_1.default.set('strictQuery', true);
    await mongoose_1.default.connect(uri);
    // Remove obsolete unique settlement index from databases created by older versions.
    await settlement_batch_model_1.SettlementBatchModel.syncIndexes();
    logger_1.systemLog.info('MongoDB connected');
}
async function disconnectDatabase() {
    await mongoose_1.default.disconnect();
}
