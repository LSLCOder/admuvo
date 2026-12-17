import { expect, test, type Page } from '@playwright/test'
import { setupClerkTestingToken } from '@clerk/testing/playwright'
import { activateTestOrg, signInAs } from './helpers/auth'
import { createClerkClient } from '@clerk/nextjs/server'
import { ADMIN_EMAIL, INVITEE_EMAIL, TEST_ORG_NAME } from './helpers/users'

function backend() {
  const secretKey = process.env.CLERK_SECRET_KEY
  if (!secretKey) throw new Error('CLERK_SECRET_KEY is not set')
  return createClerkClient({ secretKey })
}

async function revokeInvite() {
  const clerk = backend()
  const admin = (await clerk.users.getUserList({ emailAddress: [ADMIN_EMAIL] })).data[0]
  const orgs = await clerk.organizations.getOrganizationList({ query: TEST_ORG_NAME, limit: 20 })
  const org = orgs.data.find((o) => o.name === TEST_ORG_NAME && o.createdBy === admin.id)
  if (!org) return
  const invites = await clerk.organizations.getOrganizationInvitationList({ organizationId: org.id, status: ['pending'] })
  for (const inv of invites.data) {
    if (inv.emailAddress === INVITEE_EMAIL) {
      await clerk.organizations.revokeOrganizationInvitation({ organizationId: org.id, invitationId: inv.id, requestingUserId: admin.id })
    }
  }
}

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
  await expect(popover.getByText(TEST_ORG_NAME).first()).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/header-switcher-open.png` })
  await popover.getByText(TEST_ORG_NAME).first().click()
  await expect(page.locator('.cl-organizationSwitcherTrigger')).toContainText(TEST_ORG_NAME)
})

test('WS-9 admin sees invite controls on /app/team and can send an invite to a +test address; member sees members but no invite or remove controls', async ({ page, browser }) => {
  try {
  await signInAs(page, 'admin')
  await page.goto('/app')
  await activateTestOrg(page)
  await page.goto('/app/team')
  await page.getByRole('button', { name: 'Members' }).click()
  await expect(page.getByText('E2E Member').first()).toBeVisible()
  // Catch-all route: a sub-page reload must still render (no 404).
  await page.reload()
  await expect(page.getByText('E2E Member').first()).toBeVisible()
  await expect(page.getByText(/this page could not be found/i)).toHaveCount(0)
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
  } finally {
    await revokeInvite()
  }
})

test('WS-10 a user who already created one org cannot create a second', async ({ page }) => {
  const clerk = backend()
  const admin = (await clerk.users.getUserList({ emailAddress: [ADMIN_EMAIL] })).data[0]
  const createdByAdmin = async () =>
    (await clerk.organizations.getOrganizationList({ limit: 100 })).data.filter((o) => o.createdBy === admin.id)
  try {
    await signInAs(page, 'admin')
    await page.goto('/app')
    await openSwitcher(page)
    const popover = page.locator('.cl-organizationSwitcherPopoverCard')
    await expect(popover.getByText('Personal account')).toBeVisible()
    await expect(popover.getByText(TEST_ORG_NAME).first()).toBeVisible()
    const create = popover.getByText('Create organization')
    await page.screenshot({ path: `${SHOTS}/switcher-create-option.png` })
    if ((await create.count()) > 0) {
      await create.click()
      await page.getByRole('textbox', { name: /name/i }).first().fill(`E2E Second ${Date.now()}`)
      await page.getByRole('button', { name: /^create organization$/i }).click()
      // Refused: the create form shows its own error.
      await expect(page.locator('.cl-formFieldErrorText, .cl-alertText').first()).toBeVisible()
      await page.screenshot({ path: `${SHOTS}/create-org-refused.png` })
    } else {
      await expect(create).toHaveCount(0)
    }
    expect((await createdByAdmin()).map((o) => o.name)).toEqual([TEST_ORG_NAME])
  } finally {
    for (const o of await createdByAdmin()) {
      if (o.name.startsWith('E2E Second ')) await clerk.organizations.deleteOrganization(o.id)
    }
  }
})
