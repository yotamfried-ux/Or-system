"use client";
import { createContext, useContext, useState, type ReactNode } from "react";

const Outcome = createContext<(text: string) => void>(() => {});
/** Reports a success of a form that the refreshed page then replaces, so the message must outlive the form. */
export const useOutcome = () => useContext(Outcome);

export function OutcomeArea({ children }: { children: ReactNode }) {
  const [text, setText] = useState("");
  return (
    <Outcome.Provider value={setText}>
      {text && <p className="banner banner--ok" style={{ marginBottom: 16 }} role="status">{text}</p>}
      {children}
    </Outcome.Provider>
  );
}
