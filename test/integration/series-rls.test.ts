import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { withSchool } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { roomBookingSeries, rooms } from "@/lib/db/schema-rooms";
import { shouldSkip, skipIfNoTestDb, testDb, testSchoolA, testSchoolB } from "./setup";

const RULE = { days: [0, 3], intervalWeeks: 1, startDate: "2026-12-06", until: "2026-12-20" };

/** RLS for the two series tables: own rows visible, other school's hidden, cross-school writes refused. */
describe.skipIf(skipIfNoTestDb)("series tables RLS", () => {
  const staffId = randomUUID();
  let roomId: string;
  let eventSeriesId: string;
  let roomSeriesId: string;

  beforeAll(async () => {
    if (shouldSkip()) return;
    await testDb!.insert(schema.staffUsers).values({
      id: staffId, schoolId: testSchoolA, email: `series-rls-${staffId}@test`, fullName: "Series RLS", role: "editor", status: "active",
    });
    await withSchool(testSchoolA, async (tx) => {
      const [room] = await tx.insert(rooms).values({ schoolId: testSchoolA, name: `series-${staffId}` }).returning();
      roomId = room.id;
      const [eventSeries] = await tx
        .insert(schema.eventSeries)
        .values({ schoolId: testSchoolA, createdBy: staffId, ...RULE })
        .returning();
      eventSeriesId = eventSeries.id;
      const [roomSeries] = await tx
        .insert(roomBookingSeries)
        .values({ schoolId: testSchoolA, roomId, staffUserId: staffId, periods: [2], ...RULE })
        .returning();
      roomSeriesId = roomSeries.id;
    });
  });

  afterAll(async () => {
    if (shouldSkip()) return;
    await testDb!.delete(schema.eventSeries).where(eq(schema.eventSeries.id, eventSeriesId));
    await testDb!.delete(rooms).where(eq(rooms.id, roomId));
    await testDb!.delete(schema.staffUsers).where(eq(schema.staffUsers.id, staffId));
  });

  async function counts(schoolId: string) {
    return withSchool(schoolId, async (tx) => ({
      events: (await tx.select().from(schema.eventSeries).where(eq(schema.eventSeries.id, eventSeriesId))).length,
      rooms: (await tx.select().from(roomBookingSeries).where(eq(roomBookingSeries.id, roomSeriesId))).length,
    }));
  }

  it("lets a school read its own series", async () => {
    expect(await counts(testSchoolA)).toEqual({ events: 1, rooms: 1 });
  });

  it("hides another school's series", async () => {
    expect(await counts(testSchoolB)).toEqual({ events: 0, rooms: 0 });
  });

  it("refuses writing school A series from inside school B", async () => {
    await expect(
      withSchool(testSchoolB, (tx) => tx.insert(schema.eventSeries).values({ schoolId: testSchoolA, createdBy: staffId, ...RULE })),
    ).rejects.toThrow();
    await expect(
      withSchool(testSchoolB, (tx) =>
        tx.insert(roomBookingSeries).values({ schoolId: testSchoolA, roomId, staffUserId: staffId, periods: [2], ...RULE }),
      ),
    ).rejects.toThrow();
  });

  it("rejects an interval over 4 weeks, no days, and an end before the start", async () => {
    const bad = [
      { ...RULE, intervalWeeks: 5 },
      { ...RULE, days: [] },
      { ...RULE, until: "2026-12-01" },
    ];
    for (const rule of bad) {
      await expect(
        withSchool(testSchoolA, (tx) => tx.insert(schema.eventSeries).values({ schoolId: testSchoolA, createdBy: staffId, ...rule })),
      ).rejects.toThrow();
    }
  });
});
