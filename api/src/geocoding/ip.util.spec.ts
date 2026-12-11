import { isIpPublico, normalizarIp } from './ip.util';

describe('ip.util (REC-27)', () => {
  it.each([
    '127.0.0.1',
    '::1',
    '10.1.2.3',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.10',
    '169.254.1.1',
    '100.64.0.1',
    '0.0.0.0',
    '::ffff:127.0.0.1',
    '::ffff:10.0.0.1',
    'fe80::1',
    'fd00::1',
    '224.0.0.1',
  ])('não considera %s público', (ip) => expect(isIpPublico(ip)).toBe(false));

  it.each([
    '8.8.8.8',
    '200.160.2.3',
    '::ffff:8.8.8.8',
    '2606:4700:4700::1111',
    '172.32.0.1',
  ])('considera %s público', (ip) => expect(isIpPublico(ip)).toBe(true));

  it.each([
    undefined,
    null,
    '',
    'abc',
    '1.2.3',
    '999.1.1.1',
    '8.8.8.8/../x',
    '8.8.8.8\r\nHost: x',
    42,
  ])('rejeita valor inválido %p', (v) => {
    expect(normalizarIp(v)).toBeNull();
    expect(isIpPublico(v)).toBe(false);
  });
});
