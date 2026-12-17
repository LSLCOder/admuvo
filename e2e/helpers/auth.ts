import { clerk } from '@clerk/testing/playwright'
import type { Page } from '@playwright/test'
import { ADMIN_EMAIL, MEMBER_EMAIL, TEST_ORG_NAME } from './users'

export async function signInAs(page: Page, who: 'admin' | 'member') {
  // Must be on an unprotected page that loads Clerk.
  await page.goto('/')
  await clerk.signIn({ page, emailAddress: who === 'admin' ? ADMIN_EMAIL : MEMBER_EMAIL })
}

/** Makes the test org the active organization for the signed-in user. */
export async function activateTestOrg(page: Page) {
  await page.waitForFunction(() => Boolean(window.Clerk?.loaded))
  await page.evaluate(async (name) => {
    const user = window.Clerk.user
    if (!user) throw new Error('not signed in')
    const mems = await user.getOrganizationMemberships()
    const m = mems.data.find((x) => x.organization.name === name)
    if (!m) throw new Error('test org membership not found')
    await window.Clerk.setActive({ organization: m.organization.id })
  }, TEST_ORG_NAME)
}
