"use client";

import { useEffect, useState } from "react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { StaffDialog } from "@/components/admin/staff-ui";

/** The other in-app page a plain click on a link would go to; null for new tabs, this page, other sites and non-links. */
function inAppTarget(event: MouseEvent): string | null {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
  if (!link || link.target === "_blank" || link.hasAttribute("download")) return null;
  const url = new URL(link.href);
  if (url.pathname === window.location.pathname) return null;
  return url.origin === window.location.origin ? `${url.pathname}${url.search}${url.hash}` : null;
}

/**
 * Mounted while there are unsaved changes: asks before a link leaves the page, and the browser asks on closing.
 * shortcut: the browser's Back button is not caught, since Next has no way to block it; add it when the router does.
 */
export function LeaveGuard() {
  const t = useTranslations("rooms");
  const router = useRouter();
  const [leavingTo, setLeavingTo] = useState<string | null>(null);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    // On window and in the capture phase, so it runs before the link's own handler.
    const ask = (event: MouseEvent) => {
      const target = inAppTarget(event);
      if (!target) return;
      event.preventDefault();
      event.stopPropagation();
      setLeavingTo(target);
    };
    window.addEventListener("beforeunload", warn);
    window.addEventListener("click", ask, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("click", ask, true);
    };
  }, []);

  if (!leavingTo) return null;
  return (
    <StaffDialog titleId="leave-hours-title" title={t("manage.leaveTitle")} closeLabel={t("manage.leaveNo")} size="md" onClose={() => setLeavingTo(null)}>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={() => setLeavingTo(null)} className="sg-button-primary h-10 rounded-lg px-4 text-sm font-semibold">
          {t("manage.leaveNo")}
        </button>
        <button type="button" onClick={() => router.push(leavingTo as Route)} className="h-10 rounded-lg px-3 text-sm font-medium text-red-700 hover:bg-red-50">
          {t("manage.leaveYes")}
        </button>
      </div>
    </StaffDialog>
  );
}
