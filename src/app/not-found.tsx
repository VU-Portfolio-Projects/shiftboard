import type { Metadata } from "next";
import Link from "next/link";
import { MessagePage } from "@/components/states";

export const metadata: Metadata = { title: "Not found" };

export default function NotFound() {
  return (
    <MessagePage
      code="404"
      title="Nothing on the roster at this address"
      actions={
        <>
          <Link href="/" className="btn btn-ink">
            Back to the start
          </Link>
          <Link href="/signin" className="btn">
            Owner sign in
          </Link>
        </>
      }
    >
      <p>The link may be mistyped, the shift may have been deleted, or a staff link may have been retired when someone left.</p>
      <p>If you are staff, ask the owner to send your schedule link again.</p>
    </MessagePage>
  );
}
