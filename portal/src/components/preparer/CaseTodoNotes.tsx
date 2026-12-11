// Per-case to-do list + private case notes — preparer dashboard.
// Real data only: GET / POST / PATCH / DELETE
// /api/preparer-case-notes for the open assigned case. Case notes
// are PROVIDER-ONLY: never shown to the client or family. A failed
// read or write is said out loud — nothing is ever shown as saved
// when it was not.
"use client";

import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";

interface CaseNote {
  id: string;
  body: string;
  createdAt: string;
}

interface CaseTodo {
  id: string;
  label: string;
  dueDate: string | null;
  isDone: boolean;
}

async function bearerToken(): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session?.access_token ?? null;
}

export default function CaseTodoNotes({
  caseId,
  caseLabel,
}: {
  caseId: string | null;
  caseLabel?: string;
}) {
  const [notes, setNotes] = useState<CaseNote[]>([]);
  const [todos, setTodos] = useState<CaseTodo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [writeError, setWriteError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newTodo, setNewTodo] = useState("");
  const [newDue, setNewDue] = useState("");
  const [newNote, setNewNote] = useState("");

  const load = useCallback(async () => {
    if (!caseId) return;
    setLoading(true);
    setError(null);
    try {
      const token = await bearerToken();
      if (!token) {
        setError("Sign in first — your to-dos and notes could not be read, so nothing is shown as saved.");
        return;
      }
      const res = await fetch(apiUrl(`/api/preparer-case-notes?caseId=${encodeURIComponent(caseId)}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = (await res.json()) as { ok?: boolean; notes?: CaseNote[]; todos?: CaseTodo[] };
      if (!res.ok || !body.ok) {
        setError("Your to-dos and notes could not be read — nothing is shown as saved. Try again in a moment.");
        return;
      }
      setNotes(Array.isArray(body.notes) ? body.notes : []);
      setTodos(Array.isArray(body.todos) ? body.todos : []);
    } catch {
      setError("Your to-dos and notes could not be read — nothing is shown as saved. Try again in a moment.");
    } finally {
      setLoading(false);
    }
  }, [caseId]);

  useEffect(() => {
    void load();
  }, [load]);

  const write = useCallback(
    async (fn: (token: string) => Promise<Response>): Promise<boolean> => {
      if (!caseId || busy) return false;
      setBusy(true);
      setWriteError(null);
      try {
        const token = await bearerToken();
        if (!token) {
          setWriteError("Sign in first — that change was not saved.");
          return false;
        }
        const res = await fn(token);
        const body = (await res.json().catch(() => ({}))) as { ok?: boolean };
        if (!res.ok || !body.ok) {
          setWriteError("That change could not be saved — it is not on the case. Try again in a moment.");
          return false;
        }
        await load();
        return true;
      } catch {
        setWriteError("That change could not be saved — it is not on the case. Try again in a moment.");
        return false;
      } finally {
        setBusy(false);
      }
    },
    [caseId, busy, load]
  );

  const headers = (token: string) => ({
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  });

  return (
    <section
      aria-labelledby="case-todo-heading"
      className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm"
    >
      <h2 id="case-todo-heading" className="text-lg font-semibold">
        Per-Case To-Do List &amp; Private Case Notes
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        {caseLabel ? `${caseLabel}. ` : ""}Notes below are provider-only and are never
        shown to the client or family.
      </p>

      {!caseId ? (
        <p role="status" className="mt-3 rounded border border-slate-300 bg-slate-50 p-3 text-sm text-slate-600">
          Pick an assigned case — your to-dos and private notes live on the case.
        </p>
      ) : loading ? (
        <p role="status" className="mt-3 text-sm text-slate-600">
          Reading this case&apos;s to-dos and notes…
        </p>
      ) : error ? (
        <div className="mt-3">
          <p role="alert" className="rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
            {error}
          </p>
          <button
            type="button"
            onClick={() => void load()}
            className="mt-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:border-blue-400"
          >
            Try again
          </button>
        </div>
      ) : (
        <>
          {writeError ? (
            <p role="alert" className="mt-3 rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
              {writeError}
            </p>
          ) : null}

          <h3 className="mt-4 text-sm font-semibold">To-do (with due dates)</h3>
          {todos.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">No to-dos on this case yet.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {todos.map((t) => (
                <li
                  key={t.id}
                  className="flex flex-wrap items-center gap-2 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                >
                  <input
                    type="checkbox"
                    checked={t.isDone}
                    disabled={busy}
                    onChange={() =>
                      void write((token) =>
                        fetch(apiUrl("/api/preparer-case-notes"), {
                          method: "PATCH",
                          headers: headers(token),
                          body: JSON.stringify({ kind: "todo", id: t.id, isDone: !t.isDone }),
                        })
                      )
                    }
                    aria-label={`Mark "${t.label}" done`}
                  />
                  <span className={`flex-1 ${t.isDone ? "line-through text-slate-500" : ""}`}>
                    {t.label}
                    {t.dueDate ? ` — due ${t.dueDate}` : ""}
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void write((token) =>
                        fetch(
                          apiUrl(
                            `/api/preparer-case-notes?kind=todo&id=${encodeURIComponent(t.id)}&caseId=${encodeURIComponent(caseId)}`
                          ),
                          { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }
                        )
                      )
                    }
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 disabled:opacity-50"
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <input
              type="text"
              value={newTodo}
              onChange={(e) => setNewTodo(e.target.value)}
              placeholder="New to-do"
              className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-sm"
            />
            <input
              type="date"
              value={newDue}
              onChange={(e) => setNewDue(e.target.value)}
              aria-label="Due date (optional)"
              className="rounded border border-slate-300 px-2 py-1 text-sm"
            />
            <button
              type="button"
              disabled={busy || !newTodo.trim()}
              onClick={async () => {
                const ok = await write((token) =>
                  fetch(apiUrl("/api/preparer-case-notes"), {
                    method: "POST",
                    headers: headers(token),
                    body: JSON.stringify({
                      caseId,
                      kind: "todo",
                      label: newTodo.trim(),
                      ...(newDue ? { dueDate: newDue } : {}),
                    }),
                  })
                );
                if (ok) {
                  setNewTodo("");
                  setNewDue("");
                }
              }}
              className="rounded bg-blue-600 px-3 py-1 text-sm font-medium text-white disabled:opacity-50"
            >
              Add to-do
            </button>
          </div>

          <h3 className="mt-5 text-sm font-semibold">
            Private case notes — provider-only (never shown to client / family)
          </h3>
          {notes.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">No private notes on this case yet.</p>
          ) : (
            <ul className="mt-2 space-y-1">
              {[...notes]
                .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
                .map((n) => (
                  <li
                    key={n.id}
                    className="flex flex-wrap items-start gap-2 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                  >
                    <span className="min-w-0 flex-1">
                      {n.body}
                      <span className="block text-xs text-slate-500">
                        {new Date(n.createdAt).toLocaleString()}
                      </span>
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void write((token) =>
                          fetch(
                            apiUrl(
                              `/api/preparer-case-notes?kind=note&id=${encodeURIComponent(n.id)}&caseId=${encodeURIComponent(caseId)}`
                            ),
                            { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }
                          )
                        )
                      }
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 disabled:opacity-50"
                    >
                      Delete
                    </button>
                  </li>
                ))}
            </ul>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <input
              type="text"
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              placeholder="Add a private note (provider-only)"
              className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-sm"
            />
            <button
              type="button"
              disabled={busy || !newNote.trim()}
              onClick={async () => {
                const ok = await write((token) =>
                  fetch(apiUrl("/api/preparer-case-notes"), {
                    method: "POST",
                    headers: headers(token),
                    body: JSON.stringify({ caseId, kind: "note", body: newNote.trim() }),
                  })
                );
                if (ok) setNewNote("");
              }}
              className="rounded bg-slate-700 px-3 py-1 text-sm font-medium text-white disabled:opacity-50"
            >
              Add note
            </button>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Notes must stay clerical (what was received, what is missing, what
            was sent). Never write legal advice or legal strategy in a case note.
          </p>
        </>
      )}
    </section>
  );
}
