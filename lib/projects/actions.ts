'use server'

import { redirect, unstable_rethrow } from 'next/navigation'
import { getAuthContext } from '@/lib/auth/context'
import { Unauthorized } from '@/lib/auth/errors'
import { createProjectFor, type CreateResult } from '@/lib/projects/create'
import { revalidatePath } from 'next/cache'
import { deleteProjectFor, renameProjectFor, type RenameResult } from '@/lib/projects/manage'
import { createUploadSignatureFor, type SignatureResult } from '@/lib/projects/upload'

/** Takes no client arguments: workspace, folder and id are all decided on the server. */
export async function createUploadSignature(): Promise<SignatureResult> {
  try {
    const ctx = await getAuthContext()
    return await createUploadSignatureFor(ctx)
  } catch (e) {
    unstable_rethrow(e)
    if (e instanceof Unauthorized) return { ok: false, error: 'unauthorized' }
    throw e
  }
}

/** On success redirects to the new project; otherwise returns the failure. */
export async function createProject(input: {
  projectId: string
  name: string
}): Promise<Extract<CreateResult, { ok: false }>> {
  let result: CreateResult
  try {
    const ctx = await getAuthContext()
    result = await createProjectFor(ctx, input)
  } catch (e) {
    unstable_rethrow(e)
    if (e instanceof Unauthorized) return { ok: false, error: 'unauthorized' }
    throw e
  }
  if (result.ok) {
    revalidatePath('/app') // the list must show the new project, not a cached page
    redirect(`/app/projects/${result.projectId}`) // outside try/catch: it throws
  }
  return result
}

/** Returns the result; revalidates the list on success. */
export async function renameProject(input: { projectId: string; name: string }): Promise<RenameResult | { ok: false; error: 'unauthorized' }> {
  try {
    const ctx = await getAuthContext()
    const result = await renameProjectFor(ctx, input)
    if (result.ok) revalidatePath('/app')
    return result
  } catch (e) {
    unstable_rethrow(e)
    if (e instanceof Unauthorized) return { ok: false, error: 'unauthorized' }
    throw e
  }
}

/** On success redirects to the list; otherwise returns the failure. */
export async function deleteProject(input: {
  projectId: string
}): Promise<{ ok: false; error: 'not_found' | 'forbidden' | 'unauthorized' }> {
  let result: Awaited<ReturnType<typeof deleteProjectFor>>
  try {
    const ctx = await getAuthContext()
    result = await deleteProjectFor(ctx, input)
  } catch (e) {
    unstable_rethrow(e)
    if (e instanceof Unauthorized) return { ok: false, error: 'unauthorized' }
    throw e
  }
  if (result.ok) {
    revalidatePath('/app') // the list must drop the deleted project
    redirect('/app') // outside try/catch: it throws
  }
  return result
}
