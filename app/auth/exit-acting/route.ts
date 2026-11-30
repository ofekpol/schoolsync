import { NextRequest, NextResponse } from "next/server";
import { endActingSession } from "@/lib/auth/end-acting";

/**
 * Opening the login page while acting comes here first (middleware): the acting
 * session ends with an audited exit, then the browser goes on to the login page.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  await endActingSession();
  const login = new URL("/auth/login", request.url);
  login.search = request.nextUrl.search;
  return NextResponse.redirect(login);
}
