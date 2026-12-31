import { expect, test } from 'vitest';
import { reaches } from './updates.ts';

class FakeWorker extends EventTarget {
  state: ServiceWorkerState = 'installing';
  become(state: ServiceWorkerState) {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}
const install = () => {
  const worker = new FakeWorker();
  return { worker, isInstalled: reaches(worker as unknown as ServiceWorker, 'installed') };
};

test('a new version that starts at once counts as installed too', async () => {
  const { worker, isInstalled } = install();
  worker.become('activating');
  worker.become('activated');
  expect(await Promise.race([isInstalled, 'still waiting'])).toBe(true);
});

test('a download that fails is noticed', async () => {
  const { worker, isInstalled } = install();
  worker.become('redundant');
  expect(await isInstalled).toBe(false);
});
