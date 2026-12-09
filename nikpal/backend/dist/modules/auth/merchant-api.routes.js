"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.merchantApiRouter = void 0;
const express_1 = require("express");
const merchant_api_middleware_1 = require("./merchant-api.middleware");
const merchant_api_controller_1 = require("./merchant-api.controller");
exports.merchantApiRouter = (0, express_1.Router)();
exports.merchantApiRouter.get('/me', merchant_api_middleware_1.merchantApiKeyGuard, (req, res) => merchant_api_controller_1.merchantApiController.me(req, res));
