/** A local language model that answers with JSON. */
export type TriageModel = {
  /** The model's name and digest, or null when it cannot be used now. */
  describe: () => Promise<{ name: string; digest: string } | null>;
  /** Returns the model's answer, which should match `schema`. */
  answer: (request: {
    system: string;
    user: string;
    schema: object;
    signal: AbortSignal;
  }) => Promise<string>;
};
