import { BadRequestException, InternalServerErrorException } from '@nestjs/common';
import { of, firstValueFrom } from 'rxjs';
import { TransformInterceptor } from './interceptors/transform.interceptor';
import { AllExceptionsFilter } from './filters/http-exception.filter';

describe('API response contract', () => {
  it('wraps successful responses with success, data, message, and meta', async () => {
    const interceptor = new TransformInterceptor();
    const context = {
      switchToHttp: () => ({
        getRequest: () => ({ requestId: 'req-123' }),
      }),
    } as any;

    const result = await firstValueFrom(
      interceptor.intercept(context, {
        handle: () => of({ message: 'Saved', item: { id: '1' } }),
      } as any),
    );

    expect(result).toMatchObject({
      success: true,
      data: { message: 'Saved', item: { id: '1' } },
      message: 'Saved',
      meta: { requestId: 'req-123' },
    });
    expect(typeof result.meta?.timestamp).toBe('string');
  });

  it('wraps errors with a stable mobile/web friendly shape', () => {
    const filter = new AllExceptionsFilter();
    const json = jest.fn();
    const status = jest.fn(() => ({ json }));
    const host = {
      switchToHttp: () => ({
        getResponse: () => ({ status }),
        getRequest: () => ({
          method: 'POST',
          url: '/api/v1/auth/signup',
          requestId: 'req-err',
        }),
      }),
    } as any;

    filter.catch(
      new BadRequestException(['email must be an email', 'password must be longer than 8 characters']),
      host,
    );

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith(expect.objectContaining({
      success: false,
      statusCode: 400,
      path: '/api/v1/auth/signup',
      message: 'email must be an email, password must be longer than 8 characters',
      error: {
        code: 'BAD_REQUEST',
        message: 'email must be an email, password must be longer than 8 characters',
        details: {
          messages: ['email must be an email', 'password must be longer than 8 characters'],
        },
      },
      meta: expect.objectContaining({ requestId: 'req-err' }),
    }));
  });

  it('hides internal server details behind a safe user-facing message', () => {
    const filter = new AllExceptionsFilter();
    const json = jest.fn();
    const status = jest.fn(() => ({ json }));
    const host = {
      switchToHttp: () => ({
        getResponse: () => ({ status }),
        getRequest: () => ({ method: 'GET', url: '/api/v1/team', requestId: 'req-500' }),
      }),
    } as any;

    filter.catch(new InternalServerErrorException('database password leaked'), host);

    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith(expect.objectContaining({
      message: 'Something went wrong. Please try again shortly.',
      error: expect.objectContaining({ message: 'Something went wrong. Please try again shortly.' }),
    }));
  });
});
