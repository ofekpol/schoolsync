import { redirect } from "next/navigation";
import { getStaffUser } from "@/lib/auth/session";
import { requireService } from "@/lib/auth/service-guard";
import { listReviewDrafts } from "@/lib/events/draft-review";
import { DraftReview } from "@/components/drafts/DraftReview";

/** The signed-in teacher's own drafts on one screen, to check and publish together. */
export default async function DraftsPage() {
  const user = await getStaffUser();
  if (!user || !user.schoolId) redirect("/");
  await requireService(user, "gantt");
  if (user.role === "viewer") redirect("/dashboard");

  const drafts = await listReviewDrafts({ id: user.id, schoolId: user.schoolId, role: user.role });
  return <DraftReview drafts={drafts} />;
}
