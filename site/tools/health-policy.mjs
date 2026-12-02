export const BAD_RENDER = /There has been a critical error|Fatal error|Parse error|Warning<\/b>:|wp-die-message|&#038;&#038;/i;

export function redirectMatches(status, location, expected) {
  if (!location || !(status === expected.code || (expected.code === 301 && status === 308))) return false;
  try {
    const actual = new URL(location, expected.from).href;
    const target = new URL(expected.to).href;
    return expected.prefix ? actual.startsWith(target) : actual === target;
  } catch { return false; }
}
