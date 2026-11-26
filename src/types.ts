export type Signer = { id: number; verifying_share: string; commitment: string | null; signature_share: string | null };
export type Snapshot = { stage: number; group_key: string; randomized_key: string | null; signers: Signer[]; active_signers: number[]; message: string };
export type Transcript = { format: string; version: number; suite: string; message: string; randomized_verifying_key: string; signature: string; signer_ids: number[]; threshold: number; total_signers: number; context: string };
export type Attempt = { mode: string; aggregated: boolean; valid: boolean; signature: string | null; detail: string; transcript: Transcript | null };
export type Verification = { valid: boolean; message: string; randomized_verifying_key: string; note: string };
export type Engine = { snapshot(): string; commit(ids: string, message: string): string; sign(): string; attempt(mode: string, message: string): string; reset_round(): string; free(): void };
export type CryptoModule = { default(): Promise<unknown>; Drill: new () => Engine; verify_transcript(input: string): string };
