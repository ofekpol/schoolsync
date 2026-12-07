import { z } from "zod";
import { NextRequest, NextResponse } from "next/server";
import { getStaffUser } from "@/lib/auth/session";
import type { StaffUserRecord } from "@/lib/db/staff";
import { serviceDisabledResponse } from "@/lib/auth/service-guard";
import { EventDraftSchema, EventQuickPublishSchema } from "@/lib/validations/events";
import { cancelEventSeries, updateEventSeries } from "@/lib/events/series";
import { canEditEvents, findDisallowedGrades } from "@/lib/events/scope";
import {
  deleteOrCancelEvent,
  dismissCanceledEventForStaff,
  updateDraft,
} from "@/lib/events/crud";
import {
  getEventForEditor,
  isEventTypeAllowed,
} from "@/lib/events/queries";
import { invalidatePublicViewerCache } from "@/lib/views/public-viewer-data";
import { withDemoLimits } from "@/lib/auth/demo-guard";

type RouteContext = { params: Promise<{ id: string }> };
type Scope = "one" | "series";

/** `?scope=` — "one" (default) or "series"; null for anything else. */
function scopeOf(request: NextRequest): Scope | null {
  const scope = request.nextUrl.searchParams.get("scope") ?? "one";
  return scope === "one" || scope === "series" ? scope : null;
}

const invalidScope = () => NextResponse.json({ error: "Invalid scope" }, { status: 400 });

export async function GET(
  _req: NextRequest,
  { params }: RouteContext,
): Promise<NextResponse> {
  const user = await getStaffUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.status !== "active") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const ganttOff = await serviceDisabledResponse(user.schoolId, "gantt");
  if (ganttOff) return ganttOff;

  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const result = await getEventForEditor(
    user.schoolId!,
    id,
    user.id,
    user.role === "admin",
  );
  if (!result) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(result, { status: 200 });
}

async function handlePATCH(
  request: NextRequest,
  { params }: RouteContext,
): Promise<NextResponse> {
  const user = await getStaffUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canEditEvents(user)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const ganttOff = await serviceDisabledResponse(user.schoolId, "gantt");
  if (ganttOff) return ganttOff;

  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const scope = scopeOf(request);
  if (!scope) return invalidScope();
  if (scope === "series") return patchSeries(request, user, id);

  const ifMatch = request.headers.get("If-Match");
  const expectedVersion = ifMatch !== null ? Number(ifMatch) : null;
  if (
    ifMatch !== null &&
    (isNaN(expectedVersion!) || !Number.isInteger(expectedVersion) || expectedVersion! < 1)
  ) {
    return NextResponse.json({ error: "Invalid If-Match" }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const parsed = EventDraftSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid input", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  // Scope check: every grade in body.grades must be in the editor's allowed set
  const disallowedGrades = await findDisallowedGrades(user, parsed.data.grades);
  if (disallowedGrades.length > 0) {
    return NextResponse.json(
      { error: "scope_violation", grades: disallowedGrades },
      { status: 403 },
    );
  }

  const { eventTypeId } = parsed.data;
  if (eventTypeId && !(await isEventTypeAllowed(user, eventTypeId))) {
    return NextResponse.json({ error: "scope_violation", eventTypeId }, { status: 403 });
  }

  const result = await updateDraft(
    user.schoolId!,
    id,
    user.id,
    user.role === "admin",
    parsed.data,
    expectedVersion,
  );

  if (result.status === "not_found") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (result.status === "conflict") {
    return NextResponse.json({ error: "version_conflict" }, { status: 409 });
  }
  invalidatePublicViewerCache(user.schoolSlug);
  return NextResponse.json({ version: result.version }, { status: 200 });
}

/** PATCH ?scope=series — every published occurrence from today on takes these fields. */
async function patchSeries(request: NextRequest, user: StaffUserRecord, id: string): Promise<NextResponse> {
  const parsed = EventQuickPublishSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input", details: parsed.error.flatten() }, { status: 400 });
  }
  const disallowedGrades = await findDisallowedGrades(user, parsed.data.grades);
  if (disallowedGrades.length > 0) {
    return NextResponse.json({ error: "scope_violation", grades: disallowedGrades }, { status: 403 });
  }
  if (!(await isEventTypeAllowed(user, parsed.data.eventTypeId))) {
    return NextResponse.json({ error: "scope_violation", eventTypeId: parsed.data.eventTypeId }, { status: 403 });
  }
  const result = await updateEventSeries(user.schoolId!, id, user.id, user.role === "admin", parsed.data);
  if (result === "not_found") return NextResponse.json({ error: "Not found" }, { status: 404 });
  invalidatePublicViewerCache(user.schoolSlug);
  return NextResponse.json({ status: "ok" }, { status: 200 });
}

/** DELETE ?scope=series — hide every occurrence of the series from today on. */
async function deleteSeries(user: StaffUserRecord, id: string): Promise<NextResponse> {
  if (!canEditEvents(user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const result = await cancelEventSeries(user.schoolId!, id, user.id, user.role === "admin");
  if (result === "not_found") return NextResponse.json({ error: "Not found" }, { status: 404 });
  invalidatePublicViewerCache(user.schoolSlug);
  return NextResponse.json({ status: "series_canceled" }, { status: 200 });
}

async function handleDELETE(
  request: NextRequest,
  { params }: RouteContext,
): Promise<NextResponse> {
  const user = await getStaffUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.status !== "active" || user.mustChangePassword) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const ganttOff = await serviceDisabledResponse(user.schoolId, "gantt");
  if (ganttOff) return ganttOff;

  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const scope = scopeOf(request);
  if (!scope) return invalidScope();
  if (scope === "series") return deleteSeries(user, id);
  if (user.role === "viewer") {
    const dismissResult = await dismissCanceledEventForStaff(user.schoolId!, id, user.id);
    if (dismissResult.status === "not_found") {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json(dismissResult, { status: 200 });
  }

  const result = await deleteOrCancelEvent(user.schoolId!, id, user.id, user.role === "admin");
  if (result.status !== "not_found") {
    invalidatePublicViewerCache(user.schoolSlug);
    return NextResponse.json(result, { status: 200 });
  }

  const dismissResult = await dismissCanceledEventForStaff(user.schoolId!, id, user.id);
  if (dismissResult.status === "not_found") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json(dismissResult, { status: 200 });
}

// Demo-school limits (migration 0019 trigger) surface as 403/400, not 500.
export const PATCH = withDemoLimits(handlePATCH);
export const DELETE = withDemoLimits(handleDELETE);
