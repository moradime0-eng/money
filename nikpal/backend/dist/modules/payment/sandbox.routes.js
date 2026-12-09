"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sandboxRouter = void 0;
const express_1 = require("express");
const sandbox_controller_1 = require("./sandbox.controller");
exports.sandboxRouter = (0, express_1.Router)();
// GET /sandbox/pay — dummy bank payment page
exports.sandboxRouter.get('/pay', (req, res) => sandbox_controller_1.sandboxController.showPayPage(req, res));
// GET /sandbox/callback — handles dummy bank callback and shows result page
exports.sandboxRouter.get('/callback', (req, res) => sandbox_controller_1.sandboxController.handleCallback(req, res));
