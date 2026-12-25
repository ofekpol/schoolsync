import type { NextRequest } from "next/server";
import { createMcpHandler, OAuthError, OAuthErrorCode, requireBearerAuth } from "@modelcontextprotocol/server";
import { verifyAgentToken } from "@/lib/mcp/auth";
import type { AgentUser } from "@/lib/mcp/options";
import { MCP_PATH, publicOrigin, RESOURCE_METADATA_PATH } from "@/lib/mcp/origin";
import { createEventServer } from "@/lib/mcp/server";

/** MCP endpoint for teachers' AI agents: prepares event drafts, never publishes. */
async function handle(request: NextRequest): Promise<Response> {
  const origin = publicOrigin(request);
  let user: AgentUser | null = null;
  const authenticate = requireBearerAuth({
    resourceMetadataUrl: `${origin}${RESOURCE_METADATA_PATH}${MCP_PATH}`,
    verifier: {
      async verifyAccessToken(token) {
        const agent = await verifyAgentToken(token);
        if (!agent) throw new OAuthError(OAuthErrorCode.InvalidToken, "Sign in to SchoolSync again");
        user = agent.user;
        return { token, clientId: agent.clientId, scopes: [], expiresAt: agent.expiresAt };
      },
    },
  });
  const authInfo = await authenticate(request);
  if (authInfo instanceof Response) return authInfo;
  return createMcpHandler(() => createEventServer(user!, origin)).fetch(request, { authInfo });
}

export { handle as GET, handle as POST, handle as DELETE };
