import { useRef, useState } from 'react'

import {
  type Locale,
  type Mode,
  type Section,
  defaultDue,
  people,
  sections,
  states
} from '@vx/playground'
import { saveExample, titleLimit } from '@vx/playground/save'

import { Directory } from './directory'

const blank = { title: '', due: defaultDue, pinned: false, saved: '' }

const Playground = () => {
  const [locale, setLocale] = useState<Locale>('en')
  const [section, setSection] = useState<Section>('form')
  const [mode, setMode] = useState<Mode>('loading')
  const [signedIn, setSignedIn] = useState(true)
  const [offline, setOffline] = useState(false)
  const [task, setTask] = useState(blank)
  const confirmation = useRef<HTMLDialogElement>(null)
  const tabs = useRef<HTMLDivElement>(null)
  const ta = locale === 'ta'
  const t = (en: string, tamil: string) => (ta ? tamil : en)
  const update = (patch: Partial<typeof blank>) =>
    setTask(current => ({ ...current, ...patch, saved: '' }))
  const clear = () => setTask(blank)
  const receipt = saveExample(task.title)
  const invalid = task.title !== '' && !receipt.title
  const feedback = states.find(item => item.id === mode) ?? states[0]
  const changeTab = (key: string) => {
    const index = sections.findIndex(item => item.id === section)
    const last = sections.length - 1
    const positions: Record<string, number> = {
      ArrowLeft: index ? index - 1 : last,
      ArrowRight: index === last ? 0 : index + 1,
      ArrowUp: index ? index - 1 : last,
      ArrowDown: index === last ? 0 : index + 1,
      Home: 0,
      End: last
    }
    const target = sections[positions[key]]
    if (!target) return false
    setSection(target.id)
    tabs.current?.querySelector<HTMLButtonElement>('#tab-' + target.id)?.focus()
    return true
  }

  return (
    <div className="pg" lang={locale}>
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
        <button
          data-testid="locale"
          lang={ta ? 'en' : 'ta'}
          onClick={() => setLocale(ta ? 'en' : 'ta')}>
          {ta ? 'English' : 'தமிழ்'}
        </button>
      </header>
      <div className="pg-body">
        <div
          ref={tabs}
          role="tablist"
          tabIndex={-1}
          aria-label={t('Components', 'கூறுகள்')}
          onKeyDown={event => {
            if (changeTab(event.key)) event.preventDefault()
          }}>
          {sections.map(({ id, label }) => (
            <button
              key={id}
              data-testid={id}
              role="tab"
              id={'tab-' + id}
              aria-controls={'panel-' + id}
              aria-selected={section === id}
              tabIndex={section === id ? 0 : -1}
              onClick={() => setSection(id)}>
              {label[locale]}
            </button>
          ))}
        </div>
        <div className="pg-content">
          <section
            role="tabpanel"
            id="panel-form"
            aria-labelledby="tab-form"
            hidden={section !== 'form'}>
            <div>
              <h2>{t('Task editor', 'பணி திருத்தம்')}</h2>
              <p>
                {t(
                  'Text field, date picker, selection and actions',
                  'உரை, தேதி, தேர்வு மற்றும் செயல்கள்'
                )}
              </p>
            </div>
            <form
              autoComplete="off"
              className="pg-card"
              onSubmit={event => {
                event.preventDefault()
                if (receipt.title) setTask({ ...task, saved: receipt.title })
              }}>
              <label>
                {t('Task name', 'பணியின் பெயர்')}
                <input
                  autoComplete="off"
                  data-testid="title"
                  value={task.title}
                  onChange={event => update({ title: event.target.value })}
                  placeholder={t('Add a task name', 'பணியின் பெயரை உள்ளிடுக')}
                  aria-invalid={invalid}
                  aria-describedby={invalid ? 'task-error' : undefined}
                />
              </label>
              {invalid && (
                <p role="alert" id="task-error" data-testid="invalid">
                  {t(
                    `Enter a name of 1 to ${titleLimit} characters.`,
                    `1 முதல் ${titleLimit} எழுத்துகள் வரை உள்ளிடுக.`
                  )}
                </p>
              )}
              <label>
                {t('Due date', 'கடைசி தேதி')}
                <input
                  type="date"
                  data-testid="due"
                  value={task.due}
                  onChange={event => update({ due: event.target.value })}
                />
              </label>
              <label className="pg-row pg-pin">
                <input
                  type="checkbox"
                  data-testid="select"
                  checked={task.pinned}
                  onChange={event => update({ pinned: event.target.checked })}
                />
                <span>
                  {t('Pin task', 'பணியைப் பொருத்து')}
                  <small>
                    {t(
                      'Show this task first in your list.',
                      'பட்டியலில் இப்பணியை முதலில் காண்பி.'
                    )}
                  </small>
                </span>
              </label>
              <div className="pg-row">
                <button
                  className="pg-primary"
                  data-testid="save"
                  type="submit"
                  disabled={!receipt.title}>
                  {t('Save task', 'சேமி')}
                </button>
                <button type="button" data-testid="reset" onClick={clear}>
                  {t('Reset', 'மீட்டமை')}
                </button>
                <button
                  type="button"
                  className="pg-danger"
                  data-testid="ask"
                  onClick={() => confirmation.current?.showModal()}>
                  {t('Clear', 'அழி')}
                </button>
              </div>
            </form>
            <dialog
              ref={confirmation}
              role="alertdialog"
              aria-labelledby="prompt"
              aria-describedby="detail">
              <form method="dialog" className="pg-card">
                <h3 id="prompt">{t('Clear this task?', 'பணியை அழிக்கவா?')}</h3>
                <p id="detail">
                  {t(
                    'This removes the task from this example.',
                    'இப்பணி எடுத்துக்காட்டிலிருந்து நீக்கப்படும்.'
                  )}
                </p>
                <div className="pg-row">
                  <button data-testid="dismiss">
                    {t('Cancel', 'ரத்து செய்')}
                  </button>
                  <button
                    className="pg-danger"
                    data-testid="confirm-action"
                    onClick={clear}>
                    {t('Clear', 'அழி')}
                  </button>
                </div>
              </form>
            </dialog>
            {task.saved ? (
              <div className="pg-card pg-receipt" role="status">
                <div className="pg-row">
                  <span className="pg-chip" data-testid="saved-badge">
                    {t('Saved', 'சேமித்தது')}
                  </span>
                  <small>{task.due}</small>
                  {task.pinned && (
                    <strong data-testid="pinned">
                      {t('Pinned', 'பொருத்தப்பட்டது')}
                    </strong>
                  )}
                </div>
                <span data-testid="saved">{task.saved}</span>
              </div>
            ) : (
              <p>
                {t(
                  'Examples use temporary data. Reload to start over.',
                  'இவை தற்காலிகத் தரவுகள். மீண்டும் தொடங்கப் புதுப்பிக்கவும்.'
                )}
              </p>
            )}
          </section>
          <section
            role="tabpanel"
            id="panel-people"
            aria-labelledby="tab-people"
            hidden={section !== 'people'}>
            <Directory locale={locale} />
          </section>
          <section
            role="tabpanel"
            id="panel-states"
            aria-labelledby="tab-states"
            hidden={section !== 'states'}>
            <h2>{t('Feedback', 'பின்னூட்டம்')}</h2>
            <div className="pg-card">
              <div className="pg-row">
                {states.map(({ id, label }) => (
                  <button
                    key={id}
                    data-testid={id}
                    aria-pressed={mode === id}
                    onClick={() => setMode(id)}>
                    {label[locale]}
                  </button>
                ))}
              </div>
              <div className="pg-feedback" aria-live="polite">
                <h3>{feedback.title[locale]}</h3>
                <p
                  data-testid="feedback"
                  role={mode === 'error' ? 'alert' : undefined}>
                  {feedback.detail[locale]}
                </p>
                <button
                  className="pg-primary"
                  data-testid="feedback-action"
                  onClick={() => {
                    if (feedback.next === 'form') setSection('form')
                    else setMode(feedback.next)
                  }}>
                  {feedback.actionLabel[locale]}
                </button>
              </div>
            </div>
          </section>
          <section
            role="tabpanel"
            id="panel-profile"
            aria-labelledby="tab-profile"
            hidden={section !== 'profile'}>
            <h2>{t('Workspace', 'பணியிடம்')}</h2>
            <div className="pg-card">
              {signedIn ? (
                <>
                  <div className="pg-row pg-between">
                    <h3>{people[1].name}</h3>
                    <button
                      data-testid="sign-out"
                      onClick={() => setSignedIn(false)}>
                      {t('Sign out', 'வெளியேறு')}
                    </button>
                  </div>
                  <div className="pg-row">
                    <span className="pg-chip pg-neutral">
                      {t('Demo account', 'மாதிரி கணக்கு')}
                    </span>
                    <span data-testid="connection" role="status">
                      {offline
                        ? t('Offline', 'இணைப்பில்லை')
                        : t('Connected', 'இணைக்கப்பட்டது')}
                    </span>
                  </div>
                  <p>
                    {t('Editor · Local only', 'ஆசிரியர் · உள்ளூர் மட்டும்')}
                  </p>
                  <div className="pg-row">
                    <button
                      data-testid="network"
                      onClick={() => setOffline(!offline)}>
                      {offline
                        ? t('Reconnect', 'மீண்டும் இணை')
                        : t('Go offline', 'இணைப்பைத் துண்டி')}
                    </button>
                    <button
                      data-testid="forget"
                      className="pg-danger"
                      disabled={!task.title}
                      onClick={clear}>
                      {t('Clear draft', 'வரைவை அழி')}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p data-testid="signed-out">
                    {t(
                      'Signed out of the example account.',
                      'மாதிரி கணக்கிலிருந்து வெளியேறினீர்கள்.'
                    )}
                  </p>
                  <button
                    className="pg-primary"
                    data-testid="sign-in"
                    onClick={() => setSignedIn(true)}>
                    {t('Use demo account', 'மாதிரி கணக்கு')}
                  </button>
                </>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}

export default Playground
