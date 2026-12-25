"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { attempt } from "@/lib/attempt";
import { Icon } from "@/components/ui/icons";
import { useUndo } from "@/components/ui/undo-bar";
import { setReusable } from "../actions";

export function ReuseButton({ id, name, reusable }: { id: string; name: string; reusable: boolean }) {
  const router = useRouter(), undo = useUndo();
  const [problem, setProblem] = useState(""), [pending, start] = useTransition();
  return <><button type="button" className="btn btn--quiet" disabled={pending} onClick={() => start(async () => {
    setProblem("");
    const r = await attempt(() => setReusable(id, !reusable));
    if (!r.ok) return setProblem(r.message);
    undo({ text: reusable ? `״${name}״ הוסרה מהרשימה לשימוש חוזר` : `״${name}״ נשמרה לשימוש חוזר`, undo: () => setReusable(id, reusable) });
    router.refresh();
  })}><Icon name={reusable ? "x" : "star"} />{reusable ? "הסרה משימוש חוזר" : "שמירה לשימוש חוזר"}</button>
    {problem && <p className="banner banner--urgent" role="alert"><Icon name="alert" />{problem}</p>}</>;
}
