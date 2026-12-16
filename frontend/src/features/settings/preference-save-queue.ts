export interface PreferenceSaveQueueOptions<T> {
  initial: T;
  save: (input: Partial<T>) => Promise<T>;
  onState: (state: T) => void;
}

export interface PreferenceSaveQueue<T> {
  getConfirmed(): T;
  /** Adopt a server-confirmed value (initial load or reload). */
  setConfirmed(value: T): void;
  save(input: Partial<T>): Promise<T>;
}

/**
 * Serializes optimistic preference saves:
 * - the optimistic value is shown immediately,
 * - a successful response becomes the new confirmed value,
 * - a failed latest request rolls back to the last confirmed value,
 * - a stale response never overwrites a newer confirmed state.
 */
export function createPreferenceSaveQueue<T>(
  options: PreferenceSaveQueueOptions<T>,
): PreferenceSaveQueue<T> {
  let confirmed = options.initial;
  let current = options.initial;
  let pending = 0;
  let latestConfirmedRequest = 0;

  return {
    getConfirmed: () => confirmed,
    setConfirmed: (value: T) => {
      confirmed = value;
      current = value;
    },
    save: async (input: Partial<T>): Promise<T> => {
      const requestId = (pending += 1);
      current = { ...current, ...input };
      options.onState(current);

      try {
        const saved = await options.save(input);
        if (requestId >= latestConfirmedRequest) {
          latestConfirmedRequest = requestId;
          confirmed = saved;
        }
        if (requestId === pending) {
          current = saved;
          options.onState(saved);
        }
        return saved;
      } catch (error) {
        if (requestId === pending) {
          current = confirmed;
          options.onState(confirmed);
        }
        throw error;
      }
    },
  };
}
