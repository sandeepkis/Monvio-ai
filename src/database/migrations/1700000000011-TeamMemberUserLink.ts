import { MigrationInterface, QueryRunner } from 'typeorm';

export class TeamMemberUserLink1700000000011 implements MigrationInterface {
  name = 'TeamMemberUserLink1700000000011';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "team_members"
      ADD COLUMN IF NOT EXISTS "user_id" uuid
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_team_members_user_status"
      ON "team_members" ("user_id", "status")
    `);
    await queryRunner.query(`
      ALTER TABLE "team_members"
      ADD CONSTRAINT "fk_team_members_user"
      FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "team_members" DROP CONSTRAINT IF EXISTS "fk_team_members_user"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_team_members_user_status"`);
    await queryRunner.query(`ALTER TABLE "team_members" DROP COLUMN IF EXISTS "user_id"`);
  }
}
