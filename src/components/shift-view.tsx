import { notFound, redirect } from "next/navigation";
import { ownerOf } from "@/auth";
import { loadShift } from "@/server/data";
import { ShiftEditor } from "./shift-editor";

/** Shared by the modal and the full page: checks the owner, loads the shift, renders the form. */
export async function ShiftView({ params, mode }: { params: Promise<{ biz: string; date: string; id: string }>; mode: "modal" | "page" }) {
  const { biz, date, id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  if (!(await ownerOf(biz))) redirect("/signin");
  const data = await loadShift(biz, id);
  if (!data) notFound();
  return <ShiftEditor key={`${id}:${data.shift.startsAt}:${data.shift.endsAt}`} biz={biz} boardHref={`/b/${biz}/week/${date}`} shift={data.shift} people={data.people} roles={data.roles} mode={mode} />;
}
