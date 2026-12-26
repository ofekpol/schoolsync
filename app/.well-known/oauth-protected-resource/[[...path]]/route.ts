import { NextResponse, type NextRequest } from "next/server";
import { MCP_PATH, publicOrigin } from "@/lib/mcp/origin";

/** RFC 9728: tells an AI agent which server signs teachers in for /api/mcp. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  return NextResponse.json(
    {
      resource: `${publicOrigin(request)}${MCP_PATH}`,
      resource_name: "SchoolSync",
      authorization_servers: [`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1`],
      bearer_methods_supported: ["header"],
    },
    { headers: { "Access-Control-Allow-Origin": "*" } },
  );
}
