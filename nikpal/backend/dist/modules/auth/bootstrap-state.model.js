"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BootstrapStateModel = void 0;
const mongoose_1 = require("mongoose");
const bootstrapStateSchema = new mongoose_1.Schema({
    key: { type: String, required: true, unique: true, default: 'initial_setup' },
    initialized: { type: Boolean, default: false, index: true },
    lockedAt: { type: Date },
    initializedAt: { type: Date },
}, { timestamps: true });
exports.BootstrapStateModel = (0, mongoose_1.model)('BootstrapState', bootstrapStateSchema);
