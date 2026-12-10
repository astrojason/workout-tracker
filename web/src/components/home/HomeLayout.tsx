import type { ReactNode } from "react";

// Home: starting a workout and the training overview, on one page at every width. The overview is for
// wide screens: hidden on phones, stacked under the workout cards on a tablet, beside them when there's room.
export function HomeLayout({ banner, overview, training }: { banner?: ReactNode; overview: ReactNode; training: ReactNode }) {
  return (
    <div className="max-w-[1500px] mx-auto p-4 lg:p-8">
      {banner}
      <div className="grid gap-8 items-start xl:grid-cols-[360px_minmax(0,1fr)]">
        <div className="w-full min-w-0 max-w-lg mx-auto">{training}</div>
        <div className="hidden lg:block min-w-0">{overview}</div>
      </div>
    </div>
  );
}
