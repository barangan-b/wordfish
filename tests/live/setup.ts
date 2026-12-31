import type { TestProject } from 'vitest/node';
import { GUESTS, newSession } from './guests.ts';

declare module 'vitest' {
  interface ProvidedContext {
    sessions: string[];
  }
}

/** Signs in once for all files, because Supabase allows only 30 new guests an hour. */
export default async function setup(project: TestProject) {
  project.provide('sessions', await Promise.all(GUESTS.map(newSession)));
}
