import 'server-only'
import { clerkClient } from '@clerk/nextjs/server'

/**
 * Display names for Clerk user ids, one lookup for the whole page. Full name, else primary email,
 * else "Unknown". A Clerk failure never breaks the caller: everyone is "Unknown".
 */
export async function resolveActorNames(userIds: Array<string | null>): Promise<Map<string, string>> {
  const ids = [...new Set(userIds.filter((id): id is string => id !== null))]
  const names = new Map<string, string>(ids.map((id) => [id, 'Unknown']))
  if (ids.length === 0) return names
  try {
    const client = await clerkClient()
    const { data } = await client.users.getUserList({ userId: ids, limit: ids.length })
    for (const u of data) {
      const full = [u.firstName, u.lastName].filter(Boolean).join(' ')
      const email = u.emailAddresses.find((e) => e.id === u.primaryEmailAddressId)?.emailAddress
      names.set(u.id, full || email || 'Unknown')
    }
  } catch {
    // keep "Unknown"
  }
  return names
}
