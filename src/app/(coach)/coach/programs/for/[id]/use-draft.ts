"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { attempt } from "@/lib/attempt";
import type { Workout } from "@/lib/programs/model";
import type { SavedDraft } from "@/server/programs";
import { openDraft, saveDraft, type Draft } from "../../actions";

export type Doc = { name: string; workouts: Workout[]; deload: boolean };
export type Saving = "saved" | "saving" | "offline" | "changed" | "gone" | "refused";
/** What did not reach the server yet, kept in this browser. It is removed as soon as the server has it. */
type Kept = { base: number; editor: string; doc: Doc };

const at = (id: string) => "or:program:for:" + id;
const read = (id: string): Kept | null => { try { const k = JSON.parse(localStorage.getItem(at(id)) ?? "null") as Kept | null; return k && Array.isArray(k.doc?.workouts) && k.doc.workouts.length ? k : null; } catch { return null; } };
// Storage may be full or refused (private browsing). The work goes on without the copy.
const keep = (id: string, kept: Kept | null) => { try { if (kept) localStorage.setItem(at(id), JSON.stringify(kept)); else localStorage.removeItem(at(id)); } catch { /* see above */ } };
// The last revision this tab saved, only its number. A page that was loaded while that save was on its way shows the draft before it.
const seen = (id: string) => { try { return Number(sessionStorage.getItem(at(id))) || 0; } catch { return 0; } };
const saw = (id: string, revision: number) => { try { sessionStorage.setItem(at(id), String(revision)); } catch { /* see above */ } };
const docOf = ({ name, workouts, deload }: Doc): Doc => ({ name, workouts, deload });

/** The draft of one trainee. Every change is saved to the server by itself, one save at a time. When another device
 *  changed the draft, nothing is written over: the coach chooses which of the two goes on. */
export function useDraft(id: string, loaded: SavedDraft) {
  // A refresh of the page brings the draft again. The one that is being written here goes on.
  const [initial] = useState(loaded);
  const [doc, setDoc] = useState<Doc>(() => docOf(initial));
  const [saving, setSaving] = useState<Saving>("saved"), [message, setMessage] = useState("");
  const latest = useRef(doc), revision = useRef(initial.revision), dirty = useRef(false), stopped = useRef(false);
  const editor = useRef(""), running = useRef<Promise<boolean> | null>(null), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const source = useRef({ source: initial.source, source_program: initial.source_program, source_version: initial.source_version });

  const flush = useCallback((): Promise<boolean> => running.current ??= (async () => {
    clearTimeout(timer.current);
    while (dirty.current && !stopped.current) {
      dirty.current = false;
      setSaving("saving");
      const draft: Draft = { ...latest.current, ...source.current };
      const r = await attempt(() => saveDraft(id, revision.current, editor.current, draft));
      if (r.ok) {
        revision.current = r.data.revision;
        saw(id, r.data.revision);
        if (!dirty.current) keep(id, null);
        continue;
      }
      dirty.current = true;
      if (r.code === "program_draft_changed" || r.code === "program_draft_gone") { stopped.current = true; setSaving(r.code === "program_draft_gone" ? "gone" : "changed"); return false; }
      setMessage(r.message);
      setSaving(r.code === "no_answer" ? "offline" : "refused");
      timer.current = setTimeout(() => void flush(), r.code === "no_answer" ? 5_000 : 30_000);
      return false;
    }
    if (stopped.current) return false;
    setSaving("saved");
    return true;
  })().finally(() => { running.current = null; }), [id]);

  const touch = useCallback((next: Doc) => {
    latest.current = next;
    dirty.current = true;
    setDoc(next);
    keep(id, { base: revision.current, editor: editor.current, doc: next });
    if (stopped.current) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 700);
  }, [id, flush]);
  const edit = useCallback((change: (doc: Doc) => Doc) => touch(change(latest.current)), [touch]);

  /** Shows what the server has, instead of what is on this screen. */
  const take = useCallback((d: SavedDraft) => {
    revision.current = d.revision;
    latest.current = docOf(d);
    source.current = { source: d.source, source_program: d.source_program, source_version: d.source_version };
    setDoc(latest.current);
    setSaving("saved");
  }, []);

  useEffect(() => {
    editor.current = crypto.randomUUID();
    const kept = read(id);
    if (kept) {
      // The server may have the last save although its answer was lost: then this browser wrote that revision itself.
      if (kept.base === initial.revision || kept.editor === initial.editor) touch(kept.doc);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the browser's storage can be read only after mounting
      else { stopped.current = true; dirty.current = true; latest.current = kept.doc; setDoc(kept.doc); setSaving("changed"); }
    } else if (seen(id) > initial.revision) void attempt(() => openDraft(id)).then((r) => {
      // Work that began here meanwhile is not replaced: saving it asks which of the two goes on.
      if (r.ok && r.data && !dirty.current && !stopped.current && !running.current && r.data.revision > revision.current) take(r.data);
    });
    const online = () => { if (dirty.current) void flush(); };
    addEventListener("online", online);
    // Leaving for another page: what was typed in the last moment is sent as well.
    return () => { removeEventListener("online", online); clearTimeout(timer.current); if (dirty.current && !stopped.current) void flush(); };
  }, [id, initial, flush, touch, take]);

  /** After a change elsewhere: go on with what the server has, or with what is on this screen. */
  async function settle(mine: boolean): Promise<boolean> {
    const r = await attempt(() => openDraft(id));
    if (!r.ok) { setMessage(r.message); return false; }
    if (!r.data && !mine) { keep(id, null); return true; }
    const before = latest.current;
    revision.current = r.data?.revision ?? 0;
    stopped.current = false;
    if (mine) { touch(before); return flush(); }
    keep(id, null);
    dirty.current = false;
    take(r.data!);
    return true;
  }
  /** The draft is no longer here: sent, or deleted. */
  const close = () => { stopped.current = true; dirty.current = false; clearTimeout(timer.current); keep(id, null); };
  return { doc, edit, saving, message, flush, settle, close, revision: () => revision.current, source: () => source.current, editor: () => editor.current };
}
