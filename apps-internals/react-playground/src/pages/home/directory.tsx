import { useState } from 'react'

import { type Locale, people } from '@vx/playground'

export const Directory = ({ locale }: { locale: Locale }) => {
  const [query, setQuery] = useState('')
  const [reversed, setReversed] = useState(false)
  const [picked, setPicked] = useState('')
  const ta = locale === 'ta'
  const matches = people.filter(person =>
    person.name.toLowerCase().includes(query.trim().toLowerCase())
  )
  if (reversed) matches.reverse()
  const count = matches.length
  const search = ta ? 'தேடுக' : 'Find a person'

  return (
    <>
      <div className="pg-row pg-between">
        <h2>{ta ? 'நபர்கள்' : 'People'}</h2>
        <strong role="status" data-testid="count">
          {ta ? count + ' பேர்' : count === 1 ? '1 person' : count + ' people'}
        </strong>
      </div>
      <div className="pg-card">
        <input
          autoComplete="off"
          type="search"
          data-testid="search"
          aria-label={search}
          placeholder={search}
          value={query}
          onChange={event => {
            setQuery(event.target.value)
            setPicked('')
          }}
        />
        <div className="pg-row">
          <p>{ta ? 'பெயர் வரிசை' : 'Sort by name'}</p>
          <button
            data-testid="reverse"
            aria-pressed={reversed}
            onClick={() => setReversed(!reversed)}>
            {reversed ? 'Z – A' : 'A – Z'}
          </button>
        </div>
        {count === 0 ? (
          <>
            <p data-testid="no-contacts">
              {ta ? 'பொருத்தம் இல்லை' : 'No matches'}
            </p>
            <button
              data-testid="no-contacts-action"
              onClick={() => setQuery('')}>
              {ta ? 'தேடலை அழி' : 'Clear search'}
            </button>
          </>
        ) : (
          <table data-testid="people-table">
            <thead>
              <tr>
                <th scope="col">{ta ? 'பெயர்' : 'Name'}</th>
                <th scope="col">{ta ? 'பங்கு' : 'Role'}</th>
              </tr>
            </thead>
            <tbody>
              {matches.map(person => (
                <tr key={person.id}>
                  <td>
                    <button
                      data-testid={'person-' + person.id}
                      aria-pressed={picked === person.name}
                      onClick={() => setPicked(person.name)}>
                      {person.name}
                    </button>
                  </td>
                  <td>{person.role[locale]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {picked && (
        <div role="status" className="pg-row">
          <span className="pg-chip">{ta ? 'தேர்வு' : 'Selected'}</span>
          <span data-testid="picked">{picked}</span>
        </div>
      )}
    </>
  )
}
