import type { Route } from "next";
import { notFound, redirect } from "next/navigation";
import { DateSchema, PeriodSchema, RoomIdSchema } from "@/lib/validations/rooms";

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ date?: string; period?: string }>;
}

/** An old link to one room: the board, with that room's panel open. The board checks who may see it. */
export default async function RoomDayPage({ params, searchParams }: PageProps) {
  const id = RoomIdSchema.safeParse((await params).id);
  if (!id.success) notFound();
  const search = await searchParams;
  const date = DateSchema.safeParse(search.date).data;
  const period = PeriodSchema.safeParse(Number(search.period)).data;
  const query = new URLSearchParams({ room: id.data, ...(date && { date }), ...(period && { period: String(period) }) });
  redirect(`/rooms?${query}` as Route);
}
