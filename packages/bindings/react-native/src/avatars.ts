/** Coalesce native image prefetches across surfaces and allow failed requests to retry. */
export class AvatarCache {
  private readonly entries = new Map<string, { pending: boolean, retryAt: number }>()

  constructor (private readonly limit = 128) {}

  warm (uri: string, fetch: (uri: string) => Promise<boolean>, now: () => number = Date.now): void {
    if (!/^https?:\/\//i.test(uri)) return
    const previous = this.entries.get(uri)
    if (previous && (previous.pending || now() < previous.retryAt)) return
    if (!previous && this.entries.size >= this.limit) {
      const finished = [...this.entries].find(([, entry]) => !entry.pending)
      if (!finished) return
      this.entries.delete(finished[0])
    }
    const entry = { pending: true, retryAt: 0 }
    this.entries.set(uri, entry)
    const finish = (ok: boolean) => {
      entry.pending = false
      entry.retryAt = ok ? Infinity : now() + 30_000
    }
    fetch(uri).then(finish, () => finish(false))
  }
}
