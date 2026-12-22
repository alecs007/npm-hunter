import { RequestError } from './request-error.js';

/** CodeQL needs gigabytes of memory, so only one task uses it at a time. */
export class CodeqlLock {
  #busy: string | undefined;

  /** Takes the lock, or explains what holds it. Returns a function that releases it. */
  acquire(busyMessage: string): () => void {
    if (this.#busy !== undefined) throw new RequestError(409, this.#busy);
    this.#busy = busyMessage;
    return () => {
      this.#busy = undefined;
    };
  }
}
