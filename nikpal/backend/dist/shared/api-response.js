"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sendSuccess = sendSuccess;
exports.sendError = sendError;
function sendSuccess(res, status, message, data) {
    return res.status(status).json({ success: true, message, data });
}
function sendError(res, status, message, errors) {
    return res.status(status).json({ success: false, message, errors });
}
