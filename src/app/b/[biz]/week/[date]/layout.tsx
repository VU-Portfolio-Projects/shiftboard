import { Suspense } from "react";

/**
 * The board and, in a parallel slot, the shift editor. Opening a shift from the board is
 * intercepted into `modal`; opening the same URL directly renders the full page as `children`.
 */
export default function WeekLayout({ children, modal }: LayoutProps<"/b/[biz]/week/[date]">) {
  return (
    <>
      {children}
      <Suspense fallback={null}>{modal}</Suspense>
    </>
  );
}
