import { norm } from './site-lib.mjs';

export const BAD_RENDER = /There has been a critical error|Fatal error|Parse error|Warning<\/b>:|wp-die-message|&#038;&#038;/i;
export const SCHOOL_OLD_GUARD = "if(ring&&!ring.getAttribute('data-static')){";
export const SCHOOL_NEW_GUARD = "if(ring ? !ring.getAttribute('data-static') : false){";

export function redirectMatches(status, location, expected) {
  if (!location || !(status === expected.code || (expected.code === 301 && status === 308))) return false;
  try {
    const actual = new URL(location, expected.from).href;
    const target = new URL(expected.to).href;
    return expected.prefix ? actual.startsWith(target) : actual === target;
  } catch { return false; }
}

// Only this audited, one-condition school repair can bootstrap an unhealthy page.
// It must be the sole publication item and pass private staging before public writes.
export function schoolScriptRepair(todo, errors, baseline) {
  if (todo.length !== 1 || errors.length !== 1 || errors[0] !== '/school/ خطای PHP در صفحه') return null;
  const item = todo[0];
  if (item.kind !== 'page' || item.id !== 294 || typeof item.old !== 'string' || typeof item.new !== 'string') return null;
  const old = norm(item.old), next = norm(item.new);
  if (old.split(SCHOOL_OLD_GUARD).length !== 2 || next !== old.replace(SCHOOL_OLD_GUARD, SCHOOL_NEW_GUARD)) return null;
  const html = baseline?.['/school/']?.text || '';
  const broken = SCHOOL_OLD_GUARD.replace('&&', '&#038;&#038;');
  if (html.split(broken).length !== 2 || BAD_RENDER.test(html.replace(broken, SCHOOL_NEW_GUARD))) return null;
  return item;
}
