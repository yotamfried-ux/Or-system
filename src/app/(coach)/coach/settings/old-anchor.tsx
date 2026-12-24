"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { moved } from "./sections";

/** The server never sees the part of an address after "#". */
export function OldAnchor() {
  const router = useRouter();
  useEffect(() => {
    const look = () => {
      const key = location.hash.slice(1);
      if (Object.hasOwn(moved, key)) router.replace(`/coach/settings/${moved[key]}#${key}`);
    };
    look();
    addEventListener("hashchange", look);
    return () => removeEventListener("hashchange", look);
  }, [router]);
  return null;
}
