import { useEffect, useState } from 'react'

import { Button } from '@vezham/react-v3'

import { card, change, directory, pageSize, route } from '@vx/crm'

const sessionKey = 'vx.crm.pilot.1'

const Avatar = ({ name, id }: { name: string; id: number }) => {
  return (
    <span aria-hidden="true" className={'crm-avatar shade-' + (id % 5)}>
      {name
        .split(' ')
        .slice(0, 2)
        .map(word => word[0])
        .join('')}
    </span>
  )
}

const restore = () => {
  if (typeof window === 'undefined') return ''
  try {
    const raw = sessionStorage.getItem(sessionKey)
    if (!raw) return ''
    const rows: unknown = JSON.parse(raw)
    if (
      Array.isArray(rows) &&
      rows.length <= 10000 &&
      rows.every(
        row =>
          row &&
          typeof row.link === 'string' &&
          route(row.link)?.space === 'north' &&
          typeof row.pending === 'boolean' &&
          [row.note, row.attachment, row.remote].every(
            text => typeof text === 'string' && text.length <= 240
          ) &&
          Array.isArray(row.history) &&
          row.history.length <= 12 &&
          row.history.every(
            (event: unknown) =>
              typeof event === 'string' &&
              ['edit', 'sync', 'conflict', 'attach', 'mine', 'theirs'].includes(
                event
              )
          )
      )
    )
      return raw
  } catch {
    return null
  }
  return null
}

