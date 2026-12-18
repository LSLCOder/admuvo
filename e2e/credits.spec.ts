import { expect, test } from '@playwright/test'
import { setupClerkTestingToken } from '@clerk/testing/playwright'
import { signInAs } from './helpers/auth'

test.beforeEach(async ({ page }) => {
  await setupClerkTestingToken({ page })
})

test('CR-14 signed-in admin sees the credit pill and the activity page with a grant row', async ({ page }) => {
  await signInAs(page, 'admin')
  await page.goto('/app')
  const pill = page.getByTestId('credit-pill')
  await expect(pill).toContainText(/\d+ credits · resets [A-Z][a-z]{2} \d+/)

  await pill.click()
  await expect(page).toHaveURL(/\/app\/activity/)
  await expect(page.getByRole('heading', { name: 'Activity' })).toBeVisible()
  await expect(page.getByText('Monthly grant').first()).toBeVisible()
})
