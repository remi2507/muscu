# Muscu

Carnet de musculation pour iPhone : programmes, mésocycles, rotations, séances et progression.
Application web installable, sans compte ni serveur. Les données restent sur le téléphone.

## Installer sur l'iPhone

1. Ouvrir l'adresse du site dans Safari.
2. Toucher Partager, puis « Sur l'écran d'accueil ».
3. Toujours ouvrir l'application depuis cette icône : Safari garde des données séparées.

Les données sont liées à l'adresse du site. Avant d'en changer, exporter une sauvegarde
(Réglages), puis l'importer à la nouvelle adresse.

## Développer

```sh
npm install
npm run dev        # serveur local
npm test           # règles métier
npm run build
npx playwright install chromium
npm run e2e        # parcours complets, sur la version construite
```

- `src/logic.ts` : règles métier (préremplissage, rotations, mesures, records)
- `src/store.ts` : enregistrement dans IndexedDB
- `src/backup.ts` : export et import
