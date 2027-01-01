import { useState } from 'react'

import { Button, Card, Chip } from '@vezham/react-v3'

import { type Locale, people } from '@vx/playground'

import { translate } from './localize'

export const Workspace = ({
  locale,
  hasDraft,
  clear
}: {
  locale: Locale
  hasDraft: boolean
  clear: () => void
}) => {
  const t = translate(locale)
  const [signedIn, setSignedIn] = useState(true)
  const [offline, setOffline] = useState(false)
  return (
    <>
      <h2>{t('Workspace', 'பணியிடம்')}</h2>
      <Card>
        {signedIn ? (
          <>
            <div className="pg-row pg-between">
              <h3>{people[1].name}</h3>
              <Button
                variant="secondary"
                data-testid="sign-out"
                onPress={() => setSignedIn(false)}>
                {t('Sign out', 'வெளியேறு')}
              </Button>
            </div>
            <div className="pg-row">
              <Chip>{t('Demo account', 'மாதிரி கணக்கு')}</Chip>
              <Chip
                color={offline ? 'warning' : 'success'}
                variant="soft"
                data-testid="connection"
                role="status">
                {offline
                  ? t('Offline', 'இணைப்பில்லை')
                  : t('Connected', 'இணைக்கப்பட்டது')}
              </Chip>
            </div>
            <p>{t('Editor · Local only', 'ஆசிரியர் · உள்ளூர் மட்டும்')}</p>
            <div className="pg-row">
              <Button
                variant="secondary"
                data-testid="network"
                onPress={() => setOffline(!offline)}>
                {offline
                  ? t('Reconnect', 'மீண்டும் இணை')
                  : t('Go offline', 'இணைப்பைத் துண்டி')}
              </Button>
              <Button
                variant="danger-soft"
                data-testid="forget"
                isDisabled={!hasDraft}
                onPress={clear}>
                {t('Clear draft', 'வரைவை அழி')}
              </Button>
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
            <Button data-testid="sign-in" onPress={() => setSignedIn(true)}>
              {t('Use demo account', 'மாதிரி கணக்கு')}
            </Button>
          </>
        )}
      </Card>
    </>
  )
}
