import { useState } from 'react'

import {
  Button,
  Card,
  Chip,
  EmptyState,
  SearchField,
  Table,
  ToggleButton
} from '@vezham/react-v3'

import { type Locale, people } from '@vx/playground'

import { translate } from './localize'

export const Directory = ({ locale }: { locale: Locale }) => {
  const [query, setQuery] = useState('')
  const [reversed, setReversed] = useState(false)
  const [picked, setPicked] = useState('')
  const t = translate(locale)
  const matches = people.filter(person =>
    person.name.toLowerCase().includes(query.trim().toLowerCase())
  )
  if (reversed) matches.reverse()
  const count = matches.length
  const search = t('Find a person', 'தேடுக')

  return (
    <>
      <div className="pg-row pg-between">
        <h2>{t('People', 'நபர்கள்')}</h2>
        <Chip role="status" data-testid="count">
          {t(count === 1 ? '1 person' : count + ' people', count + ' பேர்')}
        </Chip>
      </div>
      <Card>
        <SearchField
          variant="secondary"
          aria-label={search}
          value={query}
          onChange={value => {
            setQuery(value)
            setPicked('')
          }}>
          <SearchField.Group>
            <SearchField.SearchIcon />
            <SearchField.Input
              autoComplete="off"
              data-testid="search"
              placeholder={search}
            />
            <SearchField.ClearButton
              aria-label={t('Clear search', 'தேடலை அழி')}
            />
          </SearchField.Group>
        </SearchField>
        <div className="pg-row pg-between">
          <p>{t('Sort by name', 'பெயர் வரிசை')}</p>
          <ToggleButton
            data-testid="reverse"
            isSelected={reversed}
            onChange={setReversed}>
            {reversed ? 'Z – A' : 'A – Z'}
          </ToggleButton>
        </div>
        {count === 0 ? (
          <EmptyState>
            <p data-testid="no-contacts">
              {t('No matches', 'பொருத்தம் இல்லை')}
            </p>
            <Button
              data-testid="no-contacts-action"
              onPress={() => setQuery('')}>
              {t('Clear search', 'தேடலை அழி')}
            </Button>
          </EmptyState>
        ) : (
          <Table>
            <Table.ScrollContainer>
              <Table.Content
                aria-label={t('People', 'நபர்கள்')}
                data-testid="people-table">
                <Table.Header>
                  <Table.Column isRowHeader>{t('Name', 'பெயர்')}</Table.Column>
                  <Table.Column>{t('Role', 'பங்கு')}</Table.Column>
                </Table.Header>
                <Table.Body>
                  {matches.map(person => (
                    <Table.Row
                      key={person.id}
                      id={person.id}
                      textValue={person.name}>
                      <Table.Cell>
                        <Button
                          data-testid={'person-' + person.id}
                          variant={
                            picked === person.name ? 'secondary' : 'ghost'
                          }
                          onPress={() => setPicked(person.name)}>
                          {person.name}
                        </Button>
                      </Table.Cell>
                      <Table.Cell>{person.role[locale]}</Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table.Content>
            </Table.ScrollContainer>
          </Table>
        )}
      </Card>
      {picked && (
        <div role="status" className="pg-row">
          <Chip color="success" variant="soft">
            {t('Selected', 'தேர்வு')}
          </Chip>
          <span data-testid="picked">{picked}</span>
        </div>
      )}
    </>
  )
}
