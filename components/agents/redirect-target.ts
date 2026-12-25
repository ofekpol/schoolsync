/** Where an agent asked to be sent after sign-in. Anyone can register an agent, so its address is untrusted. */

const SCRIPT_PROTOCOLS = new Set(["javascript:", "data:", "vbscript:", "blob:", "file:"]);

function parse(url: string): URL | null {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

/** What to show the teacher: the host, or the whole address for an app link that has none. */
export function redirectHost(url: string): string {
  return parse(url)?.host || url;
}

/** False for addresses the browser would run as code in our page. */
export function isWebOrAppUrl(url: string): boolean {
  const parsed = parse(url);
  return parsed !== null && !SCRIPT_PROTOCOLS.has(parsed.protocol);
}

export function leaveTo(url: string): void {
  window.location.assign(url);
}
