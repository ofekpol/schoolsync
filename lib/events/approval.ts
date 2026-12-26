import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { withSchool } from "@/lib/db/client";
import { eventRevisions, events } from "@/lib/db/schema";
import type { SchoolTx } from "./crud";

/**
 * Transitions a draft event directly to approved, or confirms an already-approved event.
 * Any active editor or admin may call this on their own draft or approved event.
 * Writes a 'published' revision for new publishes, 'edited' for re-publishes.
 *
 * Throws Response(404) if not found or not in a publishable status, and Response(409) when a
 * draft is no longer at `expectedVersion`: an AI agent changed it after the teacher's form was saved.
 */
export async function publishEvent(
  schoolId: string,
  eventId: string,
  actorId: string,
  expectedVersion?: number,
): Promise<void> {
  await withSchool(schoolId, (tx) => publishInTx(tx, schoolId, eventId, actorId, expectedVersion));
}

/** `publishEvent` inside a caller's transaction. */
export async function publishInTx(
  tx: SchoolTx, schoolId: string, eventId: string, actorId: string, expectedVersion?: number,
): Promise<void> {
  const [event] = await tx
    .select()
    .from(events)
    .where(
      and(
        eq(events.id, eventId),
        inArray(events.status, ["draft", "approved"]),
      ),
    )
    .limit(1);

  if (!event) throw new Response("Not found or not publishable", { status: 404 });

  if (event.status === "draft") {
    // Version in the WHERE: a change committed after the read above must not go public unseen.
    const published = await tx
      .update(events)
      .set({ status: "approved", updatedAt: new Date() })
      .where(and(eq(events.id, eventId), eq(events.version, expectedVersion ?? event.version)))
      .returning({ id: events.id });
    if (published.length === 0) {
      throw new Response("Draft changed", { status: 409, statusText: "version_conflict" });
    }
  }

  await tx.insert(eventRevisions).values({
    eventId,
    schoolId,
    snapshot: event as unknown as Record<string, unknown>,
    decidedBy: actorId,
    decision: event.status === "draft" ? "published" : "edited",
  });
}
