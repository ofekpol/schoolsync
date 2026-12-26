/** next-intl stand-in: renders the key, plus params as JSON so tests can see them. */
export function fakeT(key: string, params?: Record<string, unknown>): string {
  return params ? `${key}${JSON.stringify(params)}` : key;
}
