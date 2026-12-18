import type { ReactNode } from 'react'

import { Button, Tooltip } from '@vezham/react-v3'

export const IconAction = ({
  label,
  children,
  run,
  disabled = false
}: {
  label: string
  children: ReactNode
  run: () => void
  disabled?: boolean
}) => {
  return (
    <Tooltip>
      <Button
        type="button"
        isIconOnly
        variant="ghost"
        aria-label={label}
        onPress={run}
        isDisabled={disabled}>
        {children}
      </Button>
      <Tooltip.Content>{label}</Tooltip.Content>
    </Tooltip>
  )
}
