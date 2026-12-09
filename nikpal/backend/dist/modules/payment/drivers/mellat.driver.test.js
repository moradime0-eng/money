"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const mellat_driver_1 = require("./mellat.driver");
const provider_communication_log_1 = require("../../gateways/operations/provider-communication-log");
describe('parseMellatReturn', () => {
    it('parses a plain error code without comma: "421"', () => {
        const result = (0, mellat_driver_1.parseMellatReturn)('421');
        expect(result.statusCode).toBe('421');
        expect(result.refId).toBeNull();
    });
    it('parses a plain error code without comma: "24"', () => {
        const result = (0, mellat_driver_1.parseMellatReturn)('24');
        expect(result.statusCode).toBe('24');
        expect(result.refId).toBeNull();
    });
    it('parses a success response with comma: "0,123456789"', () => {
        const result = (0, mellat_driver_1.parseMellatReturn)('0,123456789');
        expect(result.statusCode).toBe('0');
        expect(result.refId).toBe('123456789');
    });
    it('parses a plain error code without comma: "17"', () => {
        const result = (0, mellat_driver_1.parseMellatReturn)('17');
        expect(result.statusCode).toBe('17');
        expect(result.refId).toBeNull();
    });
    it('parses a response with extra comma-separated fields: "0,123456789,extra"', () => {
        const result = (0, mellat_driver_1.parseMellatReturn)('0,123456789,extra');
        expect(result.statusCode).toBe('0');
        expect(result.refId).toBe('123456789,extra');
    });
    it('trims whitespace from the raw value', () => {
        const result = (0, mellat_driver_1.parseMellatReturn)('  0,999999  ');
        expect(result.statusCode).toBe('0');
        expect(result.refId).toBe('999999');
    });
    it('handles empty string', () => {
        const result = (0, mellat_driver_1.parseMellatReturn)('');
        expect(result.statusCode).toBe('');
        expect(result.refId).toBeNull();
    });
});
describe('extractSoapProviderCode', () => {
    it('captures providerCode 421 and retains raw SOAP response', () => {
        const xml = `
      <soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
        <soap:Body>
          <ns:bpPayRequestResponse xmlns:ns="http://interfaces.core.sw.bps.com/">
            <return>421</return>
          </ns:bpPayRequestResponse>
        </soap:Body>
      </soap:Envelope>
    `;
        const result = (0, provider_communication_log_1.extractSoapProviderCode)(xml);
        expect(result.providerCode).toBe('421');
        expect(result.providerMessage).toBe('شناسه پایانه نامعتبر است.');
        expect(result.rawResponse).toContain('<return>421</return>');
    });
});
