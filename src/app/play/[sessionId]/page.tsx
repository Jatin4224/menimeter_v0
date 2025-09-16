"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams, useParams } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function PlayPage() {
  const supabase = createSupabaseBrowserClient();
  const params = useParams();
  const sessionId = params.sessionId as string;
  const search = useSearchParams();
  const participantId = search.get("pid");
  const [liveQuestion, setLiveQuestion] = useState<any | null>(null);
  const liveSinceRef = useRef<number | null>(null);

  useEffect(() => {
    const sub = supabase
      .channel(`session-${sessionId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sessions', filter: `id=eq.${sessionId}` }, (payload) => {
        const row = payload.new as any;
        if (row?.live_question_id) {
          fetchLiveQuestion(row.live_question_id);
        } else {
          setLiveQuestion(null);
        }
      })
      .subscribe();

    // initial fetch
    supabase.from('sessions').select('live_question_id').eq('id', sessionId).single().then(({ data }) => {
      if (data?.live_question_id) fetchLiveQuestion(data.live_question_id);
    });

    return () => { supabase.removeChannel(sub); };
  }, [sessionId]);

  async function fetchLiveQuestion(questionId: string) {
    const { data: q } = await supabase.from('questions').select('*, options:options(id,label,position)').eq('id', questionId).single();
    setLiveQuestion(q);
    liveSinceRef.current = Date.now();
  }

  async function submit(optionId?: string, optionIds?: string[], text?: string, rating?: number) {
    if (!participantId || !liveQuestion) return;
    const rt = liveSinceRef.current ? Date.now() - liveSinceRef.current : null;
    await supabase.from('quiz_answers').insert({
      session_id: sessionId,
      question_id: liveQuestion.id,
      participant_id: participantId,
      option_id: optionId ?? null,
      option_ids: optionIds ?? null,
      text_answer: text ?? null,
      rating_value: rating ?? null,
      response_time_ms: rt,
    });
  }

  if (!liveQuestion) return <div className="p-6">Waiting for the host to start a question…</div>;

  return (
    <div className="max-w-2xl mx-auto p-6 space-y-4">
      <h1 className="text-xl font-semibold">{liveQuestion.prompt}</h1>
      {liveQuestion.kind === 'mcq' && (
        <div className="grid gap-2">
          {liveQuestion.options?.sort((a: any,b: any)=>a.position-b.position).map((o: any) => (
            <button key={o.id} className="border rounded px-3 py-2 text-left" onClick={() => submit(o.id)}>{o.label}</button>
          ))}
        </div>
      )}
      {liveQuestion.kind === 'multi' && (
        <MultiSelect options={liveQuestion.options ?? []} onSubmit={(ids)=>submit(undefined, ids)} />
      )}
      {liveQuestion.kind === 'word_cloud' && (
        <TextSubmit placeholder="One or two words" onSubmit={(t)=>submit(undefined, undefined, t)} />
      )}
      {liveQuestion.kind === 'open_text' && (
        <TextSubmit placeholder="Type your answer" onSubmit={(t)=>submit(undefined, undefined, t)} />
      )}
      {liveQuestion.kind === 'rating' && (
        <RatingSubmit onSubmit={(r)=>submit(undefined, undefined, undefined, r)} />
      )}
    </div>
  );
}

function MultiSelect({ options, onSubmit }: { options: any[]; onSubmit: (ids: string[]) => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  return (
    <div className="space-y-3">
      <div className="grid gap-2">
        {options.map((o) => {
          const is = selected.includes(o.id);
          return (
            <button key={o.id} className={`border rounded px-3 py-2 text-left ${is ? 'bg-black text-white' : ''}`}
              onClick={() => setSelected((p)=> p.includes(o.id) ? p.filter(id=>id!==o.id) : [...p, o.id])}>{o.label}</button>
          );
        })}
      </div>
      <button className="bg-black text-white px-4 py-2 rounded" onClick={()=>onSubmit(selected)}>Submit</button>
    </div>
  );
}

function TextSubmit({ placeholder, onSubmit }: { placeholder: string; onSubmit: (t: string) => void }) {
  const [t, setT] = useState("");
  return (
    <div className="space-y-3">
      <input className="w-full border rounded px-3 py-2" placeholder={placeholder} value={t} onChange={(e)=>setT(e.target.value)} />
      <button className="bg-black text-white px-4 py-2 rounded" onClick={()=>onSubmit(t)}>Submit</button>
    </div>
  );
}

function RatingSubmit({ onSubmit }: { onSubmit: (v: number) => void }) {
  const [v, setV] = useState(5);
  return (
    <div className="space-y-3">
      <input type="range" min={1} max={10} value={v} onChange={(e)=>setV(parseInt(e.target.value))} className="w-full" />
      <div>Rating: {v}</div>
      <button className="bg-black text-white px-4 py-2 rounded" onClick={()=>onSubmit(v)}>Submit</button>
    </div>
  );
}


