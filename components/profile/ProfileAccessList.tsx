import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { CalendarDays, ChevronLeft, DoorOpen, Users, type LucideIcon } from "lucide-react";
import { formatGradeLabel } from "@/lib/grades";
import type { ProfileAccess } from "@/lib/profile/access";

interface Row {
  href: "/dashboard" | "/rooms" | "/admin/staff";
  icon: LucideIcon;
  /** The screen, then what the person can do there. */
  parts: string[];
}

/** What the person can do, as links to the screens where they do it. */
export function ProfileAccessList({ access }: { access: ProfileAccess }) {
  const t = useTranslations("profile.access");
  const locale = useLocale();
  const { calendar, rooms, staff } = access;
  const rows: Row[] = [];
  if (calendar) {
    const { edit, grades, types } = calendar;
    const scope = [
      ...(grades.length > 0 ? [t("grades", { count: grades.length, grades: grades.map(formatGradeLabel).join(", ") })] : []),
      ...(types.length > 0 ? [types.map((type) => (locale === "en" && type.labelEn) || type.labelHe).join(", ")] : []),
    ];
    rows.push({ href: "/dashboard", icon: CalendarDays, parts: [t("calendar"), t(edit ? "edit" : "view"), ...scope] });
  }
  if (rooms) rows.push({ href: "/rooms", icon: DoorOpen, parts: [t("rooms"), t(rooms)] });
  if (staff) rows.push({ href: "/admin/staff", icon: Users, parts: [t("staff"), t("manage")] });
  if (rows.length === 0) return null;
  return (
    <ul aria-label={t("label")} className="sg-card mt-6 divide-y divide-[var(--sg-hairline-2)] overflow-hidden rounded-2xl">
      {rows.map(({ href, icon: Icon, parts: [screen, ...powers] }) => (
        <li key={href}>
          <Link href={href}
            className="flex min-h-14 items-center gap-3 px-5 py-3 text-sm transition-colors hover:bg-[var(--sg-hairline-2)] focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-[var(--sg-studio-blue)] sm:px-7">
            <Icon aria-hidden className="size-5 shrink-0 text-[var(--sg-studio-blue)]" />
            <span className="min-w-0 grow">
              <span className="font-semibold text-[var(--sg-ink)]">{screen}</span>
              <span className="text-[var(--sg-ink-mute)]">{powers.map((power) => ` · ${power}`).join("")}</span>
            </span>
            <ChevronLeft aria-hidden className="size-4 shrink-0 text-[var(--sg-ink-soft)] ltr:rotate-180" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
