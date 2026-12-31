import type { SupabaseClient } from '@supabase/supabase-js';
import wordListVersion from '../data/version.json' with { type: 'json' };
import type { DuelApi } from './api.ts';
import type { DuelReply } from './types.ts';

/** After this long without an answer, the server counts as out of reach. */
const TIMEOUT = 8_000;
/** How often to report a lost live connection, which makes the app ask for the match instead. */
const REPORT_EVERY = 2_000;

const CAPTCHA_FAILED: DuelReply = { match: null, problem: 'captcha-failed' };

/** Waits for something that may take a while without it counting as a slow server. */
type Untimed = <T>(work: Promise<T>) => Promise<T>;

/** One guest being made, for everyone who asked for something meanwhile. */
interface SignIn {
  token: Promise<string | null>;
  done: Promise<DuelReply | null>;
  /** How many still want it. */
  waiting: number;
  /** Ends the captcha, if it is still running. */
  callOff: () => void;
}

/**
 * Plays through Supabase. `load` gets the library, which is too big for the first download.
 * `captcha` gets the proof that a new guest is a person.
 */
export function createSupabaseApi(
  load: () => Promise<SupabaseClient>,
  captcha: (signal: AbortSignal) => Promise<string>,
): DuelApi {
  let loading: Promise<SupabaseClient> | undefined;
  let signingIn: SignIn | undefined;
  /** Done once the last live channel is gone. The library can't open a second one before. */
  let closing: Promise<unknown> = Promise.resolve();

  function library(): Promise<SupabaseClient> {
    loading ??= load().catch((error) => {
      loading = undefined;
      throw error;
    });
    return loading;
  }

  function startSignIn(client: SupabaseClient): SignIn {
    const stop = new AbortController();
    let isChecked = false;
    const end = () => {
      if (signingIn === started) signingIn = undefined;
    };
    const token = captcha(stop.signal)
      .catch(() => null)
      .finally(() => {
        isChecked = true;
      });
    const done = token.then((captchaToken) => {
      if (stop.signal.aborted) return null;
      return makeGuest(client, captchaToken);
    });
    done.then(end, end);
    const callOff = () => {
      // Too late to stop, but the guest is of use to the next one.
      if (isChecked) return;
      end();
      stop.abort();
    };
    const started: SignIn = { token, done, waiting: 0, callOff };
    return started;
  }

  /** Makes a guest, or returns why it can't. Calls at the same moment share it. */
  async function signIn(
    client: SupabaseClient,
    untimed: Untimed,
    giveUp?: AbortSignal,
  ): Promise<DuelReply | null> {
    giveUp?.throwIfAborted();
    signingIn ??= startSignIn(client);
    const mine = signingIn;
    mine.waiting++;
    const leave = () => {
      if (--mine.waiting === 0) mine.callOff();
    };
    giveUp?.addEventListener('abort', leave, { once: true });
    try {
      await untimed(mine.token);
      return await mine.done;
    } finally {
      giveUp?.removeEventListener('abort', leave);
    }
  }

  async function makeGuest({ auth }: SupabaseClient, captchaToken: string | null) {
    if (captchaToken === null) {
      if (navigator.onLine === false) throw new Error('Offline');
      return CAPTCHA_FAILED;
    }
    const { error } = await auth.signInAnonymously({ options: { captchaToken } });
    if (error?.code === 'captcha_failed') return CAPTCHA_FAILED;
    if (error) throw error;
    return null;
  }

  /** What to answer without a guest. Only creating or joining a room and searching make one. */
  function withoutGuest(name: string, args: object): DuelReply | null {
    if ('match_id' in args) return { match: null, problem: 'no-match' };
    return name === 'duel_current' ? { match: null } : null;
  }

  async function ask(
    name: string,
    args: object,
    signal: AbortSignal,
    untimed: Untimed,
    giveUp?: AbortSignal,
  ): Promise<DuelReply> {
    const client = await library();
    const { data: saved, error: lost } = await client.auth.getSession();
    if (isTemporary(lost)) throw lost;
    if (!saved.session) {
      const reply = withoutGuest(name, args);
      if (reply) return reply;
      signal.throwIfAborted();
      const problem = await signIn(client, untimed, giveUp);
      if (problem) return problem;
    }

    const send = async () => {
      signal.throwIfAborted();
      giveUp?.throwIfAborted();
      return client.rpc(name, args).abortSignal(signal);
    };
    let answer = await send();
    if (answer.status === 401) {
      // The sign-in ran out without the app noticing, because the clock of this device is wrong.
      const { error: refused } = await client.auth.refreshSession();
      if (isTemporary(refused)) throw refused;
      answer = await send();
      if (answer.status === 401 && refused) {
        const reply = withoutGuest(name, args);
        if (reply) return reply;
        signal.throwIfAborted();
        const problem = await signIn(client, untimed, giveUp);
        if (problem) return problem;
        answer = await send();
      }
    }

    const { data, error, status } = answer;
    // Asking again won't help, unlike when the server can't be reached.
    if (error?.code === '42501' && status !== 401 && 'match_id' in args) {
      return { match: null, problem: 'no-match' };
    }
    if (error) throw new Error(`${name} failed: ${status} ${error.message}`);
    return data as DuelReply;
  }

  function call(name: string, args: object = {}, giveUp?: AbortSignal): Promise<DuelReply> {
    const stop = new AbortController();
    return new Promise((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout>;
      const start = () => {
        timer = setTimeout(() => {
          const error = new Error(`${name} took too long`);
          stop.abort(error);
          reject(error);
        }, TIMEOUT);
      };
      start();
      const untimed: Untimed = async (work) => {
        clearTimeout(timer);
        const result = await work;
        start();
        return result;
      };
      ask(name, args, stop.signal, untimed, giveUp)
        .then(resolve, reject)
        .finally(() => clearTimeout(timer));
    });
  }

  return {
    createRoom: (name, isHard, giveUp) =>
      call(
        'duel_create_room',
        { player_name: name, is_hard: isHard, list_version: wordListVersion },
        giveUp,
      ),
    joinRoom: (code, name, giveUp) =>
      call(
        'duel_join_room',
        { room_code: code, player_name: name, list_version: wordListVersion },
        giveUp,
      ),
    findMatch: (isHard, giveUp) =>
      call('duel_find_match', { is_hard: isHard, list_version: wordListVersion }, giveUp),
    current: () => call('duel_current'),
    getMatch: (id) => call('duel_get_match', { match_id: id }),
    submitGuess: (id, round, turn, word) =>
      call('duel_submit_guess', {
        match_id: id,
        round_number: round,
        turn_number: turn,
        guess: word,
      }),
    ready: (id, word) => call('duel_ready', { match_id: id, word }),
    heartbeat: (id) => call('duel_heartbeat', { match_id: id }),
    leave: (id) => call('duel_leave', { match_id: id }),
    rematch: (id) => call('duel_rematch', { match_id: id }),
    createGroup: (name, isHard, giveUp) =>
      call(
        'duel_create_group',
        { player_name: name, is_hard: isHard, list_version: wordListVersion },
        giveUp,
      ),
    joinGroup: (code, name, giveUp) =>
      call(
        'duel_join_group',
        { room_code: code, player_name: name, list_version: wordListVersion },
        giveUp,
      ),
    start: (id) => call('duel_start', { match_id: id }),
    removePlayer: (id, seat) => call('duel_remove_player', { match_id: id, seat }),
    newCode: (id) => call('duel_new_code', { match_id: id }),
    playAgain: (id) => call('duel_play_again', { match_id: id }),

    subscribe(id, on) {
      let isStopped = false;
      /** Closed by the server, or never opened. The library doesn't bring those back. */
      let isDead = false;
      let timer: ReturnType<typeof setInterval> | undefined;
      let close = async () => {};

      const lose = () => {
        if (timer) return;
        on.connection(false);
        timer = setInterval(() => {
          on.connection(false);
          if (isDead) reopen();
        }, REPORT_EVERY);
      };

      const open = async () => {
        const client = await library();
        if (isStopped) return;
        // The server decides who may listen by the sign-in it gets when the channel opens.
        await client.realtime.setAuth();
        if (isStopped) return;
        const channel = client.channel(`duel:${id}`, { config: { private: true } });
        let isClosed = false;
        close = async () => {
          isClosed = true;
          await client.removeChannel(channel);
        };
        channel
          .on('broadcast', { event: 'changed' }, ({ payload }) => {
            if (!isStopped) on.change({ version: payload.version, guess: payload.guess });
          })
          .subscribe((status) => {
            if (isStopped || isClosed) return;
            if (status === 'SUBSCRIBED') {
              clearInterval(timer);
              timer = undefined;
              on.connection(true);
            } else {
              isDead ||= status === 'CLOSED';
              lose();
            }
          });
      };

      const reopen = () => {
        isDead = false;
        closing = closing
          .then(() => close())
          .catch(() => {})
          .then(() => (isStopped ? undefined : open()))
          .catch(() => {
            if (isStopped) return;
            isDead = true;
            lose();
          });
      };

      reopen();
      return () => {
        isStopped = true;
        clearInterval(timer);
        closing = closing.then(() => close()).catch(() => {});
      };
    },
  };
}

/** Whether signing in failed for now, such as without a network. Otherwise the guest is gone. */
function isTemporary(error: { name: string; status?: number } | null): boolean {
  return error?.name === 'AuthRetryableFetchError' || error?.status === 429;
}
