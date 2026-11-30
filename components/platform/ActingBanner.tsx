"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ShieldCheck } from "lucide-react";
import { ACT_HEADER } from "@/lib/auth/act-session";

const CHANNEL = "ss-platform-act";

interface ActingBannerProps {
  schoolName: string;
  sessionId: string;
}

/** Same-origin /api/v1 requests get the acting session id; middleware rejects stale ones (409). */
function installActHeader(sessionId: string): () => void {
  const original = window.fetch;
  window.fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin !== window.location.origin || !url.pathname.startsWith("/api/v1/")) return original(input, init);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set(ACT_HEADER, sessionId);
    return original(input, { ...init, headers });
  };
  return () => {
    window.fetch = original;
  };
}

/**
 * Strip on every page while a platform admin acts as a school's support admin.
 * Other tabs reload when the acting session starts, changes or ends.
 */
export function ActingBanner({ schoolName, sessionId }: ActingBannerProps) {
  const t = useTranslations("platform.acting");
  const [leaving, setLeaving] = useState(false);
  const channelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    const restore = installActHeader(sessionId);
    const channel = "BroadcastChannel" in window ? new BroadcastChannel(CHANNEL) : null;
    channelRef.current = channel;
    channel?.postMessage(sessionId);
    if (channel) {
      channel.onmessage = (event: MessageEvent<string | null>) => {
        if (event.data !== sessionId) window.location.reload();
      };
    }
    return () => {
      restore();
      channel?.close();
    };
  }, [sessionId]);

  async function exit() {
    setLeaving(true);
    const response = await fetch("/api/v1/platform/schools/current/enter", { method: "DELETE" }).catch(() => null);
    if (!response?.ok) {
      setLeaving(false);
      return;
    }
    // Post through this banner's own channel: a second channel in this tab would hear it and reload over the navigation.
    channelRef.current?.postMessage(null);
    window.location.assign("/platform/schools");
  }

  return (
    <div
      role="note"
      className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-b border-sky-300 bg-sky-50 px-4 py-2 text-sm text-sky-950 print:hidden"
    >
      <span className="inline-flex items-center gap-2">
        <ShieldCheck aria-hidden className="size-4 shrink-0" />
        {t("banner", { school: schoolName })}
      </span>
      <button
        type="button"
        onClick={exit}
        disabled={leaving}
        className="font-medium underline underline-offset-4"
      >
        {t("exit")}
      </button>
    </div>
  );
}
