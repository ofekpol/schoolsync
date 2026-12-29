import { NextRequest, NextResponse } from "next/server";
import { getStaffUser } from "@/lib/auth/session";
import { serviceDisabledResponse } from "@/lib/auth/service-guard";
import { publishDrafts } from "@/lib/events/draft-review";
import { canEditEvents } from "@/lib/events/scope";
import { PublishDraftsResponseSchema, PublishDraftsSchema } from "@/lib/validations/events";
import { invalidatePublicViewerCache } from "@/lib/views/public-viewer-data";

/** Publishes several of the caller's own drafts; answers 200 with one result per draft. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const user = await getStaffUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canEditEvents(user) || !user.schoolId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const ganttOff = await serviceDisabledResponse(user.schoolId, "gantt");
  if (ganttOff) return ganttOff;

  const parsed = PublishDraftsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input", details: parsed.error.flatten() }, { status: 400 });
  }

  const results = await publishDrafts({ id: user.id, schoolId: user.schoolId, role: user.role }, parsed.data.drafts);
  if (results.some((result) => result.status === "published")) invalidatePublicViewerCache(user.schoolSlug);
  return NextResponse.json(PublishDraftsResponseSchema.parse({ results }));
}
