import { z } from "zod";
import { MAX_PERIODS_PER_DAY } from "@/lib/rooms/week-schema";
import { RecurrenceSchema } from "@/lib/validations/recurrence";

const MAX_ROOM_NAME = 60;
const MAX_SLOT_LABEL = 60;
const MAX_BOOKING_NOTE = 200;
const MAX_ROOMS = 200;
/** Most booking groups one bulk cancel takes: a full year of daily bookings fits. */
export const MAX_BULK_CANCEL = 500;

export const RoomIdSchema = z.string().uuid();
export const DateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  // Round-trip: Date.parse rolls "2026-02-30" over to March instead of failing.
  .refine((d) => {
    const parsed = new Date(`${d}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === d;
  });
export const PeriodSchema = z.number().int().min(1).max(MAX_PERIODS_PER_DAY);
const DaySchema = z.number().int().min(0).max(6);

export const RoomNameInputSchema = z.object({ name: z.string().trim().min(1).max(MAX_ROOM_NAME) });
export const RoomOrderSchema = z.object({ ids: z.array(RoomIdSchema).max(MAX_ROOMS) });

export const RoomSchema = z.object({ id: z.string().uuid(), name: z.string(), sortOrder: z.number().int() });
export type Room = z.infer<typeof RoomSchema>;

export const SlotInputSchema = z.object({
  day: DaySchema,
  period: PeriodSchema,
  label: z.string().trim().min(1).max(MAX_SLOT_LABEL),
  staffUserId: z.string().uuid().nullable().optional(),
  /**
   * What to do with upcoming bookings a new fixed use would cover, after a 409 `slot_has_bookings` listed
   * them: cancel them, or keep them and free the fixed use on their dates. A booking not in `groupIds`
   * (made since) is asked about again.
   */
  bookings: z
    .object({ action: z.enum(["cancel", "keep"]), groupIds: z.array(z.string().uuid()).max(MAX_BULK_CANCEL) })
    .optional(),
});

export const WeeklySlotSchema = z.object({
  id: z.string().uuid(),
  day: z.number().int(),
  period: z.number().int(),
  label: z.string(),
  staffUserId: z.string().uuid().nullable(),
  staffName: z.string().nullable(),
  releasedDates: z.array(z.string()),
});
export const SlotsResponseSchema = z.object({ slots: z.array(WeeklySlotSchema) });

export const BookingInputSchema = z.object({
  roomId: RoomIdSchema,
  date: DateSchema,
  periods: z
    .array(PeriodSchema)
    .min(1)
    .max(MAX_PERIODS_PER_DAY)
    .transform((periods) => [...periods].sort((a, b) => a - b))
    .refine((periods) => periods.every((p, i) => i === 0 || p === periods[i - 1] + 1), {
      message: "periods_not_consecutive",
    }),
  note: z.string().trim().max(MAX_BOOKING_NOTE).nullable().optional(),
  recurrence: RecurrenceSchema.optional(),
});

/** PATCH /rooms/bookings/[groupId]: one booking's periods and note (its room and date stay). */
export const BookingUpdateSchema = BookingInputSchema.pick({ periods: true, note: true });

/** PUT /rooms/series/[id]: the series' new start date, periods, note and rule (the room stays). */
export const SeriesUpdateSchema = BookingInputSchema.omit({ roomId: true }).extend({ recurrence: RecurrenceSchema });

/** POST /rooms/series/preview: the dates a repeat would book; `seriesId` when editing that series. */
export const SeriesPreviewSchema = BookingInputSchema.omit({ note: true }).extend({
  recurrence: RecurrenceSchema,
  seriesId: z.string().uuid().optional(),
});

export const SeriesPreviewResponseSchema = z.object({
  booked: z.array(z.string()),
  skipped: z.array(
    z.object({ date: z.string(), reason: z.enum(["not_in_week", "period_over", "slot_taken", "booked"]) }),
  ),
});
export const BookSeriesResponseSchema = SeriesPreviewResponseSchema.extend({ seriesId: z.string().uuid() });

export const SeriesRuleSchema = z.object({
  id: z.string().uuid(),
  roomId: z.string().uuid(),
  startDate: z.string(),
  periods: z.array(z.number().int()),
  note: z.string().nullable(),
  days: z.array(z.number().int()),
  intervalWeeks: z.number().int(),
  until: z.string(),
  canceledDates: z.array(z.string()),
  later: z.object({ date: z.string(), periods: z.array(z.number().int()), note: z.string().nullable() }).nullable(),
});

/** DELETE /rooms/bookings/[groupId]?scope=: this date, this date and later ones, or the whole series. */
export const CancelScopeSchema = z.enum(["one", "following", "series"]);

const MyBookingSchema = z.object({
  groupId: z.string().uuid(),
  seriesId: z.string().uuid().nullable(),
  roomId: z.string().uuid(),
  roomName: z.string(),
  date: z.string(),
  periods: z.array(z.number().int()),
  note: z.string().nullable(),
});
export const MyBookingsResponseSchema = z.object({ bookings: z.array(MyBookingSchema) });

export const BulkCancelSchema = z.object({
  groupIds: z.array(RoomIdSchema).min(1).max(MAX_BULK_CANCEL).refine((ids) => new Set(ids).size === ids.length),
});
export const BulkCancelResponseSchema = z.object({ canceled: z.number().int().nonnegative() });

const CellSchema = z.discriminatedUnion("state", [
  z.object({ period: z.number().int(), state: z.literal("free"), released: z.boolean(), over: z.boolean() }),
  z.object({
    period: z.number().int(),
    state: z.literal("weekly"),
    slotId: z.string().uuid(),
    label: z.string(),
    staffName: z.string().nullable(),
    over: z.boolean(),
  }),
  z.object({
    period: z.number().int(),
    state: z.literal("booked"),
    groupId: z.string().uuid(),
    seriesId: z.string().uuid().nullable().optional(),
    staffName: z.string(),
    note: z.string().nullable(),
    mine: z.boolean(),
    over: z.boolean(),
  }),
]);

export const DayViewSchema = z.object({
  date: z.string(),
  periods: z.array(z.object({ period: z.number().int(), start: z.string(), end: z.string() })),
  rooms: z.array(z.object({ id: z.string().uuid(), name: z.string(), cells: z.array(CellSchema) })),
});

/** `?date=&periods=3,4&free=1&q=&mine=1` from the URL (API and the /rooms page). */
export const DayQuerySchema = z.object({
  date: DateSchema.optional(),
  periods: z
    .string()
    .regex(/^\d{1,2}(,\d{1,2})*$/)
    .transform((s) => s.split(",").map(Number))
    .pipe(z.array(PeriodSchema))
    .optional(),
  free: z.literal("1").optional(),
  q: z.string().trim().max(MAX_ROOM_NAME).optional(),
  mine: z.literal("1").optional(),
});
