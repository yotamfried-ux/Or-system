"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { clearDevice, forgetWorkout } from "@/lib/device";
import { signOutAction } from "@/app/(auth)/actions";

/** In the trainee's area: what another account left on this device goes. */
export function OnlyThisAccount({ id }: { id: string }) {
  useEffect(() => clearDevice(id), [id]);
  return null;
}

/** On the sign-in screens nobody is signed in: the workout kept for use without a connection must not open. A check-in
 *  draft stays for its account, because a sign-in also ends by itself after eight hours. */
export function SignedOut() {
  useEffect(forgetWorkout, []);
  return null;
}

export function SignOutForm({ children }: { children: React.ReactNode }) {
  const trainee = usePathname().startsWith("/app");
  return <form action={signOutAction} onSubmit={() => { if (trainee) clearDevice(null); }}>{children}</form>;
}
