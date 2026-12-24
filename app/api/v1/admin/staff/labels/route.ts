import { NextRequest, NextResponse } from "next/server";
import { invalidInput, labelsSavedResponse, requireCategoryAdmin } from "@/lib/profile/api-guard";
import { addLabelToStaff } from "@/lib/profile/staff-labels";
import { AddLabelSchema } from "@/lib/validations/profile";
import { isConfirmed } from "@/lib/validations/room-access";

/**
 * POST { optionId, staffIds } — an admin adds one admin-assigned label to several staff of their school.
 * All or nothing. 409 `room_access_loss` when replacing a single-choice label takes room permissions
 * away, unless `?confirmRoomAccessLoss=true`.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const { user, response } = await requireCategoryAdmin(true);
  if (response) return response;
  const parsed = AddLabelSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalidInput(parsed.error.flatten());
  const { optionId, staffIds } = parsed.data;
  return labelsSavedResponse(
    addLabelToStaff(user.schoolId, optionId, staffIds, {
      actorStaffId: user.id,
      actorAuthId: user.actingAuthUserId,
      confirmed: isConfirmed(request.nextUrl.searchParams),
    }),
  );
}
