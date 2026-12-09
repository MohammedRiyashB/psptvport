'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseDevices, parseDuid, extractAppId, localSubnets, isValidManualTvIp } = require('./server');

test('parseDevices returns only authorized device entries', () => {
  const result = parseDevices([
    'List of devices attached',
    '192.168.1.44:26101 device product:tv model:Samsung',
    '192.168.1.45:26101 offline',
    'emulator-26101 device',
    '',
  ].join('\n'));
  assert.deepEqual(result.map(item => item.serial), ['192.168.1.44:26101', 'emulator-26101']);
});

test('parseDuid accepts canonical Samsung DUID and normalizes case', () => {
  assert.equal(parseDuid('2.0#klcphab7ntwzg'), '2.0#KLCPHAB7NTWZG');
  assert.equal(parseDuid('device id: KLCPHAB7NTWZG'), 'KLCPHAB7NTWZG');
  assert.equal(parseDuid('not a device identity'), null);
});

test('extractAppId reads a Tizen application id from config.xml', () => {
  const xml = '<widget><tizen:application id="psptvprt01.PSPTVPort" package="psptvprt01"/></widget>';
  assert.equal(extractAppId(xml), 'psptvprt01.PSPTVPort');
  assert.equal(extractAppId('<widget/>'), null);
});

test('localSubnets scans only bounded private IPv4 ranges', () => {
  const subnets = localSubnets({
    wlan0: [{ address: '192.168.1.26', netmask: '255.255.255.0', family: 'IPv4', internal: false }],
    lo: [{ address: '127.0.0.1', netmask: '255.0.0.0', family: 'IPv4', internal: true }],
    rmnet0: [{ address: '10.2.3.4', netmask: '255.255.0.0', family: 'IPv4', internal: false }],
    public0: [{ address: '8.8.8.8', netmask: '255.255.255.0', family: 'IPv4', internal: false }],
  });
  assert.equal(subnets.length, 2);
  assert(subnets[0].length <= 254);
  assert(subnets.every(hosts => hosts.every(host => !host.startsWith('127.') && !host.startsWith('8.'))));
  assert(subnets.some(hosts => hosts.includes('192.168.1.1')));
  assert(subnets.some(hosts => hosts.includes('10.2.3.1')));
});

test('manual TV IP accepts private IPv4 hotspot addresses only', () => {
  assert.equal(isValidManualTvIp('10.73.17.198'), true);
  assert.equal(isValidManualTvIp('192.168.1.50'), true);
  assert.equal(isValidManualTvIp('8.8.8.8'), false);
  assert.equal(isValidManualTvIp('not-an-ip'), false);
  assert.equal(isValidManualTvIp('2001:db8::1'), false);
});
