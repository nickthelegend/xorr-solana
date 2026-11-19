"use client";
/** A crew's own link (`/crews/<id>`): opens that room on the crews screen. */
import { useParams, useRouter } from "next/navigation";
import { useEffect } from "react";

export default function CrewLink() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  useEffect(() => {
    router.replace(`/crews?c=${encodeURIComponent(decodeURIComponent(id))}`);
  }, [id, router]);
  return <p className="p-6 text-[12px] text-mute">Opening the crew…</p>;
}
