"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Row = { participant_id: string; total_score: number; nickname: string };

export default function LeaderboardPage() {
  const params = useParams();
  const sessionId = params.sessionId as string;
  const supabase = createSupabaseBrowserClient();
  const [rows, setRows] = useState<Row[]>([]);

  async function load() {
    const { data } = await supabase
      .from('v_leaderboard')
      .select('participant_id,total_score')
      .eq('session_id', sessionId);
    const ids = (data ?? []).map((r) => r.participant_id);
    const { data: ps } = await supabase
      .from('participants')
      .select('id,nickname')
      .in('id', ids);
    const nameById = Object.fromEntries((ps ?? []).map((p) => [p.id, p.nickname]));
    setRows((data ?? []).map((r) => ({ ...r, nickname: nameById[r.participant_id] })) as Row[]);
  }

  useEffect(() => {
    load();
    const ch = supabase
      .channel(`leaderboard-${sessionId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'quiz_answers', filter: `session_id=eq.${sessionId}` }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [sessionId]);

  const sorted = useMemo(() => [...rows].sort((a, b) => b.total_score - a.total_score), [rows]);

  return (
    <div className="max-w-xl mx-auto p-6">
      <h1 className="text-2xl font-semibold mb-4">Leaderboard</h1>
      <ol className="space-y-2">
        {sorted.map((r, idx) => (
          <li key={r.participant_id} className="flex items-center justify-between border rounded px-3 py-2">
            <div className="flex items-center gap-3">
              <span className="w-6 text-right">{idx + 1}</span>
              <span className="font-medium">{r.nickname}</span>
            </div>
            <div className="font-semibold">{r.total_score}</div>
          </li>
        ))}
      </ol>
    </div>
  );
}


