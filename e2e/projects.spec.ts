import path from 'node:path'
import { expect, test } from '@playwright/test'
import { setupClerkTestingToken } from '@clerk/testing/playwright'
import { signInAs } from './helpers/auth'

const FIXTURES = path.join(__dirname, 'fixtures')
const SHOTS = 'test-results/screenshots'

test.beforeEach(async ({ page }) => {
  await setupClerkTestingToken({ page })
})

test('PR-14 upload a JPG, see it, find it first in the list, rename it, delete it', async ({ page }) => {
  await signInAs(page, 'admin')
  let projectUrl: string | null = null
  try {
    await page.goto('/app/new')
    await page.locator('input[type="file"]').setInputFiles(path.join(FIXTURES, 'product.jpg'))

    // Real signed upload to Cloudinary, then the server re-check and redirect.
    await page.waitForURL(/\/app\/projects\/p[0-9a-f]{32}$/, { timeout: 45_000 })
    projectUrl = page.url()
    await expect(page.getByRole('heading', { level: 1, name: 'product' })).toBeVisible()
    const image = page.getByRole('img', { name: /Original photo of product/ })
    await expect(image).toBeVisible()
    await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true)

    await page.screenshot({ path: `${SHOTS}/project-page.png` })

    // It is the first card in the list.
    await page.goto('/app')
    const firstCard = page.getByTestId('project-card').first()
    await expect(firstCard).toContainText('product')
    await expect.poll(() => firstCard.locator('img').evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true)
    await page.screenshot({ path: `${SHOTS}/project-list.png` })
    await expect(firstCard.getByRole('link')).toHaveAttribute('href', projectUrl.replace(/^https?:\/\/[^/]+/, ''))

    // Rename inline.
    await firstCard.getByRole('link').click()
    await page.waitForURL(projectUrl)
    const newName = `E2E renamed ${Date.now()}`
    await page.getByRole('button', { name: 'Rename project' }).click()
    await page.getByLabel('Project name').fill(newName)
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: newName })).toBeVisible()
    await page.goto('/app')
    await expect(page.getByTestId('project-card').first()).toContainText(newName)

    // Delete through the in-page confirm panel.
    await page.goto(projectUrl)
    await page.getByRole('button', { name: 'Delete project' }).click()
    await expect(page.getByRole('alertdialog')).toHaveCount(0) // an in-page panel, not a dialog
    await expect(page.getByTestId('delete-confirm')).toBeVisible()
    await page.getByRole('button', { name: 'Yes, delete project' }).click()
    await page.waitForURL(/\/app$/)
    const deletedUrl = projectUrl
    projectUrl = null
    await expect(page.getByTestId('project-card').filter({ hasText: newName })).toHaveCount(0)
    await page.reload()
    await expect(page.getByTestId('project-card').filter({ hasText: newName })).toHaveCount(0)
    await page.goto(deletedUrl)
    await expect(page.getByRole('heading', { name: 'Project not found' })).toBeVisible()
  } finally {
    if (projectUrl) {
      // A failed assertion must not leave the project (and its Cloudinary asset) behind. The cleanup
      // has its own try/catch so it never masks the original failure.
      try {
        await page.goto(projectUrl)
        const del = page.getByRole('button', { name: 'Delete project' })
        if (await del.isVisible()) {
          await del.click()
          await page.getByRole('button', { name: 'Yes, delete project' }).click()
          await page.waitForURL(/\/app$/)
        }
      } catch (cleanupError) {
        console.error('E2E cleanup failed; the project may need a manual delete:', projectUrl, cleanupError)
      }
    }
  }
})

test('PR-15 a 300x300 image shows the too-small message on /app/new and uploads nothing', async ({ page }) => {
  const toCloudinary: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('api.cloudinary.com')) toCloudinary.push(r.url())
  })
  await signInAs(page, 'admin')
  await page.goto('/app/new')
  await page.locator('input[type="file"]').setInputFiles(path.join(FIXTURES, 'tiny.jpg'))
  await expect(
    page.getByText(
      'The image is too small: the short side must be at least 512 px (very wide or tall images are scaled down to 3000 px first).',
    ),
  ).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/upload-error.png` })
  await page.waitForTimeout(500)
  expect(toCloudinary).toEqual([])
  await expect(page).toHaveURL(/\/app\/new$/)
})
