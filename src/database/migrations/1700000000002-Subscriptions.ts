import { MigrationInterface, QueryRunner, Table, TableIndex } from 'typeorm';

export class Subscriptions1700000000002 implements MigrationInterface {
  name = 'Subscriptions1700000000002';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.createTable(new Table({
      name: 'subscriptions',
      columns: [
        { name: 'id', type: 'uuid', isPrimary: true, generationStrategy: 'uuid', default: 'gen_random_uuid()' },
        { name: 'user_id', type: 'uuid', isNullable: true },
        { name: 'email', type: 'varchar', length: '255' },
        { name: 'name', type: 'varchar', length: '120' },
        { name: 'plan', type: 'varchar', length: '20' },
        { name: 'billing', type: 'varchar', length: '20' },
        { name: 'status', type: 'varchar', length: '40', default: "'incomplete'" },
        { name: 'stripe_customer_id', type: 'varchar', length: '255', isNullable: true },
        { name: 'stripe_subscription_id', type: 'varchar', length: '255', isNullable: true },
        { name: 'stripe_price_id', type: 'varchar', length: '255', isNullable: true },
        { name: 'current_period_end', type: 'timestamptz', isNullable: true },
        { name: 'created_at', type: 'timestamptz', default: 'now()' },
        { name: 'updated_at', type: 'timestamptz', default: 'now()' },
      ],
    }));
    await queryRunner.createIndex('subscriptions', new TableIndex({ name: 'idx_subscriptions_user_id', columnNames: ['user_id'] }));
    await queryRunner.createIndex('subscriptions', new TableIndex({ name: 'idx_subscriptions_stripe_customer_id', columnNames: ['stripe_customer_id'] }));
    await queryRunner.createIndex('subscriptions', new TableIndex({ name: 'idx_subscriptions_stripe_subscription_id', columnNames: ['stripe_subscription_id'] }));
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropIndex('subscriptions', 'idx_subscriptions_stripe_subscription_id');
    await queryRunner.dropIndex('subscriptions', 'idx_subscriptions_stripe_customer_id');
    await queryRunner.dropIndex('subscriptions', 'idx_subscriptions_user_id');
    await queryRunner.dropTable('subscriptions');
  }
}
