const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
/** Long enough for a puzzle. */
const TIMEOUT = 2 * 60_000;

/** The part of Cloudflare Turnstile that is used here. */
interface Turnstile {
  render(box: HTMLElement, options: object): string | undefined;
  remove(id: string): void;
}

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let loading: Promise<Turnstile> | undefined;

/** Loads the script when it is first needed, so solo players never get it. */
function turnstile(): Promise<Turnstile> {
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      script.remove();
      loading = undefined;
      reject(new Error('The captcha did not load'));
    };
    script.src = SCRIPT;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : fail());
    script.onerror = fail;
    document.head.append(script);
  });
  return loading;
}

/**
 * Asks Cloudflare whether a person is playing, and returns the proof for one sign-in. Most people
 * see nothing. For the others a popup opens with something to click. `signal` calls it off, so the
 * popup can't open over another screen.
 */
export async function askCaptcha(siteKey: string, signal: AbortSignal): Promise<string> {
  signal.throwIfAborted();
  const dialog = document.createElement('dialog');
  dialog.className =
    'captcha m-auto w-fit max-w-full border-2 border-line bg-panel p-1.5 text-ink backdrop:bg-black/60';
  dialog.setAttribute('aria-labelledby', 'captcha-title');
  // Nothing to hear either, until it opens.
  dialog.ariaHidden = 'true';
  const title = document.createElement('h2');
  title.id = 'captcha-title';
  title.className = 'px-1 pb-2 text-xl font-semibold';
  title.textContent = "Checking that you're human";
  const box = document.createElement('div');
  dialog.append(title, box);
  document.body.append(dialog);

  let timer: ReturnType<typeof setTimeout> | undefined;
  let remove = () => {};
  try {
    return await new Promise<string>((resolve, reject) => {
      const fail = (reason: string) => reject(new Error(`The captcha ${reason}`));
      timer = setTimeout(() => fail('took too long'), TIMEOUT);
      dialog.onclose = () => fail('was closed');
      signal.addEventListener('abort', () => fail('was called off'), { once: true });
      turnstile().then((api) => {
        // Given up on while the script was loading.
        if (!dialog.isConnected) return;
        const id = api.render(box, {
          sitekey: siteKey,
          appearance: 'interaction-only',
          theme: 'dark',
          retry: 'never',
          'response-field': false,
          callback: resolve,
          'error-callback': (code: string) => {
            fail(`failed with ${code}`);
            // Handled here, so Cloudflare needn't log it.
            return true;
          },
          'unsupported-callback': () => fail('does not work in this browser'),
          'before-interactive-callback': () => {
            dialog.ariaHidden = null;
            dialog.showModal();
          },
        });
        if (id) remove = () => api.remove(id);
        else fail('did not open');
      }, reject);
    });
  } finally {
    clearTimeout(timer);
    remove();
    // Closing it first puts the focus back where it was.
    dialog.close();
    dialog.remove();
  }
}
