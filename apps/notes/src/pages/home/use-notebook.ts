import { useCallback, useEffect, useRef, useState } from 'react'

import { type Change, type Notebook } from '@vx/notes'

import { access } from './storage'

export const useNotebook = () => {
  const [book, setBook] = useState<Notebook>()
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const updates = useRef<BroadcastChannel | undefined>(undefined)
  const merge = useCallback(
    (next: Notebook) =>
      setBook(current =>
        !current || current.revision <= next.revision ? next : current
      ),
    []
  )
  const refresh = useCallback(() => {
    void access()
      .then(result => merge(result.book))
      .catch(() =>
        setNotice(
          'Local notes unavailable. Check browser storage and try again.'
        )
      )
  }, [merge])
  useEffect(() => {
    window.addEventListener('focus', refresh)
    refresh()
    return () => window.removeEventListener('focus', refresh)
  }, [refresh])
  useEffect(() => {
    if (typeof BroadcastChannel !== 'function') return
    const channel = new BroadcastChannel('app.vezham.notes')
    updates.current = channel
    channel.addEventListener('message', refresh)
    return () => {
      channel.removeEventListener('message', refresh)
      channel.close()
      updates.current = undefined
    }
  }, [refresh])
  const submit = async (command: Change) => {
    setBusy(true)
    try {
      const result = await access(command)
      merge(result.book)
      setNotice(result.saved ? '' : result.message)
      if (result.saved) updates.current?.postMessage(result.book.revision)
      return result
    } catch {
      setNotice('Could not save on this device. Your draft is still open.')
      return undefined
    } finally {
      setBusy(false)
    }
  }
  return {
    book,
    submit,
    busy,
    notice,
    refresh,
    clearNotice: () => setNotice('')
  }
}
