import { MigrationInterface, QueryRunner, TableColumn, TableIndex } from 'typeorm';

export class PaypalSubscriptions1700000000003 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.addColumns('subscriptions', [
      new TableColumn({
        name: 'payment_provider',
        type: 'varchar',
        length: '20',
        default: "'stripe'",
      }),
      new TableColumn({
        name: 'paypal_subscription_id',
        type: 'varchar',
        length: '255',
        isNullable: true,
      }),
      new TableColumn({
        name: 'paypal_plan_id',
        type: 'varchar',
        length: '255',
        isNullable: true,
      }),
    ]);

    await queryRunner.createIndex(
      'subscriptions',
      new TableIndex({
        name: 'idx_subscriptions_paypal_subscription_id',
        columnNames: ['paypal_subscription_id'],
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropIndex('subscriptions', 'idx_subscriptions_paypal_subscription_id');
    await queryRunner.dropColumn('subscriptions', 'paypal_plan_id');
    await queryRunner.dropColumn('subscriptions', 'paypal_subscription_id');
    await queryRunner.dropColumn('subscriptions', 'payment_provider');
  }
}
