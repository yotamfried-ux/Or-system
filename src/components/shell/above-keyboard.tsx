"use client";
import { useEffect } from "react";

/** The keyboard of a phone lies over the lower half of the page. Safari does not always bring the field that is being
 *  written in above it: on a page that has nothing to scroll the field stays behind the keyboard. Then the page does it. */
export function AboveKeyboard() {
  useEffect(() => {
    const seen = window.visualViewport;
    if (!seen) return;
    let timer = 0;
    const look = () => {
      const field = document.activeElement;
      // Without a keyboard, or while the page is enlarged by hand, nothing is moved.
      if (!field?.matches("input,textarea,select") || Math.abs(seen.scale - 1) > .01 || seen.height > document.documentElement.clientHeight - 100) return;
      if (field.getBoundingClientRect().bottom > seen.offsetTop + seen.height) field.scrollIntoView({ block: "center" });
    };
    // The browser goes first.
    const soon = () => { clearTimeout(timer); timer = window.setTimeout(look, 250); };
    seen.addEventListener("resize", soon); document.addEventListener("focusin", soon);
    return () => { clearTimeout(timer); seen.removeEventListener("resize", soon); document.removeEventListener("focusin", soon); };
  }, []);
  return null;
}
