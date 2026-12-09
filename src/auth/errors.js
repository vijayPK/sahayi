export class AuthError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'AuthError';
    this.status = status;
    this.code = code;
    this.expose = true;
  }
}

export function badRequest(message, code = 'invalid_request') {
  return new AuthError(400, code, message);
}

export function unauthorized(message = 'Authentication required') {
  return new AuthError(401, 'unauthorized', message);
}

export function forbidden(message, code = 'forbidden') {
  return new AuthError(403, code, message);
}

export function conflict(message, code = 'conflict') {
  return new AuthError(409, code, message);
}
