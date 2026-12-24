import type { StaffUserRecord } from "@/lib/auth/session";

/** Up to two initials from the full name (Hebrew or Latin), else the email's first letter. */
function initials(fullName: string, email: string): string {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  const letters = words.slice(0, 2).map((w) => Array.from(w)[0]).join("");
  return letters || Array.from(email)[0]?.toUpperCase() || "?";
}

/** Who this profile belongs to: monogram, name, email and school. */
export function ProfileIdentity({ user, schoolName }: { user: StaffUserRecord; schoolName?: string }) {
  return (
    <header className="flex items-center gap-4 sm:gap-6">
      <span aria-hidden
        className="grid size-16 shrink-0 place-items-center rounded-full bg-[var(--sg-studio-blue-soft)] text-2xl font-bold text-[var(--sg-accent-ink)] ring-4 ring-[var(--sg-surface)] shadow-[0_6px_16px_rgb(37_99_235_/_14%)] sm:size-20 sm:text-3xl">
        {initials(user.fullName, user.email)}
      </span>
      <div className="min-w-0">
        <h1 className="truncate text-2xl font-bold leading-tight text-[var(--sg-ink)] text-balance sm:text-4xl">
          {user.fullName || user.email}
        </h1>
        <p className="mt-1 truncate text-sm text-[var(--sg-ink-mute)]">
          <bdi>{user.email}</bdi>
        </p>
        {schoolName && <p className="mt-0.5 truncate text-sm text-[var(--sg-ink-mute)]">{schoolName}</p>}
      </div>
    </header>
  );
}
