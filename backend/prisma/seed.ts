/// <reference types="node" />
import { PrismaClient } from '@prisma/client'
import { seedUsers } from './seed-users'

const prisma = new PrismaClient()

async function main() {
  console.log('Seeding users...')
  const results = await seedUsers(prisma)
  results.forEach((line) => console.log(`  ${line}`))
  console.log('✅ Users seeded successfully!')
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
