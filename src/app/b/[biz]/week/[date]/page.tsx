import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { ownerOf } from "@/auth";
import { Board } from "@/components/board/board";
import { DemoButton } from "@/components/demo-button";
import { BoardSkeleton, MessagePage } from "@/components/states";
import { clock } from "@/server/clock";
import { LocalDate, weekStartOf } from "@/lib/rules";
import { loadBoard } from "@/server/data";

export const metadata: Metadata = { title: "Week board" };

async function BoardLoader({ params }: { params: Promise<{ biz: string; date: string }> }) {
  const { biz, date } = await params;
  const parsed = LocalDate.safeParse(date);
  if (!parsed.success) notFound();
  // Any date opens the week it belongs to.
  if (weekStartOf(parsed.data) !== parsed.data) redirect(`/b/${biz}/week/${weekStartOf(parsed.data)}`);
  if (!(await ownerOf(biz))) redirect("/signin");

  const data = await loadBoard(biz, parsed.data);
  if (!data) {
    return (
      <MessagePage code="Demo cleared" title="This demo pharmacy has been tidied away" actions={<DemoButton label="Start a fresh demo" />}>
        <p>Demo copies are deleted every night so each visitor starts from the same seeded week. Yours is gone, but a new one takes a second.</p>
      </MessagePage>
    );
  }
  // The key resets undo history and drag state when moving to another week.
  return <Board key={data.weekStart} data={data} today={(await clock()).today} />;
}

export default function WeekPage({ params }: PageProps<"/b/[biz]/week/[date]">) {
  return (
    <Suspense fallback={<BoardSkeleton />}>
      <BoardLoader params={params} />
    </Suspense>
  );
}
