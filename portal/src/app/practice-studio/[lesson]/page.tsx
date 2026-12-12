// /practice-studio/[lesson] — one Studio lesson (Dec 12, 2026).
//
// Server shell: resolves the lesson from the lib, states plainly
// (again, outside the player) that this is a training copy and
// where the REAL form lives, then mounts the player. The PRACTICE
// banner inside the player renders on every step regardless.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PracticeStudioPlayer from "@/components/practice-studio/PracticeStudioPlayer";
import { getStudioLesson, STUDIO_LESSONS } from "@/lib/practiceStudio";

export function generateStaticParams() {
  return STUDIO_LESSONS.map((l) => ({ lesson: l.id }));
}

export function generateMetadata({
  params,
}: {
  params: { lesson: string };
}): Metadata {
  const lesson = getStudioLesson(params.lesson);
  if (!lesson) return {};
  return {
    title: `${lesson.title} — Practice Filing Studio | Immigration with NIPTEI`,
    description: `A step-by-step PRACTICE walkthrough (NIPTEI training copy, not USCIS) with a fictional example person: ${lesson.intro.slice(0, 150)}`,
  };
}

export default function PracticeStudioLessonPage({
  params,
}: {
  params: { lesson: string };
}) {
  const lesson = getStudioLesson(params.lesson);
  if (!lesson) notFound();

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <p className="text-sm font-semibold text-niptei-blue">
        Practice Filing Studio · {lesson.shortTitle}
      </p>
      <h1 className="mt-2 text-3xl font-bold text-niptei-navy">{lesson.title}</h1>
      <p className="mt-3 text-slate-700">{lesson.intro}</p>
      {lesson.realFormUrl && (
        <p className="mt-3 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
          When you are ready to file for real, the official form and its
          instructions live on the USCIS website:{" "}
          <a
            href={lesson.realFormUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-700 underline"
          >
            {lesson.realFormUrl.replace("https://www.", "")}
          </a>
          . Nothing in this lesson is filed, sent, or connected to USCIS.
        </p>
      )}
      <div className="mt-6">
        <PracticeStudioPlayer lesson={lesson} />
      </div>
    </main>
  );
}
