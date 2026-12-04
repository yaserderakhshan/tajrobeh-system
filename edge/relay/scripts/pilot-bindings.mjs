import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { assertPilotAppsScript, pilotMiniAppSettings } from '../src/pilot-mini-app.js';

const bridgeFlags = ['BRIDGE_LINK_ENABLED', 'BRIDGE_CHAT_ACTIONS_ENABLED', 'BRIDGE_PROFILE_READ_ENABLED', 'BRIDGE_PAYPAL_ENABLED'];
const switches = [...bridgeFlags, 'RELAY_GAS_REQUIRE_RECEIPT', 'RELAY_OUTBOUND_REQUIRE_MESSAGE_ID', 'MINI_APP_ENABLED'];

function httpsEndpoint(value, name) {
  if (!URL.canParse(value)) throw new Error(`Missing or invalid ${name}`);
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error(`Invalid ${name}`);
  }
  return url;
}

export function pilotBindings(env) {
  const input = (name) => env[`PILOT_${name}`]?.trim() || '';
  const bindings = {};
  for (const name of switches) {
    const value = input(name) || '0';
    if (value !== '0' && value !== '1') throw new Error(`PILOT_${name} must be 0 or 1`);
    bindings[name] = value;
  }

  const inbound = input('RELAY_TG_SECRET');
  if (!/^[A-Za-z0-9_-]{1,256}$/.test(inbound)) throw new Error('Missing or invalid PILOT_RELAY_TG_SECRET');
  bindings.RELAY_TG_SECRET = inbound;
  bindings.BOT_EXEC_URL = httpsEndpoint(input('BOT_EXEC_URL'), 'PILOT_BOT_EXEC_URL').href;
  const template = readFileSync(new URL('../../../site/pages/503886-app.html', import.meta.url), 'utf8');
  if (bindings.MINI_APP_ENABLED === '1') {
    const username = input('MINI_APP_BOT_USERNAME');
    pilotMiniAppSettings(template, bindings.BOT_EXEC_URL, username);
    bindings.MINI_APP_BOT_USERNAME = username;
  } else {
    assertPilotAppsScript(template, bindings.BOT_EXEC_URL);
  }

  const bridgeEndpoint = input('BRIDGE_LINK_ENDPOINT');
  const bridgeSecret = input('BRIDGE_LINK_SECRET');
  if (bridgeEndpoint || bridgeSecret || bridgeFlags.some((name) => bindings[name] === '1')) {
    const url = httpsEndpoint(bridgeEndpoint, 'PILOT_BRIDGE_LINK_ENDPOINT');
    if (url.hostname.replace(/\.$/, '') === 'bridge.tajrobeh.life') throw new Error('Pilot cannot use the production Bridge');
    if (!bridgeSecret) throw new Error('Missing PILOT_BRIDGE_LINK_SECRET');
    bindings.BRIDGE_LINK_ENDPOINT = url.href;
    bindings.BRIDGE_LINK_SECRET = bridgeSecret;
  }

  const outboundKey = input('RELAY_OUTBOUND_KEY');
  const outboundToken = input('RELAY_OUTBOUND_BOT_TOKEN');
  if (outboundKey || outboundToken || bindings.RELAY_OUTBOUND_REQUIRE_MESSAGE_ID === '1') {
    if (!outboundKey || !outboundToken) throw new Error('Pilot outbound relay requires both pilot credentials');
    bindings.RELAY_OUTBOUND_KEY = outboundKey;
    bindings.RELAY_OUTBOUND_BOT_TOKEN = outboundToken;
  }
  return bindings;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2];
  if (!file) throw new Error('Output file is required');
  writeFileSync(file, JSON.stringify(pilotBindings(process.env)), { mode: 0o600 });
}
