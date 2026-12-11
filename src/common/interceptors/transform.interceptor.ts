import {
  Injectable, NestInterceptor, ExecutionContext, CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

export interface ApiResponse<T> {
  success: true;
  data: T;
  message?: string;
  meta?: Record<string, unknown>;
}

@Injectable()
export class TransformInterceptor<T>
  implements NestInterceptor<T, ApiResponse<T>>
{
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<ApiResponse<T>> {
    const request = context.switchToHttp().getRequest<{ requestId?: string }>();
    return next.handle().pipe(
      map((data) => {
        const message = this.messageFromData(data);
        return {
          success: true,
          data: data ?? null,
          ...(message ? { message } : {}),
          meta: {
            timestamp: new Date().toISOString(),
            requestId: request.requestId,
          },
        };
      }),
    );
  }

  private messageFromData(data: unknown): string | undefined {
    if (!data || typeof data !== 'object' || !('message' in data)) return undefined;
    const message = (data as { message?: unknown }).message;
    return typeof message === 'string' && message.trim() ? message : undefined;
  }
}
