import type { ClerkProvider } from '@clerk/nextjs'
import type { ComponentProps } from 'react'

type Appearance = NonNullable<ComponentProps<typeof ClerkProvider>['appearance']>

export const clerkAppearance: Appearance = {
  variables: {
    colorPrimary: '#18181B',
    colorForeground: '#18181B',
    colorMutedForeground: '#52525B',
    colorBackground: '#FFFFFF',
    borderRadius: '8px',
    fontFamily: 'var(--font-inter), Inter, sans-serif',
  },
}
