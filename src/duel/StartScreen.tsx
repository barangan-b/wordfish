import { type FormEvent, useEffect, useRef, useState } from 'react';
import { HomeTitle } from '../components/HomeTitle.tsx';
import { ModePicker } from '../components/ModePicker.tsx';
import { vibrate } from '../vibration.ts';
import type { DuelApi } from './api.ts';
import { CODE_LENGTH, codeProblem, nameProblem } from './fieldProblems.ts';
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
  vibration: boolean;
  onMatch: (match: DuelView | GroupView, name: string) => void;
  /** Looks for a stranger. The name isn't used, but stays in its field for later. */
  onSearch: (isHard: boolean, name: string) => void;
  onHome: () => void;
}

const CODE_PROBLEMS: ProblemCode[] = ['not-found', 'expired', 'room-full', 'own-room', 'started'];

/** What is wrong with each field, and with neither of them. Empty where all is well. */
interface Problems {
  name: string;
  code: string;
  other: string;
}

const NO_PROBLEMS: Problems = { name: '', code: '', other: '' };

export function StartScreen({
  api,
  inviteCode,
  name: lastName,
  code: lastCode,
  notice,
  vibration,
  onMatch,
  onSearch,
  onHome,
}: StartScreenProps) {
  const [name, setName] = useState(lastName);
  const [code, setCode] = useState(inviteCode || lastCode);
  const [isHard, setIsHard] = useState(false);
  const [problems, setProblems] = useState<Problems>({ ...NO_PROBLEMS, other: notice });
  /** Counts refused tries, so each one can replay the wiggle. */
  const [refusals, setRefusals] = useState(0);
  const [isBusy, setIsBusy] = useState(false);
  /** Calls off the request that is on its way, for a player who goes home meanwhile. */
  const giveUp = useRef<AbortController>(null);
  useEffect(() => () => giveUp.current?.abort(), []);
  const nameInput = useRef<HTMLInputElement>(null);
  const codeInput = useRef<HTMLInputElement>(null);

  /** Points out every field that is wrong, and puts the cursor in the first. */
  const refuse = (wrong: Partial<Problems>) => {
    setProblems({ ...NO_PROBLEMS, ...wrong });
    if (!wrong.name && !wrong.code) return;
    setRefusals((count) => count + 1);
    vibrate(vibration, 'refusal');
    (wrong.name ? nameInput : codeInput).current?.focus();
  };

  const showProblem = (code: ProblemCode) => {
    const text = problemText(code);
    if (code === 'bad-name') refuse({ name: text });
    else if (CODE_PROBLEMS.includes(code)) refuse({ code: text });
    else refuse({ other: text });
  };

  const enter = async (request: (signal: AbortSignal) => Promise<DuelReply>) => {
    setIsBusy(true);
    setProblems(NO_PROBLEMS);
    giveUp.current = new AbortController();
    const reply = await request(giveUp.current.signal).catch(() => null);
    setIsBusy(false);
    // A player who is already in a match goes back to it, whatever they asked for.
    const match = reply && matchIn(reply);
    if (match) onMatch(match, name.trim());
    else if (reply?.problem) showProblem(reply.problem);
    else refuse({ other: NO_ANSWER });
  };

  const create = () => {
    if (isBusy) return;
    const wrong = { name: nameProblem(name) };
    if (wrong.name) refuse(wrong);
    else enter((signal) => api.createGroup(name.trim(), isHard, signal));
  };

  const join = (event: FormEvent) => {
    event.preventDefault();
    if (isBusy) return;
    const wrong = { name: nameProblem(name), code: codeProblem(code) };
    if (wrong.name || wrong.code) refuse(wrong);
    else enter((signal) => api.joinGroup(code, name.trim(), signal));
  };

  /** A field is no longer wrong once the player works on it. */
  const fixed = (field: 'name' | 'code') => setProblems({ ...problems, [field]: '', other: '' });
  const isTooOld = problems.other === TOO_OLD;
  const updateLine = <UpdateLine isTooOld={isTooOld} name={name} code={code} />;

  return (
    <div className="mx-auto min-h-dvh max-w-[26rem] px-4 pb-4">
      <header className="-ml-2 py-2">
        <HomeTitle onHome={onHome} />
      </header>
      <main className="flex flex-col">
        <h2 className="pb-2 text-3xl font-semibold">{inviteCode ? 'Join a room' : 'Duel'}</h2>
        <p role="status" className="pb-2 empty:hidden">
          {!isTooOld && problems.other}
        </p>
        {isTooOld && updateLine}
        <div
          className={`grid grid-cols-1 gap-x-3 ${inviteCode ? '' : 'min-[360px]:grid-cols-[minmax(0,1fr)_auto]'}`}
        >
          <Field
            id="duel-name"
            label="Name"
            // With an invitation there is only one thing to do, so Enter does it.
            form={inviteCode ? 'duel-join' : undefined}
            hint={inviteCode ? undefined : "Strangers won't see this name"}
            value={name}
            error={problems.name}
            refusals={refusals}
            input={nameInput}
            onChange={(value) => {
              fixed('name');
              setName(value);
            }}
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
            <button type="button" className="action mb-2" onClick={create}>
              Create a room
            </button>
          </>
        )}
        <form
          id="duel-join"
          className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3"
          onSubmit={join}
        >
          <Field
            id="duel-code"
            label="Room code"
            hint={inviteCode ? 'From your invite link' : undefined}
            value={code}
            error={problems.code}
            refusals={refusals}
            input={codeInput}
            className="uppercase tracking-[0.2em] placeholder:normal-case placeholder:tracking-normal"
            onChange={(value) => {
              fixed('code');
              // Room for spaces and dashes that came along with a pasted code.
              setCode(value.replace(/[^a-z0-9]/gi, '').slice(0, CODE_LENGTH));
            }}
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
  /** The form that Enter sends, for a field outside it. */
  form?: string;
  value: string;
  error: string;
  refusals: number;
  input: React.Ref<HTMLInputElement>;
  className?: string;
  onChange: (value: string) => void;
}

function Field(props: FieldProps) {
  const { id, label, hint, form, value, error, refusals, input, className = '', onChange } = props;
  return (
    <div>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        ref={input}
        id={id}
        form={form}
        className={`field placeholder:text-muted placeholder:opacity-100 ${className}`}
        placeholder={label}
        value={value}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        aria-invalid={error !== ''}
        data-wiggle={error ? (refusals % 2 ? 'odd' : 'even') : undefined}
        aria-describedby={`${id}-error`}
        onChange={(event) => onChange(event.target.value)}
      />
      {/* The hint gives its place to the problem, so nothing moves. */}
      <p className="min-h-7">
        <span id={`${id}-error`} role="alert" className="field-error">
          {error && (
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="11" fill="currentColor" />
              <path d="M12 6v7M12 17v.5" strokeLinecap="round" strokeWidth="3" />
            </svg>
          )}
          {error}
        </span>
        {!error && hint && <span className="text-muted">{hint}</span>}
      </p>
    </div>
  );
}
