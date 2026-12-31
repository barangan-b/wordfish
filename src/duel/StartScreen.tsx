import { type FormEvent, useEffect, useRef, useState } from 'react';
import { HomeTitle } from '../components/HomeTitle.tsx';
import { ModePicker } from '../components/ModePicker.tsx';
import type { DuelApi } from './api.ts';
import { NO_ANSWER, problemText, TOO_OLD } from './problems.ts';
import {
  type DuelReply,
  type DuelView,
  type GroupView,
  matchIn,
  type ProblemCode,
} from './types.ts';
import { UpdateLine } from './UpdateLine.tsx';

interface StartScreenProps {
  api: DuelApi;
  inviteCode: string;
  /** The name used last time, or empty. */
  name: string;
  /** What to fill in when there is no invite. */
  code: string;
  notice: string;
  onMatch: (match: DuelView | GroupView, name: string) => void;
  /** Looks for a stranger. The name isn't used, but stays in its field for later. */
  onSearch: (isHard: boolean, name: string) => void;
  onHome: () => void;
}

const CODE_PROBLEMS: ProblemCode[] = ['not-found', 'expired', 'room-full', 'own-room', 'started'];

interface Problem {
  field: 'name' | 'code' | 'none';
  text: string;
}

export function StartScreen({
  api,
  inviteCode,
  name: lastName,
  code: lastCode,
  notice,
  onMatch,
  onSearch,
  onHome,
}: StartScreenProps) {
  const [name, setName] = useState(lastName);
  const [code, setCode] = useState(inviteCode || lastCode);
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
    const match = reply && matchIn(reply);
    if (match) onMatch(match, name.trim());
    else if (reply?.problem) showProblem(reply.problem);
    else setProblem({ field: 'none', text: NO_ANSWER });
  };

  const join = (event: FormEvent) => {
    event.preventDefault();
    enter((signal) => api.joinGroup(code, name.trim(), signal));
  };

  const edit = (change: () => void) => {
    setProblem({ field: 'none', text: '' });
    change();
  };
  const isTooOld = problem.text === TOO_OLD;
  const updateLine = <UpdateLine isTooOld={isTooOld} name={name} code={code} />;
  const errorIn = (field: Problem['field']) => (problem.field === field ? problem.text : '');

  return (
    <div className="mx-auto min-h-dvh max-w-[26rem] px-4 pb-4">
      <header className="-ml-2 py-2">
        <HomeTitle onHome={onHome} />
      </header>
      <main className="flex flex-col">
        <h2 className="pb-2 text-3xl font-semibold">{inviteCode ? 'Join a room' : 'Duel'}</h2>
        <p role="status" className="pb-2 empty:hidden">
          {!isTooOld && errorIn('none')}
        </p>
        {isTooOld && updateLine}
        <div className="grid grid-cols-1 gap-x-3 min-[360px]:grid-cols-[minmax(0,1fr)_auto]">
          <Field
            id="duel-name"
            label="Name"
            hint={inviteCode ? undefined : "Strangers won't see this name"}
            value={name}
            error={errorIn('name')}
            input={nameInput}
            onChange={(value) => edit(() => setName(value))}
          />
          {!inviteCode && (
            <div className="duel-mode">
              <ModePicker isHard={isHard} isLocked={false} onPick={setIsHard} />
            </div>
          )}
        </div>
        {!inviteCode && (
          <>
            <h3 className="py-1 text-muted">Play with anyone</h3>
            <button
              type="button"
              className="action action-main"
              onClick={() => {
                if (!isBusy) onSearch(isHard, name);
              }}
            >
              Find a match, 1 against 1
            </button>
            <h3 className="pt-4 pb-1 text-muted">Play with friends</h3>
            <button
              type="button"
              className="action mb-2"
              onClick={() => enter((signal) => api.createGroup(name.trim(), isHard, signal))}
            >
              Create a room
            </button>
          </>
        )}
        <form className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3" onSubmit={join}>
          <Field
            id="duel-code"
            label="Room code"
            hint={inviteCode ? 'From your invite link' : undefined}
            value={code}
            error={errorIn('code')}
            input={codeInput}
            className="uppercase tracking-[0.2em] placeholder:normal-case placeholder:tracking-normal"
            onChange={(value) =>
              // Room for spaces and dashes that came along with a pasted code.
              edit(() => setCode(value.replace(/[^a-z0-9]/gi, '').slice(0, 5)))
            }
          />
          <button type="submit" className={inviteCode ? 'action action-main' : 'action'}>
            Join
          </button>
        </form>
        {/* Below the rest, so nothing moves under a finger. */}
        {!isTooOld && updateLine}
      </main>
    </div>
  );
}

interface FieldProps {
  id: string;
  label: string;
  hint?: string;
  value: string;
  error: string;
  input: React.Ref<HTMLInputElement>;
  className?: string;
  onChange: (value: string) => void;
}

function Field({ id, label, hint, value, error, input, className = '', onChange }: FieldProps) {
  return (
    <div>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        ref={input}
        id={id}
        className={`field placeholder:text-muted placeholder:opacity-100 ${className}`}
        placeholder={label}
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
