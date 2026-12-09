"use client";

import { useActionState } from "react";
import { sendQuoteRequest, type QuoteState } from "@/app/actions/quote";
import { quoteNeeds, site } from "@/lib/content";

/**
 * The quote request, drawn as a call sheet on white paper (the portal's `.paper`).
 * Submits through a server action that posts to the portal; it lands on the owners' /requests page.
 */

const field =
  "w-full border-0 border-b-2 border-[#cfcfcf] bg-transparent px-0 py-2 text-lg text-[#111] placeholder:text-[#9a9a9a] focus:border-[#111] focus:outline-none";
const lbl = "grid gap-1 text-sm font-semibold text-[#666]";

function SheetHead({ title, sub, box }: { title: string; sub: string; box: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-6 border-b-4 border-[#111] pb-4">
      <div>
        <span className="font-wordmark text-2xl leading-none text-[#111]">
          WAV<span className="text-beam-deep">|</span>S
        </span>
        <h3 className="font-display-wide mt-3 text-3xl md:text-4xl">{title}</h3>
        <p className="mt-1 text-[#666]">{sub}</p>
      </div>
      <div className="grid min-w-[9rem] justify-items-center border-[3px] border-[#111] px-4 py-2 text-center">
        {box}
      </div>
    </div>
  );
}

const sheet = "bg-white p-6 text-[#111] shadow-[0_30px_80px_rgba(0,0,0,.45)] md:p-10";

export function QuoteSheet() {
  const [state, action, pending] = useActionState<QuoteState, FormData>(sendQuoteRequest, { status: "idle" });

  if (state.status === "sent") {
    return (
      <div className={sheet} role="status">
        <SheetHead
          title="Request received"
          sub="It's on our desk."
          box={
            <>
              <span className="text-xs font-semibold tracking-wider text-[#666] uppercase">Status</span>
              <b className="font-display-wide text-3xl">Penciled</b>
            </>
          }
        />
        <p className="mt-6 max-w-lg text-lg">
          Thanks. We&apos;ll reply to <b>{state.email}</b> to talk it through. If anything changes in the
          meantime, email <a className="font-semibold underline" href={`mailto:${site.email}`}>{site.email}</a>.
        </p>
      </div>
    );
  }

  const v = state.status === "error" ? state.fields : {};
  const picked = state.status === "error" ? state.needs : [];
  // Re-mount the inputs after an error so they show what was sent (React resets a form after its action).
  const key = state.status === "error" ? JSON.stringify(v) + picked.join() : "blank";

  return (
    <form action={action} aria-label="Request a quote" className={sheet} key={key}>
      <SheetHead
        title="Quote request"
        sub="Tell us about the show. We'll come back with a plan and a price."
        box={
          <>
            <span className="text-xs font-semibold tracking-wider text-[#666] uppercase">Call time</span>
            <b className="font-display-wide text-3xl">TBD</b>
          </>
        }
      />

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <label className={lbl}>
          Your name *
          <input className={field} name="name" required autoComplete="name" defaultValue={v.name} />
        </label>
        <label className={lbl}>
          Church, school or company
          <input className={field} name="organization" autoComplete="organization" defaultValue={v.organization} />
        </label>
        <label className={lbl}>
          Email *
          <input className={field} name="email" type="email" required autoComplete="email" defaultValue={v.email} />
        </label>
        <label className={lbl}>
          Phone
          <input className={field} name="phone" type="tel" autoComplete="tel" defaultValue={v.phone} />
        </label>
      </div>

      <div className="mt-10 grid gap-6 border-t-2 border-[#111] pt-6 md:grid-cols-2">
        <label className={lbl + " md:col-span-2"}>
          Event
          <input className={field} name="event" placeholder="Spring youth conference" defaultValue={v.event} />
        </label>
        <label className={lbl}>
          First day
          <input className={field} name="startDate" type="date" defaultValue={v.startDate} />
        </label>
        <label className={lbl}>
          Last day
          <input className={field} name="endDate" type="date" defaultValue={v.endDate} />
        </label>
        <label className={lbl}>
          Venue / city
          <input className={field} name="venue" placeholder="Convention center, Green Bay" defaultValue={v.venue} />
        </label>
        <label className={lbl}>
          Expected crowd
          <input className={field} name="attendance" inputMode="numeric" placeholder="800" defaultValue={v.attendance} />
        </label>
      </div>

      <fieldset className="mt-8">
        <legend className="text-sm font-semibold text-[#666]">What you need</legend>
        <div className="mt-3 flex flex-wrap gap-2">
          {quoteNeeds.map((n) => (
            <label
              key={n}
              className="cursor-pointer rounded-full border-[1.5px] border-dashed border-[#9a9a9a] px-4 py-2 font-semibold text-[#6a6a6a] select-none has-[:checked]:border-solid has-[:checked]:border-[#111] has-[:checked]:bg-[#111] has-[:checked]:text-white has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#e07f05]"
            >
              <input type="checkbox" name="needs" value={n} className="sr-only" defaultChecked={picked.includes(n)} />
              {n}
            </label>
          ))}
        </div>
        <p className="mt-2 text-sm text-[#666]">Dashed is penciled in. Tap to ink it.</p>
      </fieldset>

      <label className={lbl + " mt-8"}>
        Anything else
        <textarea className={field + " min-h-24 resize-y"} name="notes" placeholder="Run of show, band, stream, budget…" defaultValue={v.notes} />
      </label>

      {/* Left empty by people; bots fill it in. */}
      <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>
          Website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      {state.status === "error" && (
        <p role="alert" className="mt-8 border-l-4 border-tally pl-4 font-semibold text-[#b3261e]">
          {state.error} You can also email{" "}
          <a className="underline" href={`mailto:${site.email}`}>{site.email}</a>.
        </p>
      )}

      <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t-2 border-[#111] pt-6">
        <p className="text-[#666]">
          Or email <a className="font-semibold text-[#111] underline-offset-4 hover:underline" href={`mailto:${site.email}`}>{site.email}</a>
        </p>
        <button
          type="submit"
          disabled={pending}
          className="label-wide bg-[#111] px-6 py-4 text-white hover:bg-beam-deep disabled:cursor-wait disabled:opacity-60"
        >
          {pending ? "Sending…" : site.cta.quote}
        </button>
      </div>
    </form>
  );
}
