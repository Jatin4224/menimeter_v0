"use client";

import { useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";

export default function JoinPage() {
  const supabase = createSupabaseBrowserClient();
  const router = useRouter();
  const [code, setCode] = useState("");
  const [nickname, setNickname] = useState("");
  const [joining, setJoining] = useState(false);

  async function join() {
    setJoining(true);
    try {
      const { data: session, error: sErr } = await supabase
        .from("sessions")
        .select("id, is_ended")
        .eq("join_code", code.trim().toUpperCase())
        .single();
      if (sErr || !session) throw sErr || new Error("Session not found");
      if (session.is_ended) throw new Error("Session ended");

      const { data: p, error: pErr } = await supabase
        .from("participants")
        .insert({ session_id: session.id, nickname })
        .select("id")
        .single();
      if (pErr) throw pErr;
      router.push(`/play/${session.id}?pid=${p.id}`);
    } catch (e: any) {
      alert(e.message ?? "Failed to join");
    } finally {
      setJoining(false);
    }
  }

  return (
    <div className="max-w-md mx-auto p-6 space-y-4">
      <h1 className="text-2xl font-semibold">Join Session</h1>
      <input className="w-full border rounded px-3 py-2" placeholder="Join code" value={code} onChange={(e) => setCode(e.target.value)} />
      <input className="w-full border rounded px-3 py-2" placeholder="Nickname" value={nickname} onChange={(e) => setNickname(e.target.value)} />
      <button className="bg-black text-white px-4 py-2 rounded disabled:opacity-50" disabled={joining || !code || !nickname} onClick={join}>
        Join
      </button>
    </div>
  );
}


