"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";

/** A closed section with its present value on the line. A link to its id opens it. */
export function Fold({ id, title, value, open = false, className = "panel", children }: { id?: string; title: ReactNode; value?: ReactNode; open?: boolean; className?: string; children: ReactNode }) {
  const box = useRef<HTMLDetailsElement>(null);
  // It opens when there is a reason to, and never closes by itself while someone works in it.
  const [first] = useState(open);
  useEffect(() => { if (open && box.current) box.current.open = true; }, [open]);
  useEffect(() => {
    if (!id) return;
    const look = () => {
      if (location.hash !== `#${id}` || !box.current) return;
      box.current.open = true;
      box.current.scrollIntoView({ block: "start" });
    };
    look();
    addEventListener("hashchange", look);
    return () => removeEventListener("hashchange", look);
  }, [id]);
  return (
    <details ref={box} id={id} open={first} className={`fold ${className}`}>
      <summary><span className="fold__t">{title}</span>{value && <span className="fold__v">{value}</span>}</summary>
      <div className="fold__in stack-sm">{children}</div>
    </details>
  );
}
