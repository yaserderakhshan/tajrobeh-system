import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { pilotBindings } from '../scripts/pilot-bindings.mjs';
import { renderPilotMiniApp } from '../src/pilot-mini-app.js';

const pilot = {
  PILOT_RELAY_TG_SECRET: 'synthetic-only',
  PILOT_BOT_EXEC_URL: 'https://script.google.com/macros/s/synthetic-pilot/exec',
};

test('pilot bindings ignore production credentials and disable absent routes', () => {
  assert.throws(() => pilotBindings({ RELAY_TG_SECRET: 'production-sentinel' }), /PILOT_RELAY_TG_SECRET/);
  const bindings = pilotBindings({ ...pilot, BRIDGE_LINK_ENDPOINT: 'https://bridge.tajrobeh.life/receiver', RELAY_WA_PATH: '/wa' });
  assert.equal(bindings.BRIDGE_PROFILE_READ_ENABLED, '0');
  assert.equal(bindings.BRIDGE_PAYPAL_ENABLED, '0');
  assert.equal(bindings.BOT_EXEC_URL, pilot.PILOT_BOT_EXEC_URL);
  assert.equal(bindings.BRIDGE_LINK_ENDPOINT, undefined);
  assert.equal(bindings.RELAY_WA_PATH, undefined);
});

test('pilot Bridge routes require an isolated HTTPS receiver and a matching credential', () => {
  const enabled = { ...pilot, PILOT_BRIDGE_PROFILE_READ_ENABLED: '1' };
  assert.throws(() => pilotBindings(enabled), /PILOT_BRIDGE_LINK_ENDPOINT/);
  for (const url of ['https://bridge.tajrobeh.life./webhook', 'http://isolated.example.test/receive', 'https://isolated.example.test/receive?token=bad']) {
    assert.throws(() => pilotBindings({ ...enabled, PILOT_BRIDGE_LINK_ENDPOINT: url, PILOT_BRIDGE_LINK_SECRET: 'synthetic' }));
  }
  const url = 'https://isolated.example.test/receive';
  assert.throws(() => pilotBindings({ ...enabled, PILOT_BRIDGE_LINK_ENDPOINT: url }), /PILOT_BRIDGE_LINK_SECRET/);
  const bindings = pilotBindings({ ...enabled, PILOT_BRIDGE_LINK_ENDPOINT: url, PILOT_BRIDGE_LINK_SECRET: 'synthetic' });
  assert.equal(bindings.BRIDGE_LINK_ENDPOINT, url);
  assert.equal(bindings.BRIDGE_PROFILE_READ_ENABLED, '1');
});

test('pilot validates flags and outbound credentials independently', () => {
  assert.throws(() => pilotBindings({ ...pilot, PILOT_BRIDGE_CHAT_ACTIONS_ENABLED: 'true' }), /must be 0 or 1/);
  assert.throws(() => pilotBindings({ ...pilot, PILOT_RELAY_OUTBOUND_REQUIRE_MESSAGE_ID: '1', RELAY_OUTBOUND_BOT_TOKEN: 'production-sentinel' }), /both pilot credentials/);
  const bindings = pilotBindings({ ...pilot, PILOT_RELAY_OUTBOUND_REQUIRE_MESSAGE_ID: '1', PILOT_RELAY_OUTBOUND_KEY: 'test-key', PILOT_RELAY_OUTBOUND_BOT_TOKEN: 'test-token' });
  assert.equal(bindings.RELAY_OUTBOUND_REQUIRE_MESSAGE_ID, '1');
  assert.equal(bindings.RELAY_OUTBOUND_BOT_TOKEN, 'test-token');
});

test('pilot Mini App uses only its test Apps Script and bot for client actions', () => {
  const template = readFileSync(new URL('../../../site/pages/503886-app.html', import.meta.url), 'utf8');
  const liveExec = template.match(/var API = '(https:[^']+)';/)[1];
  const enabled = { ...pilot, PILOT_MINI_APP_ENABLED: '1', PILOT_MINI_APP_BOT_USERNAME: 'example_test_bot' };
  assert.throws(() => pilotBindings({ ...enabled, PILOT_BOT_EXEC_URL: liveExec }), /separate Apps Script/);
  assert.throws(() => pilotBindings({ ...enabled, PILOT_BOT_EXEC_URL: 'https://other.example.test/exec' }), /separate Apps Script/);
  assert.throws(() => pilotBindings({ ...enabled, PILOT_MINI_APP_BOT_USERNAME: 'Tajrobehlife_bot' }), /separate Telegram/);
  const bindings = pilotBindings(enabled);
  const html = renderPilotMiniApp(template, bindings.BOT_EXEC_URL, bindings.MINI_APP_BOT_USERNAME);
  assert.ok(html.includes('var PILOT_MINI_APP = true;'));
  assert.ok(html.includes("var EDGE = '';"));
  assert.ok(html.includes(bindings.BOT_EXEC_URL));
  assert.ok(html.includes('https://t.me/example_test_bot?start=off'));
  assert.ok(!html.includes(liveExec));
  assert.ok(!html.includes('https://t.me/tajrobehlife_bot'));
  assert.equal(pilotBindings(pilot).MINI_APP_ENABLED, '0');
});

test('a relay-only pilot cannot forward updates to the live Apps Script deployment', () => {
  const template = readFileSync(new URL('../../../site/pages/503886-app.html', import.meta.url), 'utf8');
  const liveExec = template.match(/var API = '(https:[^']+)';/)[1];
  assert.throws(() => pilotBindings({ ...pilot, PILOT_BOT_EXEC_URL: liveExec }), /separate Apps Script/);
  assert.throws(() => pilotBindings({ ...pilot, PILOT_BOT_EXEC_URL: 'https://other.example.test/exec' }), /separate Apps Script/);
  assert.equal(pilotBindings(pilot).BOT_EXEC_URL, pilot.PILOT_BOT_EXEC_URL);
});

test('pilot health-only gates every worker mutation and retains its separate health step', () => {
  const workflow = readFileSync(new URL('../../../.github/workflows/relay-edge.yml', import.meta.url), 'utf8');
  const pilotJob = workflow.split('\n  deploy-pilot:\n')[1];
  const [beforeDeploy, afterDeploy] = pilotJob.split('- name: استقرار رلهٔ مستقل پایلوت');
  const [deploy, health] = afterDeploy.split('- name: بررسی سلامت صف آزمایشی');
  assert.match(beforeDeploy, /SET_WEBHOOK.*inputs\.set_webhook/);
  assert.match(deploy, /if:.*!inputs\.health_only/);
  assert.doesNotMatch(beforeDeploy + health, /deploy --env|secret bulk|secret delete/);
  assert.match(health, /\/health/);
});

test('PayPal routing is independently disabled and requires the isolated Bridge configuration',()=>{
 assert.throws(()=>pilotBindings({...pilot,PILOT_BRIDGE_PAYPAL_ENABLED:'1'}),/PILOT_BRIDGE_LINK_ENDPOINT/);
 const bindings=pilotBindings({...pilot,PILOT_BRIDGE_PAYPAL_ENABLED:'1',PILOT_BRIDGE_LINK_ENDPOINT:'https://isolated.example.test/webhook',PILOT_BRIDGE_LINK_SECRET:'synthetic'});
 assert.equal(bindings.BRIDGE_PAYPAL_ENABLED,'1');assert.equal(bindings.BRIDGE_CHAT_ACTIONS_ENABLED,'0');
});
