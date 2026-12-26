import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer } from "recharts";
import type { CandidateResult } from "../types";

export function CandidateDetail({ result: r }: { result: CandidateResult }) {
  const fit = [
    { name: "Meaning", value: r.semantic_score },
    { name: "Skills", value: r.structured.skill_score },
    { name: "Career", value: r.structured.career_score },
    { name: "Experience", value: r.structured.exp_score },
    { name: "Availability", value: r.behavioral.behavioral_score },
  ].map((d) => ({ ...d, label: `${d.name} ${Math.round(d.value * 100)}` }));

  const facts = [
    ["Reply rate", `${Math.round(r.behavioral.response_rate * 100)}%`],
    ["Notice period", `${r.behavioral.notice_days} days`],
    ["Last active", `${r.behavioral.inactive_days} days ago`],
  ];

  return (
    <article className="rounded-2xl bg-white shadow-lg overflow-hidden">
      <div className="bg-teal-900 text-white px-6 py-5">
        <h2 className="text-2xl font-bold">{r.name}</h2>
        <p className="text-teal-100">{r.current_title} at {r.current_company}</p>
        <p className="text-sm text-teal-200 mt-1">{r.location}. {r.years_of_experience} years of experience.</p>
      </div>
      <div className="p-6 space-y-5">
        <div className="h-64" role="img" aria-label={fit.map((d) => d.label).join(", ")}>
          <ResponsiveContainer width="100%" height="100%">
            <RadarChart data={fit} outerRadius="68%">
              <PolarGrid />
              <PolarAngleAxis dataKey="label" tick={{ fontSize: 12, fill: "#334155" }} />
              <PolarRadiusAxis domain={[0, 1]} tick={false} axisLine={false} />
              <Radar dataKey="value" stroke="#0f766e" fill="#14b8a6" fillOpacity={0.35} />
            </RadarChart>
          </ResponsiveContainer>
        </div>
        <dl className="grid grid-cols-3 gap-2 text-center">
          {facts.map(([label, value]) => (
            <div key={label} className="rounded-lg bg-slate-100 py-3">
              <dd className="font-bold text-slate-900">{value}</dd>
              <dt className="text-xs text-slate-600">{label}</dt>
            </div>
          ))}
        </dl>
        <div>
          <h3 className="font-semibold mb-1">Why this rank</h3>
          <p className="text-sm text-slate-700">{r.reasoning}</p>
        </div>
        <ul className="flex flex-wrap gap-1.5">
          {r.structured.matched_skills.map((s) => (
            <li key={s} className="rounded-full bg-teal-100 text-teal-900 text-xs px-3 py-1">{s}</li>
          ))}
        </ul>
        {r.honeypot_flags.length > 0 && (
          <p className="text-sm text-red-700">Check this profile: {r.honeypot_flags.join("; ")}</p>
        )}
      </div>
    </article>
  );
}
