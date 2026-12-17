import { expect, test } from '@playwright/test'
import { setupClerkTestingToken } from '@clerk/testing/playwright'
import { signInAs } from './helpers/auth'

test('WS-1 signed-out /app and /app/team redirect to /sign-in, then back to /app after sign-in', async ({ page }) => {
  await setupClerkTestingToken({ page })
  for (const path of ['/app', '/app/team']) {
    await page.goto(path)
    await expect(page).toHaveURL(/\/sign-in/)
  }
  await signInAs(page, 'admin')
  await page.goto('/app')
  await expect(page).toHaveURL(/\/app$/)
  await page.goto('/app/team')
  await expect(page).toHaveURL(/\/app\/team$/)
})
