export class HierarchyServiceError extends Error {
  constructor(
    public readonly statusCode: 400 | 403 | 404 | 409,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'HierarchyServiceError';
  }
}

export const hErr = (
  statusCode: 400 | 403 | 404 | 409,
  code: string,
  message: string,
  details?: unknown,
): HierarchyServiceError => new HierarchyServiceError(statusCode, code, message, details);
