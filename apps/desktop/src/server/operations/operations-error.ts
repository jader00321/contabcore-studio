export class OperationsServiceError extends Error {
  constructor(
    public readonly statusCode: 400 | 403 | 404 | 409,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'OperationsServiceError';
  }
}

export const opErr = (
  statusCode: 400 | 403 | 404 | 409,
  code: string,
  message: string,
  details?: unknown,
): OperationsServiceError => new OperationsServiceError(statusCode, code, message, details);
