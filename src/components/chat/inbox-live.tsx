"use client";
import { useLiveMessages } from "./live";

/** Keeps the conversations list current while it is open. */
export function InboxLive({ newest }: { newest?: string }) {
  useLiveMessages(newest);
  return null;
}
