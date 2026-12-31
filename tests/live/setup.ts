import type { TestProject } from 'vitest/node';
import { connect } from '../../src/duel/supabaseClient.ts';
import { CAPTCHA_TOKEN, GUESTS, memoryStorage } from './guests.ts';

declare module 'vitest' {
  interface ProvidedContext {
    sessions: string[];
  }
}

/** Signs in once for all files, because Supabase allows only 30 new guests an hour. */
export default async function setup(project: TestProject) {
  const sessions = await Promise.all(
    GUESTS.map(async () => {
      const { data, error } = await connect(memoryStorage()).auth.signInAnonymously({
        options: { captchaToken: CAPTCHA_TOKEN },
      });
      if (error) throw error;
      return JSON.stringify(data.session);
    }),
  );
  project.provide('sessions', sessions);
}
