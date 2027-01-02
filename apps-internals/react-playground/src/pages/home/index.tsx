import { useHydrated } from '@tanstack/react-router'
import { useState } from 'react'

import { Button, Tabs } from '@vezham/react-v3'

import { type Locale, type Section, defaultDue, sections } from '@vx/playground'

import { Directory } from './directory'
import { Feedback } from './feedback'
import { translate } from './localize'
import { TaskEditor, initialTask } from './task-editor'
import { Workspace } from './workspace'

const Playground = () => {
  const ready = useHydrated()
  const [locale, setLocale] = useState<Locale>('en')
  const [section, setSection] = useState<Section>('form')
  const [task, setTask] = useState(initialTask)
  const ta = locale === 'ta'
  const t = translate(locale)
  const examples = {
    form: <TaskEditor locale={locale} task={task} setTask={setTask} />,
    people: <Directory locale={locale} />,
    states: <Feedback locale={locale} startTask={() => setSection('form')} />,
    profile: (
      <Workspace
        locale={locale}
        hasDraft={task.title !== '' || task.pinned || task.due !== defaultDue}
        clear={() => setTask(initialTask)}
      />
    )
  }
  return (
    <div className="pg" lang={locale} inert={!ready}>
      <header>
        <span aria-hidden="true" className="pg-logo">
          V
        </span>
        <div>
          <h1 data-testid="heading">
            {t('React Playground', 'கூறுகளின் காட்சி')}
          </h1>
          <p>
            {t(
              'Vezham React / Component library',
              'வேழம் ரியாக்ட் / கூறுகளின் தொகுப்பு'
            )}
          </p>
        </div>
        <Button
          variant="secondary"
          data-testid="locale"
          lang={ta ? 'en' : 'ta'}
          onPress={() => setLocale(ta ? 'en' : 'ta')}>
          {ta ? 'English' : 'தமிழ்'}
        </Button>
      </header>

      <Tabs
        selectedKey={section}
        onSelectionChange={key => {
          const next = sections.find(item => item.id === key)
          if (next) setSection(next.id)
        }}>
        <Tabs.ListContainer>
          <Tabs.List aria-label={t('Components', 'கூறுகள்')}>
            {sections.map(({ id, label }) => (
              <Tabs.Tab key={id} id={id} data-testid={id}>
                {label[locale]}
                <Tabs.Indicator />
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs.ListContainer>
        {sections.map(({ id }) => (
          <Tabs.Panel id={id} key={id} shouldForceMount className="pg-panel">
            {examples[id]}
          </Tabs.Panel>
        ))}
      </Tabs>
    </div>
  )
}
export default Playground
