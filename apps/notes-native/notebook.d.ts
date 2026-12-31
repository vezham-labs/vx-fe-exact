// vx-bot/NOTE: Mirrors the Exact module contract for standalone TypeScript checks.
declare module 'local/notebook' {
  export function readBook(): Promise<string>
  export function writeBook(change: {
    previous: string
    next: string
  }): Promise<boolean>
}
