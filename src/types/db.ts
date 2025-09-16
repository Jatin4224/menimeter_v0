export type QuestionType = 'mcq' | 'multi' | 'word_cloud' | 'open_text' | 'rating';

export interface Session {
  id: string;
  host_id: string;
  join_code: string;
  is_ended: boolean;
  created_at: string;
  live_question_id: string | null;
  title: string | null;
}

export interface Participant {
  id: string;
  session_id: string;
  nickname: string;
  created_at: string;
}

export interface Question {
  id: string;
  session_id: string;
  kind: QuestionType;
  prompt: string;
  created_at: string;
  base_points: number;
  speed_bonus: number;
  decay_rate: number;
}

export interface OptionRow {
  id: string;
  question_id: string;
  label: string;
  is_correct: boolean;
  position: number;
}

export interface QuizAnswer {
  id: string;
  session_id: string;
  question_id: string;
  participant_id: string;
  option_id: string | null;
  option_ids: string[] | null;
  text_answer: string | null;
  rating_value: number | null;
  is_correct: boolean | null;
  response_time_ms: number | null;
  score: number | null;
  created_at: string;
}

export interface LeaderboardRow {
  session_id: string;
  participant_id: string;
  total_score: number;
}


