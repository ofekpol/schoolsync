import "server-only";
import { and, gte, inArray, isNull, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { withSchool } from "@/lib/db/client";
import { getSchoolById } from "@/lib/db/schools";
import { roomBookingSeries, roomBookings } from "@/lib/db/schema-rooms";
import { jerusalemDateString } from "@/lib/datetime";
import { loadStaffPermissions, type Permission } from "@/lib/permissions";
import { hasService } from "@/lib/services";
import { RoomAccessLossSchema, type RoomAccessLoss } from "@/lib/validations/room-access";
import { RoomsError } from "./errors";
import { upcomingBookings, type Tx } from "./week";

/** Thrown (rolling the change back) when staff would lose room permissions and no admin confirmed it. */
export class RoomAccessLossError extends Error {
  constructor(readonly loss: RoomAccessLoss) {
    super("room_access_loss");
    this.name = "RoomAccessLossError";
  }
}

/** In place of the confirming admin's id: run the change, report what it would take away, save nothing. */
export const PREVIEW = Symbol("preview");
export type ConfirmedBy = string | typeof PREVIEW | undefined;

/** Thrown to roll back a preview in which nobody loses anything. */
class HarmlessPreview extends Error {}

/** 409 `room_access_loss` with the counts, 204 for a preview without a loss; null for any other error. */
export function roomAccessLossResponse(error: unknown): NextResponse | null {
  if (error instanceof HarmlessPreview) return new NextResponse(null, { status: 204 });
  if (!(error instanceof RoomAccessLossError)) return null;
  return NextResponse.json(RoomAccessLossSchema.parse({ error: "room_access_loss", ...error.loss }), { status: 409 });
}

const lockKey = (schoolId: string) => sql`hashtextextended(${`room-access:${schoolId}`}, 0)`;

type Powers = Map<string, ReadonlySet<Permission>>;

function whoLost(before: Powers, after: Powers): { any: string[]; booking: string[] } {
  const losers = (permission: Permission) =>
    [...before].filter(([id, held]) => held.has(permission) && !after.get(id)?.has(permission)).map(([id]) => id);
  const booking = losers("rooms.book");
  return { any: [...new Set([...booking, ...losers("rooms.manage")])], booking };
}

async function countUpcoming(tx: Tx, schoolId: string, staffIds: string[], now: Date): Promise<number> {
  if (staffIds.length === 0) return 0;
  const rows = await tx
    .selectDistinct({ groupId: roomBookings.groupId })
    .from(roomBookings)
    .where(and(inArray(roomBookings.staffUserId, staffIds), await upcomingBookings(tx, schoolId, now)));
  return rows.length;
}

/**
 * THE POLICY for people who can no longer book: their upcoming bookings are canceled and their running
 * series closed. To keep the bookings instead (e.g. flag them for a room manager), change only this.
 */
async function releaseRooms(tx: Tx, schoolId: string, staffIds: string[], confirmedBy: string, now: Date): Promise<void> {
  if (staffIds.length === 0) return;
  await tx
    .update(roomBookings)
    .set({ canceledAt: now, canceledBy: confirmedBy })
    .where(and(inArray(roomBookings.staffUserId, staffIds), await upcomingBookings(tx, schoolId, now)));
  await tx
    .update(roomBookingSeries)
    .set({ canceledAt: now })
    .where(
      and(
        inArray(roomBookingSeries.staffUserId, staffIds),
        isNull(roomBookingSeries.canceledAt),
        gte(roomBookingSeries.until, jerusalemDateString(now)),
      ),
    );
}

/**
 * First step of every transaction that books a room: throws `no_permission` unless `staffId` can still book.
 * The route checked before the transaction; the shared lock keeps a revocation from slipping in between
 * and missing the new booking.
 */
export async function assertCanBook(tx: Tx, schoolId: string, staffId: string): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock_shared(${lockKey(schoolId)})`);
  if (!(await loadStaffPermissions(tx)).get(staffId)?.has("rooms.book")) throw new RoomsError("no_permission");
}

/**
 * `withSchool` for any write that can take room permissions away (labels, categories, role, status).
 * Compares everyone's permissions before and after `change`, so a caller never has to predict the effect.
 * If someone loses one, throws RoomAccessLossError unless `confirmedBy` (the admin's staff id) is given;
 * then their rooms are released in the same transaction. With PREVIEW it always throws, so nothing is saved.
 * `finalize` runs last, for a side effect outside the database that a rollback cannot undo.
 */
export async function withRoomAccessCheck<T>(
  schoolId: string,
  confirmedBy: ConfirmedBy,
  change: (tx: Tx) => Promise<T>,
  finalize?: () => Promise<void>,
): Promise<T> {
  // `schools` is not readable inside withSchool.
  const school = await getSchoolById(schoolId);
  const hasRooms = school !== null && hasService(school, "rooms");
  return withSchool(schoolId, async (tx) => {
    if (!hasRooms) {
      const result = await change(tx);
      if (confirmedBy === PREVIEW) throw new HarmlessPreview();
      await finalize?.();
      return result;
    }
    // One such change per school at a time: two that each remove one of a person's two rights must see each other.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${lockKey(schoolId)})`);
    const before = await loadStaffPermissions(tx);
    const result = await change(tx);
    const lost = whoLost(before, await loadStaffPermissions(tx));
    if (lost.any.length > 0) {
      const now = new Date();
      if (!confirmedBy || confirmedBy === PREVIEW) {
        const bookingCount = await countUpcoming(tx, schoolId, lost.booking, now);
        throw new RoomAccessLossError({ staffCount: lost.any.length, bookingCount });
      }
      await releaseRooms(tx, schoolId, lost.booking, confirmedBy, now);
    }
    if (confirmedBy === PREVIEW) throw new HarmlessPreview();
    await finalize?.();
    return result;
  });
}
