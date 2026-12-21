import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getStaffUser } from "@/lib/auth/session";
import { isDemoUser, signedOutPath } from "@/lib/auth/demo-guard";
import { listCategories } from "@/lib/profile/categories";
import { getStaffOptionIds } from "@/lib/profile/staff-labels";
import { getSchoolById } from "@/lib/db/schools";
import { homePathFor } from "@/lib/services";
import { getProfileAccess, ownCategories } from "@/lib/profile/access";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { ProfileAccessList } from "@/components/profile/ProfileAccessList";
import { ProfileForm } from "@/components/profile/ProfileForm";
import { ProfileIdentity } from "@/components/profile/ProfileIdentity";
import { StaffShell } from "@/components/staff/StaffShell";

/**
 * A staff member's own profile labels. Lives outside the (staff) group, like
 * /auth/change-password, so the profile gate can send people here without a loop:
 * the first visit is a focused standalone screen; once the profile has been saved,
 * the page opens inside the normal staff header (the "פרופיל" link).
 */
export default async function ProfilePage() {
  const user = await getStaffUser();
  if (!user) redirect(await signedOutPath());
  if (user.status === "pending") redirect("/auth/pending");
  if (user.status === "deactivated") redirect("/auth/deactivated");
  if (user.mustChangePassword) redirect("/auth/change-password");
  if (!user.schoolId) redirect("/dashboard");
  const school = await getSchoolById(user.schoolId);
  const services = school?.services ?? ["gantt"];
  const home = homePathFor(services);
  if (isDemoUser(user)) redirect(home);

  const [allCategories, selected, access, t] = await Promise.all([
    listCategories(user.schoolId),
    getStaffOptionIds(user.schoolId, user.id),
    getProfileAccess(user, services),
    getTranslations("profile"),
  ]);
  if (allCategories.length === 0) redirect(home);
  const categories = ownCategories(allCategories, selected);
  // Nothing to fill in when every category is admin-assigned: just show the labels, inside the app.
  const readOnlyOnly = allCategories.every((c) => c.adminAssigned);
  const firstRun = !user.profileCompletedAt && !readOnlyOnly;

  const content = (
    <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-8 sm:pt-12">
      <ProfileIdentity user={user} schoolName={school?.name} />
      {/* On the first visit every other screen leads back here, so there is nothing to link to yet. */}
      {!firstRun && <ProfileAccessList access={access} />}
      {categories.length > 0 && (
        <section aria-labelledby="profile-labels" className="mt-10 sm:mt-12">
          <h2 id="profile-labels"
            className="text-xl font-semibold text-[var(--sg-ink)] sm:text-2xl">
            {t(firstRun ? "firstRunTitle" : "labelsTitle")}
          </h2>
          <p className="mt-1.5 max-w-[60ch] text-sm leading-relaxed text-[var(--sg-ink-mute)]">{t(readOnlyOnly ? "introReadOnly" : "intro")}</p>
          <div className="sg-card mt-5 rounded-2xl">
            <ProfileForm categories={categories} selected={selected} submitUrl="/api/v1/profile"
              variant="page" lockAdminAssigned
              savedHref={firstRun ? home : undefined}
              backHref={firstRun ? undefined : home}
              saveLabel={firstRun ? "saveContinue" : "save"} />
          </div>
        </section>
      )}
    </main>
  );

  if (firstRun) {
    const tNav = await getTranslations("nav");
    return (
      <div className="min-h-[100dvh]">
        {/* The only way out for someone signed in with the wrong account. */}
        <div className="mx-auto flex max-w-3xl justify-end px-4 pt-4">
          <LogoutButton label={tNav("logout")} />
        </div>
        {content}
      </div>
    );
  }
  return <StaffShell user={user} withChat={false}>{content}</StaffShell>;
}
