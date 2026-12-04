import { test, expect } from '@playwright/test'

// Smoke: app loads, a note can be created, edited, and survives reload+sync.

test('create note, edit, reload, sync', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.app')).toBeVisible({ timeout: 15000 })

  // Wait for initial sync to settle (notes come from the file server).
  await page.waitForTimeout(1500)

  const title = `e2e-${Date.now().toString(36)}`
  // Create a note via the side panel new-note button.
  const newBtn = page.locator('[aria-label*="new" i], [title*="new" i]').first()
  if (await newBtn.count()) await newBtn.click()

  // Type into the editor title.
  const titleInput = page.locator('.editor-title')
  await titleInput.fill(title)

  // Type into the body.
  const body = page.locator('.editor-body')
  await body.click()
  await page.keyboard.type('hello from playwright')

  // Reload — content should persist via server sync.
  await page.reload()
  await expect(page.locator('.editor-title')).toHaveValue(title, { timeout: 15000 })
  await expect(page.locator('.editor-body')).toContainText('hello from playwright', { timeout: 15000 })
})
