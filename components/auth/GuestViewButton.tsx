import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * "Continue as guest" entry to the public read-only schedule. Shown on every
 * auth surface (login, register, invite) so anyone can view the whole calendar
 * without an account, regardless of how they reached the app.
 */
export function GuestViewButton({
  label,
  className,
  href = "/schedule",
}: {
  label: string;
  className?: string;
  /** A school-specific sign-up link points straight at that school's schedule. */
  href?: `/${string}`;
}) {
  return (
    <Link
      href={href}
      data-testid="guest-view-button"
      className={cn(
        "sg-press inline-flex w-full min-h-11 items-center justify-center rounded-xl px-4 text-sm font-medium text-[var(--sg-ink-mute)] hover:bg-black/[0.04] hover:text-[var(--sg-ink)]",
        className,
      )}
    >
      {label}
    </Link>
  );
}