const Home = () => {
  const [ready, setReady] = useState(false)
  const [compact, setCompact] = useState(false)
  const ContactHeading = compact ? 'h1' : 'h2'
  const SectionHeading = compact ? 'h2' : 'h3'
  const [es, setEs] = useState(false)
  const [space, setSpace] = useState('north')
  const [selected, setSelected] = useState(0)
  const [query, setQuery] = useState('')
  const [leads, setLeads] = useState(false)
  const [descending, setDescending] = useState(false)
  const [offset, setOffset] = useState(0)
  const [draft, setDraft] = useState('')
  const [initial] = useState(restore)
  const [snapshot, setSnapshot] = useState(initial ?? '')
  const [problem, setProblem] = useState(false)
  const [temporary, setTemporary] = useState(initial === null)

  useEffect(() => {
    // vx-bot/NOTE: On narrow screens the contact replaces the directory heading.
    const layout = window.matchMedia?.('(width <= 53.125rem)')
    const resize = () => setCompact(layout?.matches ?? false)
    resize()
    layout?.addEventListener('change', resize)
    return () => layout?.removeEventListener('change', resize)
  }, [])
  useEffect(() => {
    const navigate = () => {
      const target = route(window.location.hash)
      if (target) setSpace(target.space)
      setSelected(target?.id ?? 0)
      setDraft('')
      setProblem(false)
    }
    const frame = window.requestAnimationFrame(() => {
      navigate()
      setReady(true)
    })
    window.addEventListener('hashchange', navigate)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('hashchange', navigate)
    }
  }, [])

  const entry = card(snapshot, space, selected)
  const page = directory(space, query, leads, descending, offset)
  const label = (en: string, spanish: string) => (es ? spanish : en)
  const status = space === 'north' ? 'Editor' : label('Viewer', 'Lectura')
  const total = page.count.toLocaleString(es ? 'es-ES' : 'en-US')
  const heading =
    page.count === 1
      ? label('contact', 'contacto')
      : label('contacts', 'contactos')
  const events: Record<string, string> = {
    edit: label('Edited offline', 'Edición local'),
    attach: label('Attached brief.txt', 'Adjunto brief.txt'),
    sync: label('Synced', 'Sincronizado'),
    conflict: label('Conflicting edit', 'Conflicto'),
    mine: label('Kept local note', 'Nota local'),
    theirs: label('Used remote note', 'Nota remota')
  }
  const close = () => {
    window.history.replaceState(
      null,
      '',
      window.location.pathname + window.location.search
    )
    setSelected(0)
    setDraft('')
    setProblem(false)
  }
  const find = (text: string) => {
    setQuery(text)
    setOffset(0)
  }
  const switchSpace = (next: string) => {
    close()
    setSpace(next)
    find('')
    setLeads(false)
    setDescending(false)
  }
  const apply = (kind: string) => {
    const result = change(snapshot, space, selected, kind, draft)
    setProblem(!result.saved)
    if (!result.saved) return
    setSnapshot(result.snapshot)
    setDraft('')
    try {
      sessionStorage.setItem(sessionKey, result.snapshot)
    } catch {
      setTemporary(true)
    }
  }
  const share = async () => {
    const file = new File([entry.attachment], 'brief.txt', {
      type: 'text/plain'
    })
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] })
        return
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return
    }
    document.getElementById('crm-file')?.click()
  }
  return (
    <div
      className="crm"
      inert={!ready}
      lang={es ? 'es' : 'en'}
      data-open={selected > 0}>
      <header className="crm-top">
        <div className="crm-brand">
          <svg viewBox="0 0 36 36" width="32" height="32" aria-hidden="true">
            <rect width="36" height="36" rx="11" fill="#1b5346" />
            <path d="M8 10h6l7 16h-6z" fill="#d4f79b" />
            <path d="M23 10h6l-6 14-3-7z" fill="#fff" />
          </svg>
          Vezham CRM
        </div>
        <div className="crm-tools">
          <span className="crm-role">{status}</span>
          <select
            aria-label={label('Workspace', 'Espacio')}
            value={space}
            onChange={event => switchSpace(event.target.value)}>
            <option value="north">North</option>
            <option value="south">South</option>
          </select>
          <Button
            size="sm"
            className="crm-quiet"
            variant="ghost"
            onPress={() => setEs(!es)}>
            {es ? 'EN' : 'ES'}
          </Button>
        </div>
      </header>
      <div className="crm-body">
        <section
          className="crm-list"
          hidden={compact && selected > 0}
          aria-label={label('Directory', 'Directorio')}>
          <div className="crm-title">
            <div>
              <p className="crm-caption">
                {label('Directory', 'Directorio')} / {status}
              </p>
              <h1>{label('Contacts', 'Contactos')}</h1>
            </div>
            <span role="status">
              {total} {heading}
            </span>
          </div>
          <div className="crm-controls">
            <label className="crm-search">
              <svg
                viewBox="0 0 24 24"
                width="19"
                height="19"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true">
                <circle cx="10" cy="10" r="7" />
                <path d="m15 15 6 6" />
              </svg>
              <input
                type="search"
                value={query}
                placeholder={label(
                  'Search by name, company or ID',
                  'Nombre, empresa o ID'
                )}
                aria-label={label('Search contacts', 'Buscar contactos')}
                onChange={event => find(event.target.value)}
              />
            </label>
            <div className="crm-segment">
              <button
                type="button"
                aria-pressed={!leads}
                onClick={() => {
                  setLeads(false)
                  setOffset(0)
                }}>
                {label('All', 'Todos')}
              </button>
              <button
                type="button"
                aria-pressed={leads}
                onClick={() => {
                  setLeads(true)
                  setOffset(0)
                }}>
                {label('Leads', 'Prospectos')}
              </button>
            </div>
            <button
              type="button"
              className="crm-sort"
              onClick={() => {
                setDescending(!descending)
                setOffset(0)
              }}>
              {descending ? 'ID ↓' : 'ID ↑'}
            </button>
          </div>
          <div className="crm-table">
            <table hidden={!page.count}>
              <thead>
                <tr>
                  <th scope="col">{label('Name', 'Nombre')}</th>
                  <th scope="col">{label('Company', 'Empresa')}</th>
                  <th scope="col">{label('Stage', 'Etapa')}</th>
                  <th
                    scope="col"
                    aria-sort={descending ? 'descending' : 'ascending'}>
                    ID
                  </th>
                </tr>
              </thead>
              <tbody>
                {page.rows.map(row => (
                  <tr key={row.id} data-current={selected === row.id}>
                    <td>
                      <a
                        href={row.link}
                        aria-current={selected === row.id ? 'true' : undefined}>
                        <Avatar name={row.name} id={row.id} />
                        <span>
                          {row.name}
                          <small>{row.company}</small>
                        </span>
                      </a>
                    </td>
                    <td>
                      <button
                        className="crm-firm"
                        type="button"
                        onClick={() => find(row.company)}>
                        {row.company}
                      </button>
                    </td>
                    <td>
                      <span className={row.lead ? 'crm-tag lead' : 'crm-tag'}>
                        {row.lead
                          ? label('Lead', 'Prospecto')
                          : label('Client', 'Cliente')}
                      </span>
                    </td>
                    <td>#{row.id}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!page.count && (
              <div className="crm-empty">
                {label('No matching contacts', 'Sin resultados')}{' '}
                <Button
                  className="crm-quiet"
                  variant="ghost"
                  onPress={() => {
                    find('')
                    setLeads(false)
                  }}>
                  {label('Reset filters', 'Restablecer')}
                </Button>
              </div>
            )}
            <footer className="crm-pager">
              <span>
                {page.count ? offset + 1 : 0}–{offset + page.rows.length} /{' '}
                {total}
              </span>
              <Button
                className="crm-quiet"
                variant="ghost"
                isDisabled={!offset}
                onPress={() => setOffset(offset - pageSize)}>
                {label('Previous', 'Anterior')}
              </Button>
              <Button
                className="crm-quiet"
                variant="ghost"
                isDisabled={!page.more}
                onPress={() => setOffset(offset + pageSize)}>
                {label('Next', 'Siguiente')}
              </Button>
            </footer>
          </div>
          <p className="crm-demo">
            {label(
              'Pilot workspace · Synthetic contacts · Local simulation',
              'Espacio piloto · Contactos ficticios · Simulación local'
            )}
          </p>
        </section>
        {selected > 0 && (
          <aside aria-label={entry.name}>
            <Button className="crm-quiet" variant="ghost" onPress={close}>
              ← {label('Back', 'Volver')}
            </Button>
            <div className="crm-person">
              <Avatar name={entry.name} id={selected} />
              <ContactHeading>{entry.name}</ContactHeading>
              <p>
                {entry.company} · #{selected}
              </p>
            </div>
            <a href={'/connected' + entry.link}>
              {label('Open shared note', 'Abrir nota compartida')}
            </a>
            {temporary && (
              <p role="alert">
                {label(
                  'Changes last until reload',
                  'Los cambios se perderán al recargar'
                )}
              </p>
            )}
            {entry.note && (
              <section>
                <SectionHeading>
                  {entry.pending
                    ? label('Pending sync', 'Sin sincronizar')
                    : label('Note', 'Nota')}
                </SectionHeading>
                <p>{entry.note}</p>
              </section>
            )}
            {entry.remote ? (
              <section className="crm-conflict">
                <SectionHeading>
                  {label('Conflicting edit', 'Conflicto')}
                </SectionHeading>
                <p>{entry.remote}</p>
                <div className="crm-row">
                  <Button className="crm-primary" onPress={() => apply('mine')}>
                    {label('Keep mine', 'Local')}
                  </Button>
                  <Button variant="secondary" onPress={() => apply('theirs')}>
                    {label('Use remote', 'Remoto')}
                  </Button>
                </div>
              </section>
            ) : entry.writable ? (
              <section>
                <label htmlFor="crm-note">
                  {label('New note', 'Nueva nota')}
                </label>
                <textarea
                  id="crm-note"
                  value={draft}
                  rows={3}
                  maxLength={240}
                  onChange={event => setDraft(event.target.value)}
                />
                {problem && (
                  <p role="alert">
                    {label(
                      'Enter a different note',
                      'Escribe una nota distinta'
                    )}
                  </p>
                )}
                <div className="crm-row">
                  <Button
                    className="crm-primary"
                    isDisabled={!draft.trim()}
                    onPress={() => apply('edit')}>
                    {label('Save offline', 'Guardar sin conexión')}
                  </Button>
                  <Button
                    variant="secondary"
                    isDisabled={!entry.note || entry.attachment === entry.note}
                    onPress={() => apply('attach')}>
                    {label('Attach .txt', 'Adjuntar .txt')}
                  </Button>
                </div>
                {entry.pending && (
                  <div className="crm-row">
                    <Button
                      className="crm-quiet"
                      variant="ghost"
                      onPress={() => apply('sync')}>
                      {label('Sync', 'Sincronizar')}
                    </Button>
                    <Button
                      className="crm-quiet"
                      variant="ghost"
                      onPress={() => apply('conflict')}>
                      {label('Test conflict', 'Probar conflicto')}
                    </Button>
                  </div>
                )}
              </section>
            ) : (
              <p>{label('Read-only workspace', 'Solo lectura')}</p>
            )}
            {entry.attachment && (
              <section className="crm-row">
                <a
                  id="crm-file"
                  href={
                    'data:text/plain;charset=utf-8,' +
                    encodeURIComponent(entry.attachment)
                  }
                  download="brief.txt">
                  brief.txt
                </a>
                <Button className="crm-quiet" variant="ghost" onPress={share}>
                  {label('Share or save', 'Compartir o guardar')}
                </Button>
              </section>
            )}
            {entry.history.length > 0 && (
              <section>
                <SectionHeading>
                  {label('Activity', 'Actividad')}
                </SectionHeading>
                <ol>
                  {entry.history.map((event, i) => (
                    <li key={entry.history.length - i}>{events[event]}</li>
                  ))}
                </ol>
              </section>
            )}
          </aside>
        )}
      </div>
    </div>
  )
}
export default Home
