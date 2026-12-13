"use client";
import { useActionState } from "react";
import { updatePassword, type PasswordState } from "../../actions";
import { NewPasswordPair } from "@/components/auth/password-field";
import { Icon } from "@/components/ui/icons";

export function UpdateForm({ submit }: { submit: string }) {
  const [state, action, pending] = useActionState<PasswordState, FormData>(updatePassword, {});
  return (
    <form action={action} className="stack" noValidate>
      <NewPasswordPair errors={state.field === "password" ? { password: state.error } : state.field === "confirm" ? { confirm: state.error } : undefined} />
      {state.field === "form" && <p className="banner banner--urgent" role="alert"><Icon name="alert" size={18} />{state.error}</p>}
      <button className="btn btn--primary btn--block auth-submit" type="submit" disabled={pending} aria-busy={pending}>{pending ? "שומרת…" : submit}</button>
    </form>
  );
}
