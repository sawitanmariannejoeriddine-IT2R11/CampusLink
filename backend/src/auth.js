import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { queryPostgres } from './db/postgres.js';

function fail(response, status, code, message) {
  return response.status(status).json({ error: { code, message } });
}

function publicUser(row) {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
  };
}

export function authenticate(request, response, next) {
  const header = request.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return fail(response, 401, 'UNAUTHORIZED', 'A valid bearer token is required.');
  }
  if (!process.env.JWT_SECRET) {
    return fail(response, 503, 'AUTH_NOT_CONFIGURED', 'JWT authentication is not configured.');
  }

  try {
    request.auth = jwt.verify(token, process.env.JWT_SECRET);
    return next();
  } catch {
    return fail(response, 401, 'UNAUTHORIZED', 'The bearer token is invalid or expired.');
  }
}

export function requireRole(roles) {
  return (request, response, next) => {
    const role = String(request.auth?.role || '').toLowerCase();
    if (!roles.map((value) => value.toLowerCase()).includes(role)) {
      return fail(response, 403, 'FORBIDDEN', 'Your role cannot perform this action.');
    }
    return next();
  };
}

export function registerAuthRoutes(router) {
  router.post('/auth/login', async (request, response) => {
    const { email, password } = request.body || {};
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      return fail(response, 400, 'INVALID_INPUT', 'Email and password are required.');
    }
    if (!process.env.JWT_SECRET) {
      return fail(response, 503, 'AUTH_NOT_CONFIGURED', 'JWT authentication is not configured.');
    }

    try {
      const result = await queryPostgres(
        'select id, email, password_hash, role, name from users where lower(email) = lower($1)',
        [email.trim()],
      );
      const row = result.rows[0];
      if (!row || !(await bcrypt.compare(password, row.password_hash))) {
        return fail(response, 401, 'INVALID_CREDENTIALS', 'The email or password is incorrect.');
      }

      const user = publicUser(row);
      const token = jwt.sign(
        { sub: user.id, email: user.email, role: user.role, name: user.name },
        process.env.JWT_SECRET,
        { expiresIn: '8h' },
      );
      return response.json({ data: { user, token }, meta: {} });
    } catch (error) {
      console.error('Login route error:', error.message);
      return fail(response, 503, 'DATABASE_UNAVAILABLE', 'The database could not process the request.');
    }
  });

  router.get('/auth/me', authenticate, async (request, response) => {
    try {
      const result = await queryPostgres(
        'select id, email, role, name from users where id = $1',
        [request.auth.sub],
      );
      if (!result.rows[0]) return fail(response, 404, 'USER_NOT_FOUND', 'The authenticated user was not found.');
      return response.json({ data: publicUser(result.rows[0]), meta: {} });
    } catch (error) {
      console.error('Auth me route error:', error.message);
      return fail(response, 503, 'DATABASE_UNAVAILABLE', 'The database could not process the request.');
    }
  });
}
