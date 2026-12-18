import { clerkSetup } from '@clerk/testing/playwright'
import { neon } from '@neondatabase/serverless'
import { createClerkClient } from '@clerk/nextjs/server'
import { test as setup } from '@playwright/test'
import { ADMIN_EMAIL, INVITEE_EMAIL, MEMBER_EMAIL, TEST_ORG_NAME } from './helpers/users'

setup('provision Clerk dev test users and org', async () => {
  await clerkSetup()
  const secretKey = process.env.CLERK_SECRET_KEY
  if (!secretKey) throw new Error('CLERK_SECRET_KEY is not set')
  const clerk = createClerkClient({ secretKey })

  async function ensureUser(email: string, firstName: string) {
    const found = await clerk.users.getUserList({ emailAddress: [email] })
    if (found.data[0]) return found.data[0]
    return clerk.users.createUser({ emailAddress: [email], firstName, skipPasswordRequirement: true })
  }
  const admin = await ensureUser(ADMIN_EMAIL, 'E2E Admin')
  const member = await ensureUser(MEMBER_EMAIL, 'E2E Member')

  const orgs = await clerk.organizations.getOrganizationList({ query: TEST_ORG_NAME, limit: 20 })
  let org = orgs.data.find((o) => o.name === TEST_ORG_NAME && o.createdBy === admin.id)
  if (!org) org = await clerk.organizations.createOrganization({ name: TEST_ORG_NAME, createdBy: admin.id })

  const memberships = await clerk.organizations.getOrganizationMembershipList({
    organizationId: org.id,
    limit: 100,
  })
  const has = (userId: string) => memberships.data.some((m) => m.publicUserData?.userId === userId)
  if (!has(admin.id)) {
    await clerk.organizations.createOrganizationMembership({ organizationId: org.id, userId: admin.id, role: 'org:admin' })
  }
  if (!has(member.id)) {
    await clerk.organizations.createOrganizationMembership({ organizationId: org.id, userId: member.id, role: 'org:member' })
  }

  // PR-6: reset today's (and any earlier) upload counts of the e2e users in schema `e2e`, so repeated
  // runs never hit the daily upload limit. Schema-qualified: pooled connections report `public`.
  const databaseUrl = process.env.DATABASE_URL
  if (!databaseUrl) throw new Error('DATABASE_URL is not set')
  const sql = neon(databaseUrl)
  await sql`DELETE FROM "e2e"."UploadCount" WHERE "clerkUserId" IN (${admin.id}, ${member.id})`

  // WS-10 may leave behind a second org when the Dashboard creation limit is unset; remove strays.
  const strays = await clerk.organizations.getOrganizationList({ query: 'E2E Second', limit: 50 })
  for (const o of strays.data) {
    if (o.name.startsWith('E2E Second ') && o.createdBy === admin.id) await clerk.organizations.deleteOrganization(o.id)
  }

  // Clean leftover pending invitation from earlier runs.
  const invites = await clerk.organizations.getOrganizationInvitationList({ organizationId: org.id, status: ['pending'] })
  for (const inv of invites.data) {
    if (inv.emailAddress === INVITEE_EMAIL) {
      await clerk.organizations.revokeOrganizationInvitation({
        organizationId: org.id,
        invitationId: inv.id,
        requestingUserId: admin.id,
      })
    }
  }
})
