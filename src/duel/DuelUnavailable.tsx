import { HomeTitle } from '../components/HomeTitle.tsx';
import { NO_ANSWER } from './problems.ts';

/** Takes the place of the duel screens when they couldn't be downloaded. */
export function DuelUnavailable({ onHome }: { onHome: () => void }) {
  return (
    <div className="mx-auto max-w-[26rem] px-4">
      <header className="-ml-2 py-2">
        <HomeTitle onHome={onHome} />
      </header>
      <p role="status" className="text-xl">
        {NO_ANSWER}
      </p>
    </div>
  );
}
