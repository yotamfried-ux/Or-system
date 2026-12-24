"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { moved } from "./sections";

/** The server never sees the part of an address after "#". */
export function OldAnchor() {
  const router = useRouter();
  useEffect(() => {
    const key = location.hash.slice(1);
    if (Object.hasOwn(moved, key)) router.replace(`/coach/settings/${moved[key]}#${key}`);
  }, [router]);
  return null;
}
