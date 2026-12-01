// Types for the tests (the script itself is plain JavaScript so it runs with nothing installed).
export const VERSION: string;
export const DOGE_KEYS: string[];
export const ENDPOINTS: string[];
export const REGIONAL: string[];
export const ANY_SPELLING: string;
export function buildQuery(timeoutSec?: number, anySpelling?: boolean): string;
export function countKeys(elements: any[]): Record<string, number>;
export function userAgent(contact?: string): string;
export function checkAnswer(status: number, text: string): any;
export function backoffMs(attempt: number, retryAfter?: string | null, rnd?: () => number): number;
export function fetchOverpass(o: { query: string; endpoints?: string[]; maxTries?: number; timeoutMs?: number; contact?: string; fetchImpl?: typeof fetch; sleep?: (ms: number) => Promise<void>; log?: (m: string) => void }): Promise<{ data: any; endpoint: string; attempts: number }>;
export function mergeAnswers(answers: any[]): any;
export function main(argv?: string[], deps?: { fetchImpl?: typeof fetch; sleep?: (ms: number) => Promise<void>; log?: (m: string) => void }): Promise<{ out: string; count: number; sha: string } | null>;
