"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { LogIn } from "lucide-react";

type Status = "idle" | "entering" | "already" | "error";

/** Enters the school as its "EduSolutions support" admin (app/api/v1/platform/schools/[id]/enter). */
export function EnterSchoolButton({ schoolId }: { schoolId: string }) {
  const t = useTranslations("platform.acting");
  const [status, setStatus] = useState<Status>("idle");

  async function enter() {
    setStatus("entering");
    const response = await fetch(`/api/v1/platform/schools/${schoolId}/enter`, { method: "POST" }).catch(() => null);
    if (response?.ok) {
      window.location.assign("/dashboard");
      return;
    }
    setStatus(response?.status === 409 ? "already" : "error");
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={enter}
        disabled={status === "entering"}
        className="inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-sm hover:bg-neutral-100"
      >
        <LogIn className="size-4" aria-hidden />
        {t("enter")}
      </button>
      {(status === "already" || status === "error") && (
        <span role="alert" className="text-sm text-red-700">
          {t(status === "already" ? "alreadyActing" : "enterFailed")}
        </span>
      )}
    </span>
  );
}
