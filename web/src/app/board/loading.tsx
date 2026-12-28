import "@/components/desk/desk.css";

export default function BoardLoading() {
  return (
    <div className="desk flex h-dvh flex-col" role="status" aria-label="Loading the apply desk">
      <div className="h-17 bg-(--paper)" />
      <div className="grid flex-1 md:grid-cols-[19rem_minmax(0,1fr)] xl:grid-cols-[21rem_minmax(0,1fr)_minmax(0,30rem)] 2xl:grid-cols-[23rem_minmax(0,1fr)_minmax(0,38rem)]">
        <div className="space-y-2 px-4 pt-16">
          {Array.from({ length: 6 }, (_, i) => <div key={i} className="h-16 rounded-lg bg-(--pick)" />)}
        </div>
        <div className="bg-(--paper) max-md:hidden md:rounded-tl-2xl" />
        <div className="bg-(--mat) max-xl:hidden" />
      </div>
    </div>
  );
}
