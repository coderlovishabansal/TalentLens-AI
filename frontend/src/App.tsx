import { ResumeMatch } from "./components/ResumeMatch";

export default function App() {
  return (
    <div className="min-h-screen">
      <header className="bg-teal-950 text-white">
        <div className="max-w-6xl mx-auto px-6 py-6">
          <h1 className="text-3xl font-bold tracking-tight">TalentLens AI</h1>
          <p className="text-teal-200 text-sm">Recruiter workspace: one job, many resumes, ranked with reasons.</p>
        </div>
      </header>
      <main className="max-w-6xl mx-auto px-6 py-6">
        <ResumeMatch />
      </main>
    </div>
  );
}
