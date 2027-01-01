import { useHydrated } from '@tanstack/react-router'
import type { Dispatch, SetStateAction } from 'react'

import {
  AlertDialog,
  Button,
  Card,
  Checkbox,
  Chip,
  Description,
  FieldError,
  Form,
  Input,
  Label,
  TextField
} from '@vezham/react-v3'

import { type Locale, defaultDue } from '@vx/playground'
import { saveExample, titleLimit } from '@vx/playground/save'

import { translate } from './localize'

export const initialTask = {
  title: '',
  due: defaultDue,
  pinned: false,
  saved: ''
}
type Task = typeof initialTask

export const TaskEditor = ({
  locale,
  task,
  setTask
}: {
  locale: Locale
  task: Task
  setTask: Dispatch<SetStateAction<Task>>
}) => {
  const ready = useHydrated()
  const t = translate(locale)
  const update = (patch: Partial<Task>) =>
    setTask(current => ({ ...current, ...patch, saved: '' }))
  const clear = () => setTask(initialTask)
  const receipt = saveExample(task.title)
  const invalid = task.title !== '' && !receipt.title
  return (
    <>
      <div>
        <h2>{t('Task editor', 'பணி திருத்தம்')}</h2>
        <p>
          {t(
            'Text field, date picker, selection and actions',
            'உரை, தேதி, தேர்வு மற்றும் செயல்கள்'
          )}
        </p>
      </div>
      <Card>
        <Form
          autoComplete="off"
          className="pg-stack"
          onSubmit={event => {
            event.preventDefault()
            if (receipt.title) setTask({ ...task, saved: receipt.title })
          }}>
          <TextField
            isDisabled={!ready}
            value={task.title}
            onChange={title => update({ title })}
            isInvalid={invalid}
            validationBehavior="aria">
            <Label>{t('Task name', 'பணியின் பெயர்')}</Label>
            <Input
              variant="secondary"
              autoComplete="off"
              data-testid="title"
              placeholder={t('Add a task name', 'பணியின் பெயரை உள்ளிடுக')}
            />
            <FieldError data-testid="invalid">
              {t(
                `Enter a name of 1 to ${titleLimit} characters.`,
                `1 முதல் ${titleLimit} எழுத்துகள் வரை உள்ளிடுக.`
              )}
            </FieldError>
          </TextField>
          <div className="pg-date">
            <Label htmlFor="task-due">{t('Due date', 'கடைசி தேதி')}</Label>
            <Input
              variant="secondary"
              id="task-due"
              disabled={!ready}
              type="date"
              data-testid="due"
              value={task.due}
              onChange={event => update({ due: event.target.value })}
            />
          </div>
          <Checkbox
            isDisabled={!ready}
            variant="secondary"
            isSelected={task.pinned}
            onChange={pinned => update({ pinned })}>
            <Checkbox.Content data-testid="select">
              <Checkbox.Control>
                <Checkbox.Indicator />
              </Checkbox.Control>
              {t('Pin task', 'பணியைப் பொருத்து')}
            </Checkbox.Content>
            <Description>
              {t(
                'Show this task first in your list.',
                'பட்டியலில் இப்பணியை முதலில் காண்பி.'
              )}
            </Description>
          </Checkbox>
          <div className="pg-row">
            <Button
              data-testid="save"
              type="submit"
              isDisabled={!receipt.title}>
              {t('Save task', 'சேமி')}
            </Button>
            <Button
              variant="secondary"
              type="button"
              data-testid="reset"
              onPress={clear}>
              {t('Reset', 'மீட்டமை')}
            </Button>
            <AlertDialog>
              <Button type="button" variant="danger-soft" data-testid="ask">
                {t('Clear', 'அழி')}
              </Button>
              <AlertDialog.Backdrop isKeyboardDismissDisabled={false}>
                <AlertDialog.Container>
                  <AlertDialog.Dialog
                    lang={locale}
                    aria-describedby="task-detail">
                    <AlertDialog.Header>
                      <AlertDialog.Heading>
                        {t('Clear this task?', 'பணியை அழிக்கவா?')}
                      </AlertDialog.Heading>
                    </AlertDialog.Header>
                    <AlertDialog.Body>
                      <p id="task-detail">
                        {t(
                          'This removes the task from this example.',
                          'இப்பணி எடுத்துக்காட்டிலிருந்து நீக்கப்படும்.'
                        )}
                      </p>
                    </AlertDialog.Body>
                    <AlertDialog.Footer>
                      <Button
                        slot="close"
                        variant="secondary"
                        data-testid="dismiss">
                        {t('Cancel', 'ரத்து செய்')}
                      </Button>
                      <Button
                        slot="close"
                        variant="danger"
                        data-testid="confirm-action"
                        onPress={clear}>
                        {t('Clear', 'அழி')}
                      </Button>
                    </AlertDialog.Footer>
                  </AlertDialog.Dialog>
                </AlertDialog.Container>
              </AlertDialog.Backdrop>
            </AlertDialog>
          </div>
        </Form>
      </Card>
      {task.saved ? (
        <Card role="status">
          <div className="pg-row">
            <Chip color="success" variant="soft" data-testid="saved-badge">
              {t('Saved', 'சேமித்தது')}
            </Chip>
            <small>{task.due}</small>
            {task.pinned && (
              <strong data-testid="pinned">
                {t('Pinned', 'பொருத்தப்பட்டது')}
              </strong>
            )}
          </div>
          <span data-testid="saved">{task.saved}</span>
        </Card>
      ) : (
        <p>
          {t(
            'Examples use temporary data. Reload to start over.',
            'இவை தற்காலிகத் தரவுகள். மீண்டும் தொடங்கப் புதுப்பிக்கவும்.'
          )}
        </p>
      )}
    </>
  )
}
