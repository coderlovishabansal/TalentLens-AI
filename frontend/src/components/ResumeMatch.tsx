import { useState } from "react";
import { suggestSkills } from "../suggest";

interface Match {
  file: string;
  score: number;
  parts: Record<string, number>;
  matched: string[];
  missing: string[];
  bonus: string[];
  used: string[];
  proof: Record<string, string>;
  years: number | null;
}

const DEFAULT_WEIGHTS: Record<string, number> = { meaning: 50, skills: 35, extras: 10, experience: 10, location: 5 };

const box = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";

export function ResumeMatch() {
  const [jd, setJd] = useState("");
  const [skills, setSkills] = useState("");
  const [good, setGood] = useState("");
  const [years, setYears] = useState("0");
  const [location, setLocation] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [results, setResults] = useState<Match[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [hide, setHide] = useState(false);
  const [query, setQuery] = useState("");
  const [weights, setWeights] = useState(DEFAULT_WEIGHTS);

  // Re-score in the browser, so moving a slider re-ranks instantly
  const weighted = results
    .map((r) => {
      const keys = Object.keys(r.parts);
      const total = keys.reduce((sum, k) => sum + weights[k], 0);
      const sum = keys.reduce((acc, k) => acc + weights[k] * r.parts[k], 0);
      return { ...r, score: total ? sum / total : 0 };
    })
    .sort((a, b) => b.score - a.score);

  function suggest() {
    const found = suggestSkills(jd);
    if (!found.must && !found.good) return setMessage("No known skills found. Type them yourself.");
    setSkills(found.must);
    setGood(found.good);
    setMessage("");
  }

  const ranked = weighted.map((r, i) => ({ ...r, rank: i + 1, label: hide ? `Candidate ${i + 1}` : r.file }));
  const shown = ranked.filter((r) =>
    `${r.label} ${r.matched.join(" ")} ${r.bonus.join(" ")}`.toLowerCase().includes(query.toLowerCase()));
  const top = ranked.slice(0, 3);
  const rows: [string, (r: Match) => string][] = [
    ["Score", (r) => `${Math.round(r.score * 100)}/100`],
    ["Must-have found", (r) => r.matched.join(", ") || "None"],
    ["Used in projects or work", (r) => r.used.join(", ") || "None"],
    ["Missing", (r) => r.missing.join(", ") || "None"],
    ["Good to have", (r) => r.bonus.join(", ") || "None"],
  ];

  function download() {
    // The leading quote stops Excel running a cell as a formula
    const cell = (v: string | number) => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
    const csv = [["Rank", "Resume", "Score", "Found", "Missing", "Good to have"],
      ...ranked.map((r) => [r.rank, r.label, Math.round(r.score * 100), r.matched.join("; "), r.missing.join("; "), r.bonus.join("; ")])]
      .map((row) => row.map(cell).join(",")).join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    link.download = "ranking.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  async function run() {
    setBusy(true);
    setMessage("");
    setResults([]);
    const body = new FormData();
    body.append("jd", jd);
    body.append("skills", skills);
    body.append("good_skills", good);
    body.append("min_years", years || "0");
    body.append("location", location);
    files.forEach((f) => body.append("files", f));
    try {
      const res = await fetch("/api/match", { method: "POST", body });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Check the form and try again.");
      setResults(data.results);
      if (data.skipped.length) setMessage(`Could not read: ${data.skipped.join(", ")}`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Matching failed. Is the backend running?");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid lg:grid-cols-2 gap-6 items-start">
      <div className="rounded-2xl bg-white p-6 space-y-4 text-sm font-semibold">
        <label className="block">Job description
          <textarea rows={8} value={jd} onChange={(e) => setJd(e.target.value)} className={box} />
        </label>
        <button type="button" onClick={suggest} disabled={!jd.trim()}
          className="rounded-lg border border-teal-800 px-3 py-2 text-teal-900 disabled:opacity-50">
          Suggest skills from JD
        </button>
        <label className="block">Must-have skills, separated by commas
          <input value={skills} onChange={(e) => setSkills(e.target.value)} placeholder="Python, FastAPI, React, SQL" className={box} />
        </label>
        <label className="block">Good-to-have skills
          <input value={good} onChange={(e) => setGood(e.target.value)} placeholder="HTML, CSS, Django or NodeJS" className={box} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label>Minimum years
            <input type="number" min="0" value={years} onChange={(e) => setYears(e.target.value)} className={box} />
          </label>
          <label>Location (optional)
            <input value={location} onChange={(e) => setLocation(e.target.value)} className={box} />
          </label>
        </div>
        <label className="block">Resumes (PDF, up to 200)
          <input type="file" accept=".pdf" multiple onChange={(e) => {
              const added = [...(e.target.files ?? [])];
              setFiles((old) => [...old.filter((o) => !added.some((a) => a.name === o.name)), ...added].slice(0, 200));
              e.target.value = ""; // allows picking more files next time
            }} className={box} />
        </label>
        {files.length > 0 && (
          <div className="font-normal">
            <p className="font-semibold">{files.length} selected</p>
            <ul className="max-h-32 overflow-y-auto">{files.map((f) => <li key={f.name} className="truncate">{f.name}</li>)}</ul>
            <button type="button" onClick={() => setFiles([])} className="underline text-teal-800">Remove all</button>
          </div>
        )}
        <button onClick={run} disabled={busy || !jd.trim() || !files.length}
          className="w-full rounded-lg bg-teal-800 text-white font-bold py-3 disabled:opacity-50">
          {busy ? "Matching…" : "Match resumes"}
        </button>
      </div>

      <div className="space-y-3">
        {message && <p role="alert" className="rounded-lg bg-red-50 text-red-800 text-sm p-3">{message}</p>}
        {!results.length && !message && <p className="text-slate-600 py-8 text-center">Ranked resumes will appear here.</p>}
        {results.length > 0 && (
          <>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <input aria-label="Search results" placeholder="Search name or skill" value={query}
                onChange={(e) => setQuery(e.target.value)} className="flex-1 min-w-40 rounded-lg border border-slate-300 bg-white px-3 py-2" />
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} />Hide names
              </label>
              <button onClick={download} className="rounded-lg border border-teal-800 bg-white px-3 py-2 font-semibold">Download CSV</button>
            </div>
            <div className="overflow-x-auto rounded-xl bg-white p-4">
              <h3 className="font-bold mb-2">Top {top.length} compared</h3>
              <table className="w-full text-left text-xs">
                <thead><tr><th />{top.map((r) => <th key={r.file} className="p-2 break-all">{r.label}</th>)}</tr></thead>
                <tbody>{rows.map(([name, get]) => (
                  <tr key={name} className="border-t border-slate-200 align-top">
                    <th className="p-2">{name}</th>{top.map((r) => <td key={r.file} className="p-2">{get(r)}</td>)}
                  </tr>))}</tbody>
              </table>
            </div>
          </>
        )}
        {results.length > 0 && (
          <details className="rounded-xl bg-white p-4 text-sm">
            <summary className="cursor-pointer font-bold">Adjust weights</summary>
            {Object.entries(weights).map(([name, value]) => (
              <label key={name} className="flex items-center gap-3 mt-2">
                <span className="w-24 capitalize">{name}</span>
                <input type="range" min="0" max="100" step="5" value={value} className="flex-1"
                  onChange={(e) => setWeights((w) => ({ ...w, [name]: Number(e.target.value) }))} />
                <span className="w-8 tabular-nums">{value}</span>
              </label>
            ))}
            <button type="button" onClick={() => setWeights(DEFAULT_WEIGHTS)} className="mt-3 underline text-teal-800">Reset</button>
          </details>
        )}
        {shown.map((r) => (
          <article key={r.file} className={`rounded-xl bg-white p-5 text-sm space-y-2 border-2 ${r.rank <= 3 ? "border-amber-400" : "border-transparent"}`}>
            {r.rank <= 3 && <p className="font-bold text-amber-700">Top {r.rank}</p>}
            <div className="flex justify-between gap-3 text-base font-bold">
              <h3 className="truncate">{r.rank}. {r.label}</h3>
              <span>{Math.round(r.score * 100)}/100</span>
            </div>
            <p className="text-slate-600">
              {Object.entries(r.parts).map(([k, v]) => `${k} ${Math.round(v * 100)}`).join(", ")}
            </p>
            {r.matched.length > 0 && <p className="text-teal-800">Found: {r.matched.join(", ")}</p>}
            {r.missing.length > 0 && <p className="text-red-700">Not found: {r.missing.join(", ")}</p>}
            {r.bonus.length > 0 && <p className="text-amber-700">Good to have: {r.bonus.join(", ")}</p>}
            {Object.keys(r.proof).length > 0 && (
              <details>
                <summary className="cursor-pointer font-semibold">Proof from resume</summary>
                {Object.entries(r.proof).map(([skill, line]) => (
                  <p key={skill} className="mt-1"><b>{skill}:</b> {line || "found across two lines"}</p>
                ))}
              </details>
            )}
            <p className="text-slate-600">
              {r.years === null ? "Years of experience not stated, so not scored." : `${r.years} years of experience stated.`}
            </p>
          </article>
        ))}
      </div>
    </div>
  );
}
