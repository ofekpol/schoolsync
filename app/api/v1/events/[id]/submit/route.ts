import { z } from "zod";
import { NextRequest, NextResponse } from "next/server";
import { getStaffUser } from "@/lib/auth/session";
import { serviceDisabledResponse } from "@/lib/auth/service-guard";
import { publishEvent } from "@/lib/events/approval";
import { updateDraft } from "@/lib/events/crud";
import { EventDraftSchema } from "@/lib/validations/events";
import { canEditEvents, findDisallowedGrades } from "@/lib/events/scope";
import {
  getEventForEditor,
  isEventTypeAllowed,
} from "@/lib/events/queries";
import { invalidatePublicViewerCache } from "@/lib/views/public-viewer-data";
import { withDemoLimits } from "@/lib/auth/demo-guard";
import { thrownResponseToJson } from "@/lib/auth/thrown-response";
import { planSeriesOrResponse, publishEventSeries } from "@/lib/events/series";
import { RecurrenceSchema } from "@/lib/validations/recurrence";
import type { WeeklyRule } from "@/lib/recurrence";

const SubmitBodySchema = EventDraftSchema.extend({ recurrence: RecurrenceSchema.optional() });

type RouteContext = { params: Promise<{ id: string }> };

async function handlePOST(
  request: NextRequest,
  { params }: RouteContext,
): Promise<NextResponse> {
  const user = await getStaffUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const ganttOff = await serviceDisabledResponse(user.schoolId, "gantt");
  if (ganttOff) return ganttOff;

  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    if (!canEditEvents(user)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const rawBody = await request.text();
    let savedVersion: number | undefined;
    let seriesPlan: { dates: string[]; rule: WeeklyRule } | null = null;
    if (rawBody.length > 0) {
      const parsed = SubmitBodySchema.safeParse(JSON.parse(rawBody));
      if (!parsed.success) {
        return NextResponse.json(
          { error: "Invalid input", details: parsed.error.flatten() },
          { status: 400 },
        );
      }
      const { recurrence, ...draftFields } = parsed.data;
      if (recurrence) {
        const dates = await planSeriesOrResponse(user.schoolId!, draftFields.startAt, recurrence);
        if (dates instanceof NextResponse) return dates;
        seriesPlan = { dates, rule: recurrence };
      }
      if (Object.keys(draftFields).length > 0) {
        const disallowedGrades = await findDisallowedGrades(user, draftFields.grades);
        if (disallowedGrades.length > 0) {
          return NextResponse.json(
            { error: "scope_violation", grades: disallowedGrades },
            { status: 403 },
          );
        }
        const { eventTypeId } = draftFields;
        if (eventTypeId && !(await isEventTypeAllowed(user, eventTypeId))) {
          return NextResponse.json({ error: "scope_violation", eventTypeId }, { status: 403 });
        }
        const updated = await updateDraft(
          user.schoolId!,
          id,
          user.id,
          user.role === "admin",
          draftFields,
          null,
        );
        if (updated.status === "not_found") {
          return NextResponse.json({ error: "Not found" }, { status: 404 });
        }
        if (updated.status === "conflict") {
          return NextResponse.json({ error: "version_conflict" }, { status: 409 });
        }
        savedVersion = updated.version;
      }
    }

    // Check the stored draft too: an empty body, or scopes narrowed after the
    // draft was made, must not publish a type or grade the editor may no longer use.
    if (user.role !== "admin") {
      const current = await getEventForEditor(user.schoolId!, id, user.id, false);
      if (!current) return NextResponse.json({ error: "Not found" }, { status: 404 });
      const storedTypeId = current.event.eventTypeId;
      if (!(await isEventTypeAllowed(user, storedTypeId))) {
        return NextResponse.json(
          { error: "scope_violation", eventTypeId: storedTypeId },
          { status: 403 },
        );
      }
      const storedGrades = await findDisallowedGrades(user, current.grades);
      if (storedGrades.length > 0) {
        return NextResponse.json({ error: "scope_violation", grades: storedGrades }, { status: 403 });
      }
    }

    // All active staff publish directly — no admin-queue step.
    if (seriesPlan) await publishEventSeries(user.schoolId!, user.id, id, seriesPlan.dates, seriesPlan.rule, savedVersion);
    else await publishEvent(user.schoolId!, id, user.id, savedVersion);
    invalidatePublicViewerCache(user.schoolSlug);
    return NextResponse.json({ ok: true, status: "approved" }, { status: 200 });
  } catch (e) {
    return thrownResponseToJson(e);
  }
}

// Demo-school limits (migration 0019 trigger) surface as 403/400, not 500.
export const POST = withDemoLimits(handlePOST);
