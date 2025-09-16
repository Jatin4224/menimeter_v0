"use client";

import { useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { nanoid } from "nanoid";

export default function HostPage() {
  const supabase = createSupabaseBrowserClient();
  const [title, setTitle] = useState("");
  const [creating, setCreating] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);

  async function createSession() {
    setCreating(true);
    try {
      const joinCode = nanoid(8).toUpperCase();
      const { data, error } = await supabase
        .from("sessions")
        .insert({ join_code: joinCode, host_id: (await supabase.auth.getUser()).data.user?.id, title })
        .select("id")
        .single();
      if (error) throw error;
      setSessionId(data.id);
    } catch (e) {
      console.error(e);
      alert("Failed to create session");
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="max-w-xl mx-auto p-6 space-y-4">
      <h1 className="text-2xl font-semibold">Host Dashboard</h1>
      <input
        className="w-full border rounded px-3 py-2"
        placeholder="Session title (optional)"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <button
        disabled={creating}
        className="bg-black text-white px-4 py-2 rounded disabled:opacity-50"
        onClick={createSession}
      >
        Create Session
      </button>
      {sessionId && (
        <div className="border rounded p-4">
          <div className="font-medium">Session created</div>
          <div className="text-sm break-all">ID: {sessionId}</div>
        </div>
      )}
    </div>
  );
}


