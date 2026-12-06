import { sql } from "drizzle-orm";
import { createPostgresRepositories } from "@/data/postgres/repositories";
import { createTestDb } from "@/data/postgres/test-db";
import { ALICE, BOB, makeUser } from "@/data/repository-contract";
import { scopeToUser } from "@/data/scoped-repositories";
import type { Id } from "@/domain/records";
import type { CurrentUser } from "@/server/current-user";

// Shared setup for the server action integration tests (#25): a PGlite database with the committed migrations
// and two accounts. `as(id)` is what getCurrentUser() returns for that signed-in user: repositories that reach
// only their own records, over the same database.
export async function createIntegrationDb() {
  const testDb = await createTestDb();
  const repositories = createPostgresRepositories(testDb.db);

  const as = (id: Id): CurrentUser => ({ id, email: `${id}@example.test`, repos: scopeToUser(repositories, id) });

  // Empties every table and saves both accounts again, so each test starts from the same state.
  async function reset() {
    await testDb.db.execute(sql`truncate table users cascade`);
    await as(ALICE).repos.user.save(makeUser(ALICE));
    await as(BOB).repos.user.save(makeUser(BOB));
  }

  return { testDb, repositories, as, reset, close: () => testDb.close() };
}

export { ALICE, BOB };
