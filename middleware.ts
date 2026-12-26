import { type NextRequest, NextResponse } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { shouldBypassAuthRefresh } from "@/lib/auth/public-request";
import { DEMO_COOKIE, demoSecret, verifyDemoSession } from "@/lib/auth/demo-session";
import { ACT_COOKIE, ACT_HEADER, actSecret, verifyActSession } from "@/lib/auth/act-session";

/**
 * Auth gate + Supabase session refresh.
 * All routes require authentication except the PUBLIC_PATHS allowlist.
 * Locale is handled by i18n/request.ts via the NEXT_LOCALE cookie —
 * no path-prefix routing, so all routes stay clean regardless of locale.
 */
export async function middleware(request: NextRequest) {
  // Expose pathname to server components so layouts can highlight the
  // active nav link without becoming client components.
  request.headers.set("x-pathname", request.nextUrl.pathname);
  let response = NextResponse.next({
    request: { headers: request.headers },
  });

  const { pathname } = request.nextUrl;
  // A <Link> prefetch is not a visit: it must not end the demo or an acting session.
  const opensLogin = pathname === "/auth/login" && !request.headers.has("next-router-prefetch");
  // Opening the login page leaves the demo; otherwise it bounces straight back into it.
  if (opensLogin && request.cookies.has(DEMO_COOKIE)) {
    request.cookies.delete(DEMO_COOKIE);
    response = NextResponse.next({ request: { headers: request.headers } });
    response.cookies.delete(DEMO_COOKIE);
    return response;
  }
  // It also ends a platform "enter school" session, through a Node route that audits the exit.
  if (opensLogin && request.cookies.has(ACT_COOKIE)) {
    const exit = new URL("/auth/exit-acting", request.url);
    exit.search = request.nextUrl.search;
    return NextResponse.redirect(exit);
  }
  // Before the public bypass: some public paths (personal calendar feed) still write as staff.
  const isPublic = shouldBypassAuthRefresh(pathname);
  const actRejection = await checkActingContext(request, isPublic);
  if (actRejection) return actRejection;
  if (isPublic) return response;

  // Demo sessions are checked before (and instead of) Supabase.
  const demoToken = request.cookies.get(DEMO_COOKIE)?.value;
  if (demoToken) return handleDemoRequest(request, response, demoToken);

  // Skip Supabase setup in test envs without the keys.
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return response;
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: {
          name: string;
          value: string;
          options?: CookieOptions;
        }[]) {
          cookiesToSet.forEach(({ name, value, options }) => {
            request.cookies.set(name, value);
            response.cookies.set(name, value, options);
          });
        },
      },
    },
  );

  // getUser() validates JWT and refreshes the session if needed.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    const loginUrl = new URL("/auth/login", request.url);
    loginUrl.searchParams.set("next", pathname + request.nextUrl.search);
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

const PLATFORM_PREFIXES = ["/platform", "/api/v1/platform"];

/** Writes that never use the staff identity, so a stale acting context cannot misdirect them. */
const ACT_EXEMPT_PREFIXES = ["/api/v1/platform/", "/api/v1/auth/logout", "/api/v1/auth/login", "/api/v1/auth/signin"];

/**
 * While a platform admin acts as a school's support row, every /api/v1 write must carry the
 * acting session id the page was rendered with (the acting banner adds it). A form rendered
 * before entering, in another school, or before exiting gets 409 instead of writing to the
 * wrong school. An invalid or expired acting cookie is cleared.
 */
async function checkActingContext(request: NextRequest, isPublic: boolean): Promise<NextResponse | null> {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get(ACT_COOKIE)?.value;
  const header = request.headers.get(ACT_HEADER);
  const isWrite = pathname.startsWith("/api/v1/") && !["GET", "HEAD", "OPTIONS"].includes(request.method);
  const exempt = ACT_EXEMPT_PREFIXES.some((prefix) => pathname.startsWith(prefix));
  if (!token) {
    return isWrite && !exempt && header ? actingChanged() : null;
  }
  const session = await verifyActSession(token, await actSecret());
  if (!session) {
    // Exempt routes never read the staff identity, so they go on (logout clears the cookie).
    // Public pages and reads (guest views, feeds) never depend on it either.
    if (exempt || (isPublic && !isWrite)) return null;
    const rejected = isWrite ? actingChanged() : clearedActCookie(request);
    rejected.cookies.delete(ACT_COOKIE);
    return rejected;
  }
  return isWrite && !exempt && header !== session.sid ? actingChanged() : null;
}

function actingChanged(): NextResponse {
  return NextResponse.json({ error: "acting_context_changed" }, { status: 409 });
}

/** An expired or forged acting cookie: pages go back to /platform/schools, reads get 401. */
function clearedActCookie(request: NextRequest): NextResponse {
  const isApi = request.nextUrl.pathname.startsWith("/api/");
  return isApi
    ? NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    : NextResponse.redirect(new URL("/platform/schools", request.url));
}

/**
 * A valid demo cookie authenticates staff/admin routes (never platform ones).
 * An invalid or expired one is cleared: pages go to the "demo ended" screen, APIs get 401.
 */
async function handleDemoRequest(
  request: NextRequest,
  response: NextResponse,
  token: string,
): Promise<NextResponse> {
  const { pathname } = request.nextUrl;
  const isApi = pathname.startsWith("/api/");
  const check = await verifyDemoSession(token, demoSecret());
  if (check.status === "valid") {
    if (!PLATFORM_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
      return response;
    }
    return isApi
      ? NextResponse.json({ error: "Forbidden" }, { status: 403 })
      : NextResponse.redirect(new URL("/dashboard", request.url));
  }
  const ended = isApi
    ? NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    : NextResponse.redirect(new URL("/demo?expired=1", request.url));
  ended.cookies.delete(DEMO_COOKIE);
  return ended;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
