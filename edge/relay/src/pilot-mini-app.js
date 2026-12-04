const appApi = /var API = '(https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec)';/;
const liveBot = 'tajrobehlife_bot';

export function assertPilotAppsScript(template, execUrl) {
  const liveExec = template.match(appApi)?.[1];
  if (!liveExec || !/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(execUrl)
      || execUrl === liveExec) throw new Error('Pilot requires a separate Apps Script deployment');
}

export function pilotMiniAppSettings(template, execUrl, botUsername) {
  assertPilotAppsScript(template, execUrl);
  if (!/^[A-Za-z][A-Za-z0-9_]{1,28}bot$/i.test(botUsername) || botUsername.toLowerCase() === liveBot) {
    throw new Error('Mini App requires a separate Telegram bot username');
  }
}

export function renderPilotMiniApp(template, execUrl, botUsername) {
  pilotMiniAppSettings(template, execUrl, botUsername);
  return template
    .replace(appApi, 'var API = ' + JSON.stringify(execUrl) + ';')
    .replace('var TG = (window.Telegram', 'var PILOT_MINI_APP = true;\n  var TG = (window.Telegram')
    .replace(/var EDGE = 'https:\/\/[^']+';/, "var EDGE = '';")
    .replaceAll('https://t.me/' + liveBot, 'https://t.me/' + botUsername);
}
