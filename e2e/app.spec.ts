import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })

/** Programme PPL ; Push contient un développé couché de 2 séries. */
async function createProgram(page: Page) {
  await page.goto('/')
  await page.getByRole('link', { name: 'Créer un programme' }).click()
  await button(page, '+ Nouveau programme').click()
  await page.getByLabel('Nom').fill('PPL')
  await button(page, 'Créer le programme').click()
  await page.getByRole('link', { name: /Mésocycle 1/ }).click()
  for (const [i, name] of ['Push', 'Pull', 'Legs'].entries()) {
    await button(page, '+ Ajouter une séance').click()
    await page.getByLabel('Nom de la séance').nth(i).fill(name)
  }
  await page.getByRole('region', { name: 'Push' }).getByRole('button', { name: '+ Ajouter un exercice' }).click()
  await page.getByRole('dialog').getByLabel('Nom').fill('Développé couché')
  await button(page, 'Créer l’exercice').click()
  await button(page, /Développé couché/).click()
  await button(page, 'Moins de séries').click()
  await button(page, 'Fermer').click()
  await page.getByRole('link', { name: 'Séance', exact: true }).click()
}

async function finish(page: Page) {
  await button(page, 'Terminer la séance').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Terminer', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Séance terminée' })).toBeVisible()
  await button(page, 'Retour à l’accueil').click()
}

async function firstPush(page: Page) {
  await button(page, 'Démarrer Push').first().click()
  await page.getByLabel('Poids en kg').fill('60')
  await page.getByLabel('Répétitions').fill('10')
  await page.getByLabel('RIR', { exact: true }).fill('2')
  await button(page, 'Valider').click()
  await expect(page.getByLabel('Poids en kg')).toHaveValue('60')
  await page.getByLabel('Répétitions').fill('8')
  await button(page, 'Valider').click()
  await page.getByLabel('Notes', { exact: true }).fill('Banc cran 3')
  await finish(page)
}

const skipOne = (page: Page) => button(page, 'Passer cette séance').click()

test('rotation complète, préremplissage, pas de 1,25 kg, records et note', async ({ page }) => {
  await createProgram(page)
  await firstPush(page)
  await expect(page.getByRole('heading', { name: 'Pull', level: 1 })).toBeVisible()
  await skipOne(page)
  await expect(page.getByRole('heading', { name: 'Legs', level: 1 })).toBeVisible()
  await skipOne(page)
  await expect(page.getByText('Rotation 2').first()).toBeVisible()

  await button(page, 'Démarrer Push').first().click()
  await expect(page.getByText('Dernière fois : 60 kg × 10, 8')).toBeVisible()
  await expect(page.getByText('Dernière note : Banc cran 3')).toBeVisible()
  await expect(page.getByLabel('RIR', { exact: true })).toHaveValue('2')
  await button(page, 'Plus de kg').click()
  await expect(page.getByLabel('Poids en kg')).toHaveValue('61,25')
  await button(page, 'Valider').click()
  await expect(page.getByLabel('Poids en kg')).toHaveValue('61,25')

  // Fermeture en pleine séance.
  await page.goto('about:blank')
  await page.goto('/')
  await button(page, 'Reprendre la séance').click()
  await expect(button(page, 'Série 1, validée, modifier')).toContainText('61,25')

  await page.getByLabel('Poids en kg').fill('63.7')
  await button(page, 'Valider').click()
  await button(page, 'Terminer la séance').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Terminer', exact: true }).click()
  await expect(page.getByText('Poids le plus lourd : 63,7 kg')).toBeVisible()

  await page.getByRole('link', { name: 'Stats' }).click()
  await expect(page.locator('.hero')).toHaveText('18 reps')
  await button(page, 'Tonnage').click()
  await expect(page.locator('.hero')).toHaveText(/1.122 kg/)
  await page.getByRole('button', { name: /rotation 1/ }).click()
  await expect(page.locator('.hero')).toHaveText(/1.080 kg/)
  await expect(page.locator('.calendar .trained')).toHaveCount(1)

  // Supprimer la séance du record rétablit le précédent.
  await page.getByRole('link', { name: 'Historique' }).click()
  await page.getByRole('link', { name: /Push.*rotation 2/ }).click()
  await button(page, 'Supprimer la séance').click()
  await button(page, 'Supprimer').click()
  await page.getByRole('link', { name: 'Stats' }).click()
  await expect(page.locator('.row', { hasText: 'Poids le plus lourd' })).toContainText('60 kg')
})

test('exercice créé en séance et remplacement pour la suite du mésocycle', async ({ page }) => {
  await createProgram(page)
  await firstPush(page)
  await skipOne(page)
  await skipOne(page)
  await button(page, 'Démarrer Push').first().click()
  await button(page, 'Options de Développé couché').click()
  await button(page, 'Remplacer l’exercice').click()
  await page.getByRole('dialog').getByLabel('Nom').fill('Développé haltères')
  await button(page, 'Créer l’exercice').click()
  await button(page, 'Toute la suite du mésocycle').click()
  await expect(page.getByRole('heading', { name: 'Développé haltères' })).toBeVisible()
  await expect(button(page, 'Valider')).toBeDisabled()
  await page.getByLabel('Répétitions').fill('12')
  await button(page, 'Valider').click()
  await finish(page)
  await skipOne(page)
  await skipOne(page)
  await expect(page.getByRole('listitem').filter({ hasText: 'Développé haltères' })).toBeVisible()
  await page.getByRole('link', { name: 'Stats' }).click()
  await page.getByLabel('Afficher').selectOption({ label: 'Développé couché' })
  await expect(page.locator('.hero')).toHaveText('18 reps')
})

test('export, effacement puis import redonnent les mêmes données', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'canShare', { value: undefined }))
  await createProgram(page)
  await firstPush(page)
  await page.getByRole('link', { name: 'Réglages' }).click()
  const download = page.waitForEvent('download')
  await button(page, 'Exporter une sauvegarde').click()
  const path = await (await download).path()
  const before = JSON.parse(readFileSync(path, 'utf8')).data
  await button(page, 'Tout effacer').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Tout effacer' }).click()
  await expect(page.getByText('Toutes les données sont effacées.')).toBeVisible()
  await page.getByLabel('Importer une sauvegarde').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') })
  await expect(page.getByText(/n’est pas une sauvegarde/)).toBeVisible()
  await page.getByLabel('Importer une sauvegarde').setInputFiles({ name: 'muscu.json', mimeType: 'application/json', buffer: readFileSync(path) })
  await button(page, 'Remplacer').click()
  await expect(page.getByText('Sauvegarde importée.')).toBeVisible()
  await page.reload()
  const again = page.waitForEvent('download')
  await button(page, 'Exporter une sauvegarde').click()
  const after = JSON.parse(readFileSync(await (await again).path(), 'utf8')).data
  expect(after).toEqual(before)
})

test('s’ouvre et enregistre hors ligne', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await context.setOffline(true)
  await page.reload()
  await button(page, 'Séance libre').click()
  await button(page, '+ Ajouter un exercice').click()
  await page.getByRole('dialog').getByLabel('Nom').fill('Tractions')
  await button(page, 'Créer l’exercice').click()
  await page.getByLabel('Répétitions').fill('9')
  await button(page, 'Valider').click()
  await page.reload()
  await button(page, 'Terminer la séance').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Terminer', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Séance terminée' })).toBeVisible()
})
