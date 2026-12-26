import { useState } from "react";
import type { CandidateResult } from "../types";
import { ScoreBar } from "./ScoreBar";

interface CandidateCardProps {
  result: CandidateResult;
  defaultOpen: boolean;
}

export function CandidateCard({ result: r, defaultOpen }: CandidateCardProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <li className={r.rank === 1 ? "bg-teal-50/60" : ""}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="w-full flex items-center gap-4 px-5 py-4 text-left hover:bg-slate-50"
      >
        <span className="w-8 text-2xl font-bold text-teal-800">{r.rank}</span>
        <span className="flex-1 min-w-0">
          <span className="block font-semibold text-slate-900">{r.current_title}</span>
          <span className="block text-sm text-slate-600 truncate">
            {r.name}, {r.years_of_experience} years, {r.location}
          </span>
        </span>
        {r.honeypot_flags.length > 0 && (
          <span className="text-xs font-semibold text-red-700">Check profile</span>
        )}
        <span className="text-right">
          <span className="block text-lg font-semibold tabular-nums">{r.display_score.toFixed(2)}</span>
          <span className="block text-xs text-slate-500">{open ? "Hide" : "Details"}</span>
        </span>
      </button>

      {open && (
        <div className="px-5 pb-6 grid md:grid-cols-2 gap-x-10 gap-y-5">
          <div className="space-y-3 text-sm text-slate-700">
            <p>{r.headline}</p>
            <p>
              {r.current_company}, {r.current_industry}, {r.current_company_size} employees
            </p>
            <p className="border-l-4 border-teal-700 pl-3">{r.reasoning}</p>
            <ul className="flex flex-wrap gap-1.5">
              {r.structured.matched_skills.map((s) => (
                <li key={s} className="rounded bg-teal-100 text-teal-900 text-xs px-2 py-1">{s}</li>
              ))}
            </ul>
            {r.honeypot_flags.length > 0 && (
              <p className="text-red-700">{r.honeypot_flags.join("; ")}</p>
            )}
          </div>
          <div>
            <ScoreBar label="Meaning match" value={r.semantic_score} />
            <ScoreBar label="Skills" value={r.structured.skill_score} />
            <ScoreBar label="Career" value={r.structured.career_score} />
            <ScoreBar label="Experience" value={r.structured.exp_score} />
            <ScoreBar label="Availability" value={r.behavioral.behavioral_score} />
            <p className="text-sm text-slate-600 mt-3">
              Replies to {Math.round(r.behavioral.response_rate * 100)}% of recruiters. Notice period{" "}
              {r.behavioral.notice_days} days. Active {r.behavioral.inactive_days} days ago.
            </p>
          </div>
        </div>
      )}
    </li>
  );
}
