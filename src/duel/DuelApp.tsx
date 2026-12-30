import { HomeTitle } from '../components/HomeTitle.tsx';

/** Stands in for the duel screens until they are built. Only builds with a duel server show it. */
export default function DuelApp({ onHome }: { onHome: () => void }) {
  return (
    <div className="mx-auto min-h-dvh max-w-[33rem] px-2 py-2">
      <header>
        <HomeTitle onHome={onHome} />
      </header>
      <main className="px-1 pt-6">
        <h2 className="text-3xl font-semibold">Duel</h2>
        <p className="pt-2 text-muted">Private rooms aren't built yet. They come next.</p>
      </main>
    </div>
  );
}
