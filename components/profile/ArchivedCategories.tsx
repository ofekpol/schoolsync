"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ArchiveRestore } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ArchivedCategory } from "@/lib/validations/profile";
import type { CategoryErrorKey } from "./categories-api";

interface Props {
  archived: ArchivedCategory[];
  readOnly: boolean;
  /** Restores the category; resolves to what went wrong, or null. */
  onRestore: (id: string) => Promise<CategoryErrorKey | null>;
}

/** Archived categories, folded under the list; restoring first says who gets labels and permissions back. */
export function ArchivedCategories({ archived, readOnly, onRestore }: Props) {
  const t = useTranslations("admin.categories");
  if (archived.length === 0) return null;
  return (
    <details className="mt-4 rounded-lg border border-neutral-200 bg-white">
      <summary className="cursor-pointer px-3 py-2.5 text-sm text-neutral-600 hover:text-neutral-900">
        {t("archivedTitle", { count: archived.length })}
      </summary>
      <ul className="divide-y divide-neutral-100 border-t border-neutral-100">
        {archived.map((row) => (
          <li key={row.id}>
            <ArchivedRow row={row} readOnly={readOnly} onRestore={() => onRestore(row.id)} />
          </li>
        ))}
      </ul>
    </details>
  );
}

function ArchivedRow({ row, readOnly, onRestore }: {
  row: ArchivedCategory;
  readOnly: boolean;
  onRestore: () => Promise<CategoryErrorKey | null>;
}) {
  const t = useTranslations("admin.categories");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<CategoryErrorKey | null>(null);
  const grants = row.holderCount > 0 && row.options.some((option) => option.permissions.length > 0);

  async function restore() {
    setBusy(true);
    setError(await onRestore());
    setBusy(false);
    setConfirming(false);
  }

  return (
    <div className="px-3 py-2">
      <div className="flex min-h-9 items-center gap-2.5">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-neutral-700">{row.name}</p>
          <p className="truncate text-xs text-neutral-600">
            {row.options.map((option) => option.label).join(" · ") || t("noOptions")}
          </p>
        </div>
        {!readOnly && !confirming && (
          <Button size="sm" variant="ghost" className="pointer-coarse:h-10" aria-label={t("restoreNamed", { name: row.name })}
            onClick={() => { setError(null); setConfirming(true); }}>
            <ArchiveRestore aria-hidden="true" />
            {t("restore")}
          </Button>
        )}
      </div>
      {confirming && (
        <div role="alert" className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          <p>{t("restoreWarning", { count: row.holderCount })}</p>
          {grants && <p>{t("restorePermissions")}</p>}
          <div className="flex gap-2">
            <Button size="sm" className="sg-button-primary pointer-coarse:h-10" autoFocus disabled={busy} onClick={restore}>{t("restore")}</Button>
            <Button size="sm" variant="ghost" className="pointer-coarse:h-10" disabled={busy} onClick={() => setConfirming(false)}>{t("cancel")}</Button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="pb-1 text-xs text-destructive">
          {t(error === "errorDuplicate" ? "errorRestoreDuplicate" : error)}
        </p>
      )}
    </div>
  );
}
