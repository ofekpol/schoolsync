import { getTranslations } from "next-intl/server";

const ROWS = Array.from({ length: 5 });
const COLS = Array.from({ length: 6 });

/** Rooms loading state: a rooms × periods skeleton under the rooms title. */
export async function RoomsLoading() {
  const t = await getTranslations("rooms");
  return (
    <main className="space-y-6 px-4 pb-12 pt-6 md:px-6">
      <div role="status" aria-live="polite" className="space-y-2">
        <p className="text-2xl font-bold text-neutral-900">{t("title")}</p>
        <p className="text-sm text-neutral-500">{t("loading")}</p>
      </div>
      <div aria-hidden="true" className="sg-card space-y-2 rounded-2xl p-3">
        {ROWS.map((_, row) => (
          <div key={row} className="grid grid-cols-[8rem_repeat(6,minmax(0,1fr))] gap-1">
            <span className="sg-skel h-12" />
            {COLS.map((__, col) => <span key={col} className="sg-skel h-12" />)}
          </div>
        ))}
      </div>
    </main>
  );
}
