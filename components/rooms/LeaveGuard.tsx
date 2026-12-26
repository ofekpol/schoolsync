"use client";

import { useEffect, useRef, useState } from "react";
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

/** The parts of the browser's Navigation API used here; not in TypeScript's DOM types yet. */
interface TraverseEvent extends Event {
  navigationType: string;
  destination: { key: string; url: string };
}
interface NavigationApi extends EventTarget {
  traverseTo: (key: string) => void;
}
const navigationApi = () => (window as unknown as { navigation?: NavigationApi }).navigation;

type Leaving = { href: string } | { historyKey: string };

/**
 * Mounted while there are unsaved changes: asks before a link or the browser's Back leaves the page, and the
 * browser asks on closing.
 * shortcut: browsers without the Navigation API don't ask on Back; nothing to do until they have it.
 */
export function LeaveGuard() {
  const t = useTranslations("rooms");
  const router = useRouter();
  const [leavingTo, setLeavingTo] = useState<Leaving | null>(null);
  const letGo = useRef(false);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    // On window and in the capture phase, so it runs before the link's own handler.
    const ask = (event: MouseEvent) => {
      const target = inAppTarget(event);
      if (!target) return;
      event.preventDefault();
      event.stopPropagation();
      setLeavingTo({ href: target });
    };
    const askOnBack = (event: Event) => {
      const { navigationType, destination } = event as TraverseEvent;
      if (letGo.current || navigationType !== "traverse" || !event.cancelable) return;
      if (new URL(destination.url).pathname === window.location.pathname) return;
      event.preventDefault();
      setLeavingTo({ historyKey: destination.key });
    };
    const navigation = navigationApi();
    navigation?.addEventListener("navigate", askOnBack);
    window.addEventListener("beforeunload", warn);
    window.addEventListener("click", ask, true);
    return () => {
      navigation?.removeEventListener("navigate", askOnBack);
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("click", ask, true);
    };
  }, []);

  if (!leavingTo) return null;
  const leave = () => {
    letGo.current = true;
    if ("href" in leavingTo) router.push(leavingTo.href as Route);
    else navigationApi()?.traverseTo(leavingTo.historyKey);
  };
  return (
    <StaffDialog titleId="leave-hours-title" title={t("manage.leaveTitle")} closeLabel={t("manage.leaveNo")} size="md" onClose={() => setLeavingTo(null)}>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={() => setLeavingTo(null)} className="sg-button-primary h-10 rounded-lg px-4 text-sm font-semibold">
          {t("manage.leaveNo")}
        </button>
        <button type="button" onClick={leave} className="h-10 rounded-lg px-3 text-sm font-medium text-red-700 hover:bg-red-50">
          {t("manage.leaveYes")}
        </button>
      </div>
    </StaffDialog>
  );
}
