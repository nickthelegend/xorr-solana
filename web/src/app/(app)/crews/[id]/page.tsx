"use client";
/** A club's own link (`/crews/<id>`, with `?code=` when it is invite-only): opens that room on the chats screen. */
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";

function ClubLink() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const code = search.get("code");
  useEffect(() => {
    router.replace(`/crews?c=${encodeURIComponent(decodeURIComponent(id))}${code ? `&code=${encodeURIComponent(code)}` : ""}`);
  }, [id, code, router]);
  return <p className="p-6 text-[12px] text-mute">Opening the club…</p>;
}

export default function ClubLinkPage() {
  return (
    <Suspense>
      <ClubLink />
    </Suspense>
  );
}
