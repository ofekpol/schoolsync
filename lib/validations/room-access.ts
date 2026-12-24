import { z } from "zod";

/**
 * 409 body when a change would take room permissions away from staff: how many people lose one,
 * and how many upcoming bookings would be canceled because their owner can no longer book.
 */
export const RoomAccessLossSchema = z.object({
  error: z.literal("room_access_loss"),
  staffCount: z.number().int().positive(),
  bookingCount: z.number().int().nonnegative(),
});
export type RoomAccessLoss = Omit<z.infer<typeof RoomAccessLossSchema>, "error">;

const CONFIRM_PARAM = "confirmRoomAccessLoss";
const PREVIEW_PARAM = "previewRoomAccessLoss";

/** `preview`: save nothing, only learn whether staff would lose room permissions. `confirmed`: the admin accepted it. */
export type SaveMode = "preview" | "save" | "confirmed";

/** The same request again, now carrying the admin's confirmation. */
export function withConfirmation(url: string, confirmed: boolean): string {
  return confirmed ? `${url}?${CONFIRM_PARAM}=true` : url;
}

export function withSaveMode(url: string, mode: SaveMode): string {
  return mode === "preview" ? `${url}?${PREVIEW_PARAM}=true` : withConfirmation(url, mode === "confirmed");
}

export function isPreview(params: URLSearchParams): boolean {
  return params.get(PREVIEW_PARAM) === "true";
}

export function isConfirmed(params: URLSearchParams): boolean {
  return params.get(CONFIRM_PARAM) === "true";
}

/** The loss described by an API error body, or null when it is some other error. */
export function parseRoomAccessLoss(body: unknown): RoomAccessLoss | null {
  const parsed = RoomAccessLossSchema.safeParse(body);
  return parsed.success ? { staffCount: parsed.data.staffCount, bookingCount: parsed.data.bookingCount } : null;
}
