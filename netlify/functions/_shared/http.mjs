export class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }
}

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function readJson(request) {
  let body;
  try {
    body = await request.text();
  } catch {
    throw new HttpError(400, 'invalid_json', 'The request body must be valid JSON.');
  }
  if (new TextEncoder().encode(body).byteLength > 128 * 1024) {
    throw new HttpError(413, 'request_too_large', 'The request body is too large.');
  }
  try {
    const data = JSON.parse(body);
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new HttpError(400, 'invalid_json', 'The request body must be a JSON object.');
    }
    return data;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, 'invalid_json', 'The request body must be valid JSON.');
  }
}

export function endpoint(handler, methods) {
  return async (request, context) => {
    if (!methods.includes(request.method)) {
      return json({ error: { code: 'method_not_allowed', message: 'Method not allowed.' } }, 405);
    }

    try {
      return await handler(request, context);
    } catch (error) {
      if (error instanceof HttpError) {
        return json({ error: { code: error.code, message: error.message } }, error.status);
      }
      console.error('Netlify function failed:', error);
      return json({
        error: { code: 'internal_error', message: 'The request could not be completed.' },
      }, 500);
    }
  };
}

export function requireString(value, name, maxLength) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > maxLength) {
    throw new HttpError(400, 'invalid_input', `${name} is required and must be at most ${maxLength} characters.`);
  }
  return value.trim();
}

export function requireId(value, name = 'ID') {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) {
    throw new HttpError(400, 'invalid_input', `${name} is invalid.`);
  }
  return value;
}

export function requireDate(value, name) {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) {
    throw new HttpError(400, 'invalid_input', `${name} must be a valid date and time.`);
  }
  return new Date(value);
}
