/** A message that says the stream itself is broken. The end of a failed action also has an `error`: that one belongs to the action, and nothing was read wrong. */
export const isStreamError = (m: any): boolean => !!m?.error && m.type !== 'end';
