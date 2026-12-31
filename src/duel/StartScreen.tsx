import { type FormEvent, useEffect, useRef, useState } from 'react';
import { HomeTitle } from '../components/HomeTitle.tsx';
import { ModePicker } from '../components/ModePicker.tsx';
import type { DuelApi } from './api.ts';
import { NO_ANSWER, problemText } from './problems.ts';
import type { DuelReply, DuelView, ProblemCode } from './types.ts';

interface StartScreenProps {
  api: DuelApi;
  inviteCode: string;
  /** The name used last time, or empty. */
  name: string;
  notice: string;
  onMatch: (match: DuelView, name: string) => void;
  /** Looks for a stranger. The name isn't used, but stays in its field for later. */
  onSearch: (isHard: boolean, name: string) => void;
  onHome: () => void;
}

const CODE_PROBLEMS: ProblemCode[] = ['not-found', 'expired', 'room-full', 'own-room'];

interface Problem {
  field: 'name' | 'code' | 'none';
  text: string;
}

export function StartScreen({
  api,
  inviteCode,
  name: lastName,
  notice,
  onMatch,
  onSearch,
  onHome,
}: StartScreenProps) {
  const [name, setName] = useState(lastName);
  const [code, setCode] = useState(inviteCode);
  const [isHard, setIsHard] = useState(false);
  const [problem, setProblem] = useState<Problem>({ field: 'none', text: notice });
  const [isBusy, setIsBusy] = useState(false);
  /** Calls off the request that is on its way, for a player who goes home meanwhile. */
  const giveUp = useRef<AbortController>(null);
  useEffect(() => () => giveUp.current?.abort(), []);
  const nameInput = useRef<HTMLInputElement>(null);
  const codeInput = useRef<HTMLInputElement>(null);

  const showProblem = (code: ProblemCode) => {
    const text = problemText(code);
    if (code === 'bad-name') {
      setProblem({ field: 'name', text });
      nameInput.current?.focus();
    } else if (CODE_PROBLEMS.includes(code)) {
      setProblem({ field: 'code', text });
      codeInput.current?.focus();
    } else {
      setProblem({ field: 'none', text });
    }
  };

  const enter = async (request: (signal: AbortSignal) => Promise<DuelReply>) => {
    if (isBusy) return;
    setIsBusy(true);
    setProblem({ field: 'none', text: '' });
    giveUp.current = new AbortController();
    const reply = await request(giveUp.current.signal).catch(() => null);
    setIsBusy(false);
    // A player who is already in a match goes back to it, whatever they asked for.
    if (reply?.match) onMatch(reply.match, name.trim());
    else if (reply?.problem) showProblem(reply.problem);
    else setProblem({ field: 'none', text: NO_ANSWER });
  };

  const join = (event: FormEvent) => {
    event.preventDefault();
    enter((signal) => api.joinRoom(code, name.trim(), signal));
  };

  const edit = (change: () => void) => {
    setProblem({ field: 'none', text: '' });
    change();
  };
  const errorIn = (field: Problem['field']) => (problem.field === field ? problem.text : '');

  return (
    <div className="mx-auto min-h-dvh max-w-[26rem] px-4 pb-4">
      <header className="-ml-2 py-2">
        <HomeTitle onHome={onHome} />
      </header>
      <main className="flex flex-col gap-2">
        <h2 className="text-3xl font-semibold">{inviteCode ? 'Join a private room' : 'Duel'}</h2>
        <p role="status" className="empty:hidden">
          {errorIn('none')}
        </p>
        <Field
          label="Name"
          hint={inviteCode ? undefined : 'Strangers see a made-up name'}
          value={name}
          error={errorIn('name')}
          input={nameInput}
          onChange={(value) => edit(() => setName(value))}
        />
        {!inviteCode && (
          <>
            <div className="flex items-center justify-between gap-3">
              <span aria-hidden="true" className="text-xl">
                Mode
              </span>
              <ModePicker isHard={isHard} isLocked={false} onPick={setIsHard} />
            </div>
            <button
              type="button"
              className="action action-main"
              onClick={() => {
                if (!isBusy) onSearch(isHard, name);
              }}
            >
              Find a match
            </button>
            <button
              type="button"
              className="action"
              onClick={() => enter((signal) => api.createRoom(name.trim(), isHard, signal))}
            >
              Create a private room
            </button>
          </>
        )}
        <form className="mt-2 flex flex-col gap-2 border-t-2 border-line pt-3" onSubmit={join}>
          <Field
            label="Code"
            hint={inviteCode ? 'From your invite link' : 'From a friend who created a room'}
            value={code}
            error={errorIn('code')}
            input={codeInput}
            className="uppercase tracking-[0.2em]"
            onChange={(value) =>
              // Room for spaces and dashes that came along with a pasted code.
              edit(() => setCode(value.replace(/[^a-z0-9]/gi, '').slice(0, 5)))
            }
          />
          <button type="submit" className={inviteCode ? 'action action-main' : 'action'}>
            Join
          </button>
        </form>
      </main>
    </div>
  );
}

interface FieldProps {
  label: string;
  hint?: string;
  value: string;
  error: string;
  input: React.Ref<HTMLInputElement>;
  className?: string;
  onChange: (value: string) => void;
}

function Field({ label, hint, value, error, input, className = '', onChange }: FieldProps) {
  const id = `duel-${label.toLowerCase()}`;
  return (
    <div>
      <label htmlFor={id} className="block text-xl">
        {label}
      </label>
      <input
        ref={input}
        id={id}
        className={`field ${className}`}
        value={value}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        aria-invalid={error !== ''}
        aria-describedby={`${id}-error`}
        onChange={(event) => onChange(event.target.value)}
      />
      {/* The hint gives its place to the problem, so nothing moves. */}
      <p className="min-h-7">
        <span id={`${id}-error`} role="alert">
          {error}
        </span>
        {!error && hint && <span className="text-muted">{hint}</span>}
      </p>
    </div>
  );
}
