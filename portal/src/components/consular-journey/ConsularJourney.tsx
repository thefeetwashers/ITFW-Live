// Consular Journey — the per-case step-by-step view (Dec 4, 2026).
//
// Renders a journey built by src/lib/consularJourney.ts from the
// client's OWN stored case data. No case -> the honest empty state.
// Never asks for, shows, or stores a CEAC password — the CEAC rule
// is shown on every render.
import {
  CONSULAR_JOURNEY_EMPTY_STATE,
  CONSULAR_JOURNEY_NO_INTERVIEW_DATE,
  type ConsularJourney,
} from "@/lib/consularJourney";

const STATE_LABEL: Record<string, string> = {
  done: "Done",
  current: "You are here",
  upcoming: "Coming up",
  not_recorded: "Not recorded yet",
};

export default function ConsularJourneyView({
  journey,
}: {
  journey: ConsularJourney | null;
}) {
  if (!journey) {
    return (
      <section aria-label="Consular journey" className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-base font-semibold">Your consular journey — NVC to green card</h2>
        <p className="mt-2 text-sm text-slate-600">{CONSULAR_JOURNEY_EMPTY_STATE}</p>
      </section>
    );
  }

  return (
    <div>
      <section aria-label="Where you are now" className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-base font-semibold">Your consular journey — NVC to green card</h2>
        <p className="mt-1 text-sm text-slate-600">
          Forms on this case: {journey.forms.join(", ") || "none recorded"} ·{" "}
          {journey.track === "k1" ? "K-1 fiancé(e) track" : "Immigrant visa track"}
        </p>
        {journey.currentStepLabel ? (
          <p className="mt-2 rounded border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-900">
            {journey.currentStepLabel}
          </p>
        ) : (
          <p className="mt-2 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
            Your provider has not recorded which consular step your case is
            on yet. The steps below are the full path — ask your provider
            to update your case, or check the step list to see what is
            coming.
          </p>
        )}
        <h3 className="mt-4 text-sm font-semibold">Needed from you now</h3>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">
          {journey.neededNow.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-slate-700">
          <strong>What is next:</strong> {journey.whatIsNext}
        </p>
      </section>

      <ol className="mt-4 space-y-3">
        {journey.steps.map((step) => (
          <li
            key={step.id}
            className={
              step.state === "current"
                ? "rounded-lg border-2 border-blue-500 bg-white p-4 shadow-sm"
                : "rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
            }
          >
            <p className="text-sm font-semibold">
              Step {step.position} — {step.title}{" "}
              <span className="ml-1 rounded-full border border-slate-300 bg-slate-50 px-2 py-0.5 text-xs font-semibold text-slate-700">
                {STATE_LABEL[step.state]}
              </span>
            </p>
            <p className="mt-1 text-sm text-slate-700">{step.detail}</p>
            <p className="mt-2 text-sm text-slate-700">
              <strong>How it happens:</strong> {step.howItHappens}
            </p>
            <p className="mt-2 text-sm text-slate-700">
              <strong>Needed from you:</strong>
            </p>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">
              {step.neededFromClient.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            {step.whatToBring && (
              <>
                <p className="mt-2 text-sm text-slate-700">
                  <strong>What to bring:</strong>
                </p>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">
                  {step.whatToBring.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </>
            )}
            <p className="mt-2 text-xs text-slate-500">{step.source}</p>
          </li>
        ))}
      </ol>

      <section aria-label="Your interview" className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-base font-semibold">Your interview</h2>
        {journey.interviewDate ? (
          <p className="mt-1 text-sm text-slate-700">
            Your interview date (from your own interview letter):{" "}
            <strong>{journey.interviewDate.slice(0, 10)}</strong>
          </p>
        ) : (
          <p className="mt-1 text-sm text-slate-600">
            {CONSULAR_JOURNEY_NO_INTERVIEW_DATE}
          </p>
        )}
        <p className="mt-2 text-sm text-slate-700">
          NVC schedules the interview once your case is documentarily
          qualified. We do not schedule it and cannot move the date.
        </p>
      </section>

      <section aria-label="Green card" className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-base font-semibold">Green card in hand</h2>
        <p className="mt-1 text-sm text-slate-700">{journey.greenCardLine}</p>
        {journey.track === "immigrant-visa" && (
          <p className="mt-2 text-sm text-slate-700">
            USCIS Immigrant Fee ($235, paid before flying):{" "}
            <strong>{journey.immigrantFeePaid ? "Paid" : "Not recorded as paid yet"}</strong>
          </p>
        )}
      </section>

      <section aria-label="CEAC" className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4">
        <h2 className="text-base font-semibold">CEAC — your NVC account</h2>
        <p className="mt-1 text-sm text-amber-900">{journey.ceacPasswordRule}</p>
        <p className="mt-2 text-sm">
          <a
            href={journey.links.ceacLogin}
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-blue-700 underline"
          >
            Open CEAC (official site) →
          </a>
        </p>
        <p className="mt-2 text-sm">
          <a
            href={journey.links.nvcPage}
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-blue-700 underline"
          >
            National Visa Center — travel.state.gov →
          </a>
        </p>
        <p className="mt-2 text-sm">
          <a
            href={journey.links.embassyDirectory}
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-blue-700 underline"
          >
            Find your embassy — U.S. Department of State directory →
          </a>
        </p>
        <p className="mt-2 text-xs text-slate-600">
          No embassy email address or mailing address is stored in this
          portal — find your embassy&apos;s immigrant-visa contact details
          on its official page, through the directory above. NVC public
          contact: {journey.links.nvcContact.email} ·{" "}
          {journey.links.nvcContact.phone} (confirm on the NVC page).
        </p>
      </section>
    </div>
  );
}
