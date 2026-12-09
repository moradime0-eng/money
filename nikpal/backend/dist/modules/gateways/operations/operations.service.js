"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.operationsService = exports.OperationsService = void 0;
const mongoose_1 = require("mongoose");
const gateway_model_1 = require("../gateway.model");
const provider_registry_1 = require("./provider-registry");
// In-memory stores for operation history & logs. In a production system these
// would be persisted (MongoDB collections); kept in-memory here to keep the
// Mellat implementation self-contained and dependency-free.
const historyStore = [];
const logStore = [];
function pushLog(level, source, message) {
    logStore.unshift({ id: new mongoose_1.Types.ObjectId().toString(), at: new Date().toISOString(), level, source, message });
    if (logStore.length > 200)
        logStore.length = 200;
}
function recordHistory(entry) {
    historyStore.unshift({ ...entry, id: new mongoose_1.Types.ObjectId().toString(), executedAt: new Date().toISOString() });
    if (historyStore.length > 200)
        historyStore.length = 200;
}
/**
 * Builds the payment gateway redirect URL based on the provider.
 */
function buildPaymentUrl(providerCode, token) {
    switch (providerCode) {
        case 'mellat':
            return `https://bpm.shaparak.ir/pgwchannel/startpay.mellat?RefId=${token}`;
        case 'parsian':
            return `https://pec.shaparak.ir/NewIPG/?Token=${token}`;
        case 'zarinpal':
            return `https://www.zarinpal.com/pg/StartPay/${token}`;
        case 'saman':
            return `https://sep.shaparak.ir/payment.aspx?Token=${token}`;
        case 'pasargad':
            return `https://pep.shaparak.ir/payment.aspx?Token=${token}`;
        case 'sep':
            return `https://sep.shaparak.ir/payment.aspx?Token=${token}`;
        case 'asan_pardakht':
            return `https://asan.shaparak.ir/payment.aspx?Token=${token}`;
        case 'irankish':
            return `https://ikc.shaparak.ir/payment.aspx?Token=${token}`;
        case 'fanava':
            return `https://fanavacard.ir/payment.aspx?Token=${token}`;
        case 'idpay':
            return `https://idpay.ir/p/ws/${token}`;
        case 'nextpay':
            return `https://nextpay.ir/payment/${token}`;
        case 'payir':
            return `https://pay.ir/pg/${token}`;
        default:
            return `https://${providerCode}.shaparak.ir/payment?token=${token}`;
    }
}
class OperationsService {
    /** Returns the operation catalog for a gateway — provider-aware. */
    async catalog(gatewayId) {
        const gateway = await gateway_model_1.GatewayModel.findOne({ _id: gatewayId, deletedAt: { $exists: false } });
        if (!gateway)
            throw new Error('GATEWAY_NOT_FOUND');
        const providerOps = (0, provider_registry_1.getProviderOperations)(gateway.providerCode);
        const supported = providerOps?.supportedOperations ?? [];
        const kinds = ['connection_test', 'purchase', 'verify', 'reverse', 'refund', 'inquiry', 'health_check'];
        return {
            operations: kinds.map((kind) => ({ kind, supported: supported.includes(kind) }))
        };
    }
    async buildContext(gatewayId, terminalId) {
        const gateway = await gateway_model_1.GatewayModel.findOne({ _id: gatewayId, deletedAt: { $exists: false } });
        if (!gateway)
            throw new Error('GATEWAY_NOT_FOUND');
        const providerOps = (0, provider_registry_1.getProviderOperations)(gateway.providerCode);
        if (!providerOps)
            throw new Error('PROVIDER_NOT_SUPPORTED');
        const terminal = await gateway_model_1.GatewayTerminalModel.findOne({
            _id: terminalId,
            gatewayId,
            deletedAt: { $exists: false }
        });
        if (!terminal)
            throw new Error('TERMINAL_NOT_FOUND');
        const creds = providerOps.resolveCredentials(terminal.credentials, {
            terminalId: terminal.terminalId ?? '',
            environment: gateway.environment === 'sandbox' ? 'sandbox' : 'production'
        });
        return {
            gatewayId,
            gatewayName: gateway.displayName,
            providerCode: gateway.providerCode,
            terminalId: terminal.terminalId ?? '',
            credentials: creds,
            environment: gateway.environment === 'sandbox' ? 'sandbox' : 'production'
        };
    }
    async execute(gatewayId, terminalId, operation, payload, operator) {
        const ctx = await this.buildContext(gatewayId, terminalId);
        const providerOps = (0, provider_registry_1.getProviderOperations)(ctx.providerCode);
        if (!providerOps)
            throw new Error('PROVIDER_NOT_SUPPORTED');
        if (!providerOps.supportedOperations.includes(operation))
            throw new Error('OPERATION_NOT_SUPPORTED');
        pushLog('info', 'backend', `Executing ${operation} for terminal ${ctx.terminalId} (${ctx.providerCode})`);
        const started = Date.now();
        let response;
        switch (operation) {
            case 'connection_test':
                response = await providerOps.connectionTest(ctx, num(payload['timeout'], 30000));
                break;
            case 'health_check':
                response = await providerOps.healthCheck(ctx, num(payload['timeout'], 30000));
                break;
            case 'purchase':
                response = await providerOps.purchase(ctx, {
                    amount: num(payload['amount'], 1000),
                    orderId: str(payload['orderId']) || String(Date.now()),
                    description: str(payload['description']) || 'خرید آزمایشی',
                    callbackUrl: str(payload['callbackUrl']) || 'https://example.com/callback',
                    timeoutMs: num(payload['timeout'], 30000)
                });
                break;
            case 'verify':
                response = await providerOps.verify(ctx, {
                    authority: str(payload['authority']),
                    timeoutMs: num(payload['timeout'], 30000)
                });
                break;
            case 'reverse':
                if (!providerOps.reverse)
                    throw new Error('OPERATION_NOT_SUPPORTED');
                response = await providerOps.reverse(ctx, {
                    referenceNumber: str(payload['referenceNumber']),
                    timeoutMs: num(payload['timeout'], 30000)
                });
                break;
            case 'refund':
                if (!providerOps.refund)
                    throw new Error('OPERATION_NOT_SUPPORTED');
                response = await providerOps.refund(ctx, {
                    referenceNumber: str(payload['referenceNumber']),
                    amount: num(payload['amount'], 0),
                    timeoutMs: num(payload['timeout'], 30000)
                });
                break;
            case 'inquiry':
                response = await providerOps.inquiry(ctx, {
                    transactionId: str(payload['transactionId']),
                    referenceNumber: str(payload['referenceNumber']),
                    orderId: str(payload['orderId']),
                    timeoutMs: num(payload['timeout'], 30000)
                });
                break;
            default:
                throw new Error('OPERATION_NOT_SUPPORTED');
        }
        const duration = Date.now() - started;
        const paymentUrl = operation === 'purchase' && response.result.token
            ? buildPaymentUrl(ctx.providerCode, response.result.token)
            : undefined;
        if (operation === 'purchase') {
            console.log(`[PAYMENT_URL] Token: ${response.result.token}, URL: ${paymentUrl ?? 'N/A'}, Status: ${response.result.status}`);
        }
        recordHistory({
            gatewayId,
            gatewayName: ctx.gatewayName,
            terminalId: ctx.terminalId,
            operation,
            operationLabelKey: `gateway.ops.operations.${operation}`,
            status: response.result.status,
            operator,
            durationMs: duration,
            paymentUrl
        });
        if (response.result.status === 'failed') {
            pushLog('error', 'provider', `${operation} failed: ${response.result.providerMessage}`);
        }
        else {
            pushLog('info', 'provider', `${operation} succeeded`);
        }
        return response;
    }
    async history(query) {
        let items = historyStore.filter((h) => h.gatewayId === query.gatewayId);
        if (query.terminalId)
            items = items.filter((h) => h.terminalId === query.terminalId);
        if (query.operation)
            items = items.filter((h) => h.operation === query.operation);
        if (query.result)
            items = items.filter((h) => h.status === query.result);
        if (query.q)
            items = items.filter((h) => h.terminalId?.includes(query.q) || h.operator.includes(query.q));
        const page = query.page ?? 1;
        const pageSize = query.pageSize ?? 50;
        const total = items.length;
        const sliced = items.slice((page - 1) * pageSize, page * pageSize);
        return { items: sliced, total, page, pageSize };
    }
    async health(gatewayId) {
        const items = historyStore.filter((h) => h.gatewayId === gatewayId);
        const total = items.length || 1;
        const failures = items.filter((h) => h.status === 'failed').length;
        const successRate = ((total - failures) / total) * 100;
        const avg = items.length ? items.reduce((a, b) => a + (b.durationMs ?? 0), 0) / items.length : 0;
        const recentErrors = logStore
            .filter((l) => l.level === 'error')
            .slice(0, 5)
            .map((l) => ({ at: l.at, message: l.message }));
        return {
            currentStatus: failures === 0 && items.length > 0 ? 'success' : items.length === 0 ? 'warning' : 'failed',
            avgResponseTimeMs: Math.round(avg),
            availability: successRate,
            successRate: Number(successRate.toFixed(1)),
            failures,
            recentErrors
        };
    }
    async logs() {
        return logStore;
    }
}
exports.OperationsService = OperationsService;
function num(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
}
function str(v) {
    return v === undefined || v === null ? '' : String(v);
}
exports.operationsService = new OperationsService();
