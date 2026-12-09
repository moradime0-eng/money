"use strict";
// ============================================================================
// PROVIDER OPERATIONS REGISTRY
// ----------------------------------------------------------------------------
// Maps provider codes to their operations service implementations.
// To add a new provider: create its service implementing ProviderOperationsService
// and register it here. The operations controller/service dispatch automatically.
// ============================================================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.getProviderOperations = getProviderOperations;
exports.isProviderSupported = isProviderSupported;
exports.getSupportedOperations = getSupportedOperations;
const mellat_service_1 = require("./mellat.service");
const parsian_service_1 = require("./parsian.service");
const zarinpal_service_1 = require("./zarinpal.service");
const saman_service_1 = require("./saman.service");
const sep_service_1 = require("./sep.service");
const pasargad_service_1 = require("./pasargad.service");
const asan_pardakht_service_1 = require("./asan-pardakht.service");
const beh_pardakht_service_1 = require("./beh-pardakht.service");
const iran_kish_service_1 = require("./iran-kish.service");
const fanava_service_1 = require("./fanava.service");
const idpay_service_1 = require("./idpay.service");
const nextpay_service_1 = require("./nextpay.service");
const pay_ir_service_1 = require("./pay-ir.service");
const registry = new Map();
function register(service) {
    registry.set(service.providerCode, service);
}
// Register all providers
register(mellat_service_1.mellatService);
register(parsian_service_1.parsianService);
register(zarinpal_service_1.zarinpalService);
register(saman_service_1.samanService);
register(sep_service_1.sepService);
register(pasargad_service_1.pasargadService);
register(asan_pardakht_service_1.asanPardakhtService);
register(beh_pardakht_service_1.behPardakhtService);
register(iran_kish_service_1.iranKishService);
register(fanava_service_1.fanavaService);
register(idpay_service_1.idpayService);
register(nextpay_service_1.nextpayService);
register(pay_ir_service_1.payIrService);
function getProviderOperations(providerCode) {
    return registry.get(providerCode);
}
function isProviderSupported(providerCode) {
    return registry.has(providerCode);
}
function getSupportedOperations(providerCode) {
    const service = registry.get(providerCode);
    return service?.supportedOperations ?? [];
}
