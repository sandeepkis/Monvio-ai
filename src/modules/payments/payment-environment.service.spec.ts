import { ConfigService } from '@nestjs/config';
import { PaymentEnvironmentService } from './payment-environment.service';

describe('PaymentEnvironmentService', () => {
  it('switches Stripe keys and team prices with the active environment', () => {
    const values: Record<string, string> = {
      'stripe.publishableKey': 'pk_test_default',
      'stripe.secretKey': 'sk_test_default',
      'TEST_STRIPE_PUBLISHABLE_KEY': 'pk_test_scoped',
      'TEST_STRIPE_SECRET_KEY': 'sk_test_scoped',
      'TEST_STRIPE_PRICE_TEAM_STARTER_MONTHLY': 'price_test_starter',
      'LIVE_STRIPE_PUBLISHABLE_KEY': 'pk_live_scoped',
      'LIVE_STRIPE_SECRET_KEY': 'sk_live_scoped',
      'LIVE_STRIPE_PRICE_TEAM_STARTER_MONTHLY': 'price_live_starter',
    };
    const config = { get: jest.fn((key: string) => values[key]) } as unknown as ConfigService;
    const service = new PaymentEnvironmentService(config);

    expect(service.getActiveEnvironment().active).toBe('test');
    expect(service.secretKey()).toBe('sk_test_scoped');
    expect(service.teamStripePriceId('starter', 'monthly')).toBe('price_test_starter');

    service.setActiveEnvironment('live');
    expect(service.secretKey()).toBe('sk_live_scoped');
    expect(service.teamStripePriceId('starter', 'monthly')).toBe('price_live_starter');
    expect(service.getActiveEnvironment().stripe.credentialMode).toBe('live');
  });
});
