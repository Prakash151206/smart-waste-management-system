# Prisma migration notes

For a fresh database, run `npx prisma migrate deploy` from `server`.

Databases created before migration history was introduced need to be baselined once. Back up the database, confirm it matches the schema represented by `20261209090000_baseline_existing_schema`, then run:

```sh
npx prisma migrate resolve --applied 20261209090000_baseline_existing_schema
npx prisma migrate deploy
```

Do not run the baseline SQL against an existing populated database. The resolve command records that its existing schema is already present; deploy then applies the additive pickup-feedback migration.
