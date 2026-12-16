import { describe, expect, it, vi } from 'vitest';
import { createPreferenceSaveQueue } from './preference-save-queue';

interface Prefs {
  theme: string;
  locale: string;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function setup(initial: Prefs = { theme: 'light', locale: 'id' }) {
  const states: Prefs[] = [];
  const save = vi.fn<(input: Partial<Prefs>) => Promise<Prefs>>();
  const queue = createPreferenceSaveQueue<Prefs>({
    initial,
    save,
    onState: (state) => states.push({ ...state }),
  });
  return { queue, save, states, last: () => states[states.length - 1] };
}

describe('createPreferenceSaveQueue', () => {
  it('shows the optimistic value and keeps the confirmed server value on success', async () => {
    const { queue, save, states, last } = setup();
    const request = deferred<Prefs>();
    save.mockReturnValue(request.promise);

    const saving = queue.save({ theme: 'dark' });
    expect(last()).toEqual({ theme: 'dark', locale: 'id' });

    request.resolve({ theme: 'dark', locale: 'en' });
    await saving;

    expect(queue.getConfirmed()).toEqual({ theme: 'dark', locale: 'en' });
    expect(last()).toEqual({ theme: 'dark', locale: 'en' });
    expect(states).toHaveLength(2);
  });

  it('rolls back to the confirmed value when the latest save fails', async () => {
    const { queue, save, last } = setup();
    const request = deferred<Prefs>();
    save.mockReturnValue(request.promise);

    const saving = queue.save({ theme: 'dark' });
    request.reject(new Error('server rejected'));
    await expect(saving).rejects.toThrow('server rejected');

    expect(queue.getConfirmed()).toEqual({ theme: 'light', locale: 'id' });
    expect(last()).toEqual({ theme: 'light', locale: 'id' });
  });

  it('a stale success never overwrites a newer confirmed state', async () => {
    const { queue, save, last } = setup();
    const first = deferred<Prefs>();
    const second = deferred<Prefs>();
    save.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

    const savingFirst = queue.save({ theme: 'dark' });
    const savingSecond = queue.save({ locale: 'en' });

    second.resolve({ theme: 'dark', locale: 'en' });
    await savingSecond;
    first.resolve({ theme: 'dark', locale: 'id' });
    await savingFirst;

    expect(queue.getConfirmed()).toEqual({ theme: 'dark', locale: 'en' });
    expect(last()).toEqual({ theme: 'dark', locale: 'en' });
  });

  it('does not roll back after a newer successful request', async () => {
    const { queue, save, last } = setup();
    const first = deferred<Prefs>();
    const second = deferred<Prefs>();
    save.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

    const savingFirst = queue.save({ theme: 'dark' });
    const savingSecond = queue.save({ locale: 'en' });

    second.resolve({ theme: 'dark', locale: 'en' });
    await savingSecond;
    first.reject(new Error('late failure'));
    await expect(savingFirst).rejects.toThrow('late failure');

    expect(last()).toEqual({ theme: 'dark', locale: 'en' });
  });

  it('rolls back to an earlier success when the latest request fails', async () => {
    const { queue, save, last } = setup();
    const first = deferred<Prefs>();
    const second = deferred<Prefs>();
    save.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

    const savingFirst = queue.save({ theme: 'dark' });
    const savingSecond = queue.save({ locale: 'en' });

    first.resolve({ theme: 'dark', locale: 'id' });
    await savingFirst;
    second.reject(new Error('latest failed'));
    await expect(savingSecond).rejects.toThrow('latest failed');

    expect(queue.getConfirmed()).toEqual({ theme: 'dark', locale: 'id' });
    expect(last()).toEqual({ theme: 'dark', locale: 'id' });
  });

  it('adopts a server-confirmed value on reload', () => {
    const { queue, last } = setup();
    queue.setConfirmed({ theme: 'dark', locale: 'en' });
    expect(queue.getConfirmed()).toEqual({ theme: 'dark', locale: 'en' });
    expect(last()).toBeUndefined();
  });
});
