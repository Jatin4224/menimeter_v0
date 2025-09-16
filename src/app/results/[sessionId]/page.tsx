"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function ResultsPage() {
  const params = useParams();
  const sessionId = params.sessionId as string;
  const supabase = createSupabaseBrowserClient();
  const [bars, setBars] = useState<{ label: string; count: number }[]>([]);

  async function load() {
    const { data: s } = await supabase.from('sessions').select('live_question_id').eq('id', sessionId).single();
    const qid = s?.live_question_id;
    if (!qid) { setBars([]); return; }
    const { data: opts } = await supabase.from('options').select('id,label').eq('question_id', qid);
    const { data: counts } = await supabase
      .from('quiz_answers')
      .select('option_id, count:option_id', { count: 'exact', head: false })
      .eq('question_id', qid)
      .not('option_id', 'is', null);
    const countById: Record<string, number> = {};
    (counts ?? []).forEach((row: any) => { countById[row.option_id] = (countById[row.option_id] ?? 0) + 1; });
    setBars((opts ?? []).map((o) => ({ label: o.label, count: countById[o.id] ?? 0 })));
  }

  useEffect(() => {
    load();
    const ch = supabase
      .channel(`results-${sessionId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'quiz_answers' }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [sessionId]);

  const max = Math.max(1, ...bars.map((b) => b.count));
  return (
    <div className="max-w-2xl mx-auto p-6">
      <h1 className="text-2xl font-semibold mb-4">Results</h1>
      <div className="space-y-2">
        {bars.map((b) => (
          <div key={b.label} className="w-full">
            <div className="text-sm mb-1">{b.label} — {b.count}</div>
            <div className="h-4 bg-gray-100 rounded">
              <div className="h-4 bg-black rounded" style={{ width: `${(b.count / max) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}


