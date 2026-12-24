import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { restoreCategory } from "@/lib/profile/categories";
import { categoryErrorResponse, invalidInput, requireCategoryAdmin } from "@/lib/profile/api-guard";
import { ProfileCategorySchema } from "@/lib/validations/profile";

type RouteContext = { params: Promise<{ id: string }> };

/** POST — bring an archived category back with the labels staff held in it (admin). 409 name taken, 422 at the limit. */
export async function POST(_request: NextRequest, { params }: RouteContext): Promise<NextResponse> {
  const { user, response } = await requireCategoryAdmin(true);
  if (response) return response;
  const id = z.string().uuid().safeParse((await params).id);
  if (!id.success) return invalidInput();
  try {
    const category = await restoreCategory(user.schoolId, id.data, {
      actorStaffId: user.id,
      actorAuthId: user.actingAuthUserId,
    });
    if (!category) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(ProfileCategorySchema.parse(category), { status: 200 });
  } catch (e) {
    const failure = categoryErrorResponse(e);
    if (failure) return failure;
    throw e;
  }
}
