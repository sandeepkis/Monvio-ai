import {
  ExceptionFilter, Catch, ArgumentsHost,
  HttpException, HttpStatus, Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

type NormalizedError = {
  code: string;
  message: string;
  details?: unknown;
};

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const exceptionResponse =
      exception instanceof HttpException
        ? exception.getResponse()
        : 'Internal server error';
    const error = this.normalizeError(exceptionResponse, status);

    if (status >= 500) {
      this.logger.error(
        `${request.method} ${request.url} → ${status}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    response.status(status).json({
      success: false,
      statusCode: status,
      path: request.url,
      message: error.message,
      error: {
        code: error.code,
        message: error.message,
        details: error.details ?? null,
      },
      meta: {
        timestamp: new Date().toISOString(),
        requestId: request.requestId,
      },
    });
  }

  private normalizeError(exceptionResponse: unknown, status: number): NormalizedError {
    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      return {
        code: this.codeFromStatus(status),
        message: status === HttpStatus.SERVICE_UNAVAILABLE
          ? 'MONIVO is temporarily unavailable. Please try again shortly.'
          : 'Something went wrong. Please try again shortly.',
      };
    }

    if (typeof exceptionResponse === 'string') {
      return {
        code: this.codeFromStatus(status),
        message: exceptionResponse,
      };
    }

    if (!exceptionResponse || typeof exceptionResponse !== 'object') {
      return {
        code: this.codeFromStatus(status),
        message: 'Internal server error',
      };
    }

    const payload = exceptionResponse as {
      code?: string;
      error?: string;
      message?: string | string[];
      details?: unknown;
      feature?: string;
      plan?: string;
      requiredPlans?: string[];
    };
    const messages = Array.isArray(payload.message) ? payload.message : undefined;
    const payloadMessage = typeof payload.message === 'string' ? payload.message : undefined;
    const featureDetails = payload.feature
      ? { feature: payload.feature, plan: payload.plan, requiredPlans: payload.requiredPlans ?? [] }
      : undefined;
    const message = messages?.join(', ') || payloadMessage || payload.error || 'Request failed';
    return {
      code: payload.code || this.codeFromStatus(status, payload.error),
      message,
      details: payload.details ?? (messages ? { messages } : featureDetails),
    };
  }

  private codeFromStatus(status: number, label?: string): string {
    if (label) {
      return label.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '');
    }
    const fallback: Record<number, string> = {
      400: 'BAD_REQUEST',
      401: 'UNAUTHORIZED',
      403: 'FORBIDDEN',
      402: 'PAYMENT_REQUIRED',
      404: 'NOT_FOUND',
      409: 'CONFLICT',
      422: 'UNPROCESSABLE_ENTITY',
      429: 'RATE_LIMITED',
      500: 'INTERNAL_SERVER_ERROR',
      503: 'SERVICE_UNAVAILABLE',
    };
    return fallback[status] ?? `HTTP_${status}`;
  }
}
