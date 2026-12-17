import { expect, test, type Page } from '@playwright/test'
import { setupClerkTestingToken } from '@clerk/testing/playwright'
import { activateTestOrg, signInAs } from './helpers/auth'
import { INVITEE_EMAIL, TEST_ORG_NAME } from './helpers/users'

const SHOTS = 'test-results/screenshots'

async function openSwitcher(page: Page) {
  await page.locator('.cl-organizationSwitcherTrigger').click()
}

test.beforeEach(async ({ page }) => {
  await setupClerkTestingToken({ page })
})

test('WS-8 header switcher lists Personal and the test org; choosing the org shows its name', async ({ page }) => {
  await signInAs(page, 'admin')
  await page.goto('/app')
  await openSwitcher(page)
  const popover = page.locator('.cl-organizationSwitcherPopoverCard')
  await expect(popover.getByText('Personal account')).toBeVisible()
  await expect(popover.getByText(TEST_ORG_NAME)).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/header-switcher-open.png` })
  await popover.getByText(TEST_ORG_NAME).first().click()
  await expect(page.locator('.cl-organizationSwitcherTrigger')).toContainText(TEST_ORG_NAME)
})

test('WS-9 admin sees invite controls on /app/team and can send an invite to a +test address; member sees members but no invite or remove controls', async ({ page, browser }) => {
  await signInAs(page, 'admin')
  await page.goto('/app')
  await activateTestOrg(page)
  await page.goto('/app/team')
  await page.getByRole('button', { name: 'Members' }).click()
  await expect(page.getByText('E2E Member').first()).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/team-admin.png` })
  const invite = page.getByRole('button', { name: /invite/i }).first()
  await expect(invite).toBeVisible()
  await invite.click()
  await page.getByRole('textbox').first().fill(INVITEE_EMAIL)
  await page.getByRole('button', { name: /send invitations?/i }).click()
  await expect(page.getByText(INVITEE_EMAIL).first()).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/team-admin-invited.png` })

  const ctx = await browser.newContext()
  const mp = await ctx.newPage()
  await setupClerkTestingToken({ page: mp })
  await signInAs(mp, 'member')
  await mp.goto('/app')
  await activateTestOrg(mp)
  await mp.goto('/app/team')
  await mp.getByRole('button', { name: 'Members' }).click()
  await expect(mp.getByText('E2E Admin').first()).toBeVisible()
  await expect(mp.getByRole('button', { name: /invite/i })).toHaveCount(0)
  await expect(mp.getByRole('button', { name: /remove|actions|more/i })).toHaveCount(0)
  await mp.screenshot({ path: `${SHOTS}/team-member.png` })
  await ctx.close()
})

test('WS-10 a user who already created one org cannot create a second', async ({ page }) => {
  await signInAs(page, 'admin')
  await page.goto('/app')
  await openSwitcher(page)
  const popover = page.locator('.cl-organizationSwitcherPopoverCard')
  await expect(popover.getByText('Personal account')).toBeVisible()
  const create = popover.getByText('Create organization')
  await page.waitForTimeout(500) // popover animation
  await page.screenshot({ path: `${SHOTS}/switcher-create-option.png` })
  if ((await create.count()) === 0) return // option hidden: creation refused
  await create.click()
  const name = page.getByRole('textbox', { name: /name/i }).first()
  await name.fill(`E2E Second ${Date.now()}`)
  await page.getByRole('button', { name: /^create organization$/i }).click()
  // Refused: an error is shown and no new org becomes active.
  await expect(page.getByText(/limit|not allowed|cannot|maximum|exceed/i).first()).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/create-org-refused.png` })
})
