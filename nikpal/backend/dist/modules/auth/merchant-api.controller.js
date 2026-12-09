"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.merchantApiController = exports.MerchantApiController = void 0;
const api_response_1 = require("../../shared/api-response");
class MerchantApiController {
    me(req, res) {
        const merchant = req.merchant;
        return (0, api_response_1.sendSuccess)(res, 200, 'اطلاعات پذیرنده دریافت شد.', {
            merchant: {
                merchantId: merchant.merchantId,
                name: merchant.businessName,
            },
        });
    }
}
exports.MerchantApiController = MerchantApiController;
exports.merchantApiController = new MerchantApiController();
