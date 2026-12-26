import type { NextRequest } from "next/server";

export const MCP_PATH = "/api/mcp";
export const RESOURCE_METADATA_PATH = "/.well-known/oauth-protected-resource";

/** The site's public address; Preview has no NEXT_PUBLIC_APP_URL and uses the request's own. */
export function publicOrigin(request: NextRequest): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? request.nextUrl.origin).replace(/\/$/, "");
}
