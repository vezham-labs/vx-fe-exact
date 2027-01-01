import { useState } from 'react'

import { Segment } from '@vezham/react-pro-v3/segment'
import { Alert, Button, Card } from '@vezham/react-v3'

import { type Locale, type Mode, states } from '@vx/playground'

import { translate } from './localize'

export const Feedback = ({
  locale,
  startTask
}: {
  locale: Locale
  startTask: () => void
}) => {
  const t = translate(locale)
  const [mode, setMode] = useState<Mode>('loading')
  const feedback = states.find(item => item.id === mode) ?? states[0]
  return (
    <>
      <h2>{t('Feedback', 'பின்னூட்டம்')}</h2>
      <Card>
        <Segment
          size="sm"
          aria-label={t('Feedback', 'பின்னூட்டம்')}
          selectedKey={mode}
          onSelectionChange={key => {
            const next = states.find(item => item.id === key)
            if (next) setMode(next.id)
          }}>
          {states.map(({ id, label }) => (
            <Segment.Item key={id} id={id} data-testid={id}>
              {label[locale]}
            </Segment.Item>
          ))}
        </Segment>
        <Alert
          role={mode === 'error' ? 'alert' : 'status'}
          status={
            mode === 'error'
              ? 'danger'
              : mode === 'success'
                ? 'success'
                : 'default'
          }>
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{feedback.title[locale]}</Alert.Title>
            <Alert.Description data-testid="feedback">
              {feedback.detail[locale]}
            </Alert.Description>
          </Alert.Content>
        </Alert>
        <div className="pg-row">
          <Button
            data-testid="feedback-action"
            onPress={() => {
              if (feedback.next === 'form') startTask()
              else setMode(feedback.next)
            }}>
            {feedback.actionLabel[locale]}
          </Button>
        </div>
      </Card>
    </>
  )
}
