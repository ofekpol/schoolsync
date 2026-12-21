import type { CategoryInput, ProfileCategory } from "@/lib/validations/profile";
import { parseRoomAccessLoss, withConfirmation, type RoomAccessLoss } from "@/lib/validations/room-access";

export type CategoryErrorKey =
  | "errorSave"
  | "errorDuplicate"
  | "errorLimit"
  | "errorArchive"
  | "errorReorder"
  | "errorRestore"
  | "errorDemo"
  | "errorPermissions";

/** `loss`: the server wants the admin to confirm that staff lose room permissions. */
export type ApiFailure = { ok: false; error: CategoryErrorKey; loss: RoomAccessLoss | null };
export type ApiResult<T> = { ok: true; data: T } | ApiFailure;

const BASE = "/api/v1/admin/categories";

const SERVER_ERRORS: Record<string, CategoryErrorKey> = {
  duplicate_name: "errorDuplicate",
  limit_reached: "errorLimit",
  demo_disabled: "errorDemo",
  permissions_need_admin_assigned: "errorPermissions",
};

async function send<T>(
  url: string,
  method: "POST" | "PUT" | "DELETE",
  fallback: CategoryErrorKey,
  body?: unknown,
): Promise<ApiResult<T>> {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => null);
  if (res?.ok) {
    const data = (res.status === 204 ? undefined : await res.json().catch(() => undefined)) as T;
    return { ok: true, data };
  }
  const payload = (await res?.json().catch(() => null)) as { error?: string } | null;
  return { ok: false, error: SERVER_ERRORS[payload?.error ?? ""] ?? fallback, loss: parseRoomAccessLoss(payload) };
}

export function createCategory(input: CategoryInput) {
  return send<ProfileCategory>(BASE, "POST", "errorSave", input);
}

export function replaceCategory(id: string, input: CategoryInput, confirmed: boolean) {
  return send<ProfileCategory>(withConfirmation(`${BASE}/${id}`, confirmed), "PUT", "errorSave", input);
}

export function archiveCategory(id: string, confirmed: boolean) {
  return send<void>(withConfirmation(`${BASE}/${id}`, confirmed), "DELETE", "errorArchive");
}

export function restoreCategory(id: string) {
  return send<ProfileCategory>(`${BASE}/${id}/restore`, "POST", "errorRestore");
}

export function reorderCategories(ids: string[]) {
  return send<void>(`${BASE}/order`, "PUT", "errorReorder", { ids });
}
