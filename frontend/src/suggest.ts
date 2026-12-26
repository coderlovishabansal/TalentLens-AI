// Each entry: skill name, then other ways a job description may write it
const SKILLS = [
  "Python", "Java", "C++", "JavaScript|JS", "TypeScript", "HTML", "CSS", "SQL", "MySQL", "MongoDB",
  "React|ReactJS", "AngularJS|Angular", "NodeJS|Node.js", "Django", "Flask", "FastAPI", "Rails", "jQuery",
  "REST|RESTful", "Git", "Docker", "Kubernetes", "AWS", "Azure", "Linux", "Machine Learning|ML",
  "Deep Learning", "NLP|Natural Language Processing", "TensorFlow", "PyTorch", "Pandas",
  "Distributed Systems", "Data Structures|DSA", "OOP", "automation", "migration|migrations",
  "data synchronization|data synchronisation",
];

function mentions(text: string, entry: string): boolean {
  return entry.split("|").some((name) => {
    const safe = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^\\w+#])${safe}($|[^\\w+#])`, "i").test(text);
  });
}

export function suggestSkills(jd: string): { must: string; good: string } {
  // Everything from a "good to have" style heading onwards counts as optional
  const at = jd.search(/good to (know|have)|nice to have|preferred|bonus points/i);
  const main = at < 0 ? jd : jd.slice(0, at);
  const extra = at < 0 ? "" : jd.slice(at);
  const names = (list: string[]) => list.map((s) => s.split("|")[0]).join(", ");
  const must = SKILLS.filter((s) => mentions(main, s));
  const good = SKILLS.filter((s) => !must.includes(s) && mentions(extra, s));
  return { must: names(must), good: names(good) };
}
