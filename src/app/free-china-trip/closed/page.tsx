import type { Metadata } from "next";
import { cache } from "react";
import { displayFont } from "@/components/CinematicExperience/fonts";
import { TripClosedExperience } from "@/components/TripAccess/TripClosedExperience";
import { TripWinnersExperience } from "@/components/TripAccess/TripWinnersExperience";
import { tripWinners } from "@/lib/server/lucky-draw";
import { TRIP_FACTS } from "@/lib/trip-legal";

/**
 * What every page under /free-china-trip/ shows once applications have closed (the owner, 2026-11-25). The door
 * (proxy.ts) rewrites to this from the first moment after 25 November, IST, so the address stays the one asked for; the
 * trip's Terms and Privacy Policy stay as they are. Before then its own address sends everyone to the trip, but an
 * admin signed in to the console, who sees it as it will be.
 *
 * Until the live draw has a winner, the time left until the winners are announced (TripClosedExperience). From then on
 * the winners (the owner, 2026-12-01, the morning of the draw: "the 5 winners are selected now list their names in page
 * now free china trip page congratulation to the winners animative perfection"): whoever holds each of the five live
 * seats now, read from the draw itself (tripWinners), never written into the page.
 *
 * Read again when the winners can change, at once: a live seat released or restored, the live draw cleared, or an
 * application marked spam or deleted, or put back, in Participants (revalidatePath in those routes); otherwise once a
 * day (ISR). It was read again every minute until 2026-12-04, when the Vercel bill showed every rebuild (a ~1.2 MB
 * page written to the ISR cache again) and the owner chose "only when the lucky draw changes". Its own title and
 * description, and never indexed: it stands in for the trip's pages, and it names people.
 */
export const revalidate = 86_400;

/** The winners, read once for the title and the page alike. */
const winners = cache(tripWinners);

export async function generateMetadata(): Promise<Metadata> {
  const robots = { index: false, follow: true };
  if (await winners()) {
    return {
      title: "Winners | Free China Business Trip | AFFHAN",
      description: "Congratulations to the winners of AFFHAN's Free China Business Trip, drawn live at random.",
      robots,
    };
  }
  return {
    title: `Winners announced ${TRIP_FACTS.winnersAnnounced} | Free China Business Trip | AFFHAN`,
    description: `Applications for AFFHAN's Free China Business Trip closed on ${TRIP_FACTS.applicationsClose}. The winners are announced on ${TRIP_FACTS.winnersAnnounced}.`,
    robots,
  };
}

export default async function FreeChinaTripClosedPage() {
  const won = await winners();
  return (
    <main className={`${displayFont.variable} cx pt-(--nav-h)`}>
      {won ? <TripWinnersExperience winners={won} /> : <TripClosedExperience />}
    </main>
  );
}
