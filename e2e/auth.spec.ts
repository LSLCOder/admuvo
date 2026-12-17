import { expect, test } from '@playwright/test'
import { setupClerkTestingToken } from '@clerk/testing/playwright'
import { signInAs } from './helpers/auth'

test('WS-1 signed-out /app and /app/team redirect to /sign-in with redirect_url, then back after sign-in', async ({ page }) => {
  await setupClerkTestingToken({ page })
  await page.goto('/app')
  await expect(page).toHaveURL(/\/sign-in/)

  await page.goto('/app/team')
  await expect(page).toHaveURL(/\/sign-in/)
  const redirectUrl = new URL(page.url()).searchParams.get('redirect_url')
  expect(redirectUrl).not.toBeNull()
  expect(new URL(redirectUrl!, 'http://localhost:3000').pathname).toBe('/app/team')

  await signInAs(page, 'admin')
  // Following the redirect_url captured above lands on the originally requested page.
  await page.goto(redirectUrl!)
  await expect(page).toHaveURL(/\/app\/team$/)
  await page.goto('/app')
  await expect(page).toHaveURL(/\/app$/)
})
