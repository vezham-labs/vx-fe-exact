export const scenarios = {
  todos: {
    input: 'PASS blank disabled and rejected draft retained',
    offline: 'PASS offline add, trimming, count and restart',
    replay: 'PASS commit before lost reply and idempotent retry after restart',
    conflict:
      'PASS rejected offline deletion survived restart, stayed private and preserved the shared edit',
    shared: 'PASS complete, reopen and pull another member’s edit',
    deletion: 'PASS deletion, shared tombstone and empty state after restart',
    switches:
      'PASS workspace and account switches kept the North queue and draft private',
    membership:
      'PASS revoked membership cleared the view and one restored write reached the other account',
    expiry: 'PASS unauthorized and expired sessions cleared the signed-in view'
  },
  reminders: {
    share: 'PASS personal list, owner sharing, downgrade and removal',
    route: 'PASS same reminder by list and route, unknown list rejected',
    conflict:
      'PASS offline note, restart, stale update, conflict review and explicit discard',
    recurrence:
      'PASS lost response, cold retry, exactly one leap-day successor',
    revocation:
      'PASS viewer UI, revoked offline upload and removal of scoped local content'
  }
}
