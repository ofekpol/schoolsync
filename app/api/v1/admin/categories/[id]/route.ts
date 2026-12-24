import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { archiveCategory, replaceCategory } from "@/lib/profile/categories";
import { categoryErrorResponse, invalidInput, requireCategoryAdmin } from "@/lib/profile/api-guard";
import { CategoryInputSchema, ProfileCategorySchema } from "@/lib/validations/profile";
import { PREVIEW, type ConfirmedBy } from "@/lib/rooms/access-loss";
import { isConfirmed, isPreview } from "@/lib/validations/room-access";

type RouteContext = { params: Promise<{ id: string }> };

const IdSchema = z.string().uuid();
const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 });

/** The admin's id when they confirmed that staff lose room permissions (else the change answers 409 with the counts). */
function confirmedBy({ nextUrl: { searchParams } }: NextRequest, staffId: string): ConfirmedBy {
  if (isPreview(searchParams)) return PREVIEW;
  return isConfirmed(searchParams) ? staffId : undefined;
}

/** PUT — replace a category's fields and options (admin). */
export async function PUT(request: NextRequest, { params }: RouteContext): Promise<NextResponse> {
  const { user, response } = await requireCategoryAdmin(true);
  if (response) return response;
  const id = IdSchema.safeParse((await params).id);
  const parsed = CategoryInputSchema.safeParse(await request.json().catch(() => null));
  if (!id.success) return invalidInput();
  if (!parsed.success) return invalidInput(parsed.error.flatten());
  try {
    const category = await replaceCategory(user.schoolId, id.data, parsed.data, confirmedBy(request, user.id));
    if (!category) return notFound();
    return NextResponse.json(ProfileCategorySchema.parse(category), { status: 200 });
  } catch (e) {
    const failure = categoryErrorResponse(e);
    if (failure) return failure;
    throw e;
  }
}

/** DELETE — archive a category; its options and staff labels are kept (admin). */
export async function DELETE(request: NextRequest, { params }: RouteContext): Promise<NextResponse> {
  const { user, response } = await requireCategoryAdmin(true);
  if (response) return response;
  const id = IdSchema.safeParse((await params).id);
  if (!id.success) return invalidInput();
  try {
    const archived = await archiveCategory(user.schoolId, id.data, confirmedBy(request, user.id));
    return archived ? new NextResponse(null, { status: 204 }) : notFound();
  } catch (e) {
    const failure = categoryErrorResponse(e);
    if (failure) return failure;
    throw e;
  }
}
