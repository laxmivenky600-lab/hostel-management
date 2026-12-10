import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { requireAuth } from '../src/middleware/auth.js';
import { createApp } from '../src/app.js';

function invokeApp(app, { method = 'GET', url = '/', body = null, headers = {} }) {
  return new Promise((resolve, reject) => {
    const req = new EventEmitter();
    req.method = method;
    req.url = url;
    req.originalUrl = url;
    req.headers = { ...headers };
    req.cookies = {};
    req.socket = { remoteAddress: '127.0.0.1' };

    if (body !== null) {
      const payload = JSON.stringify(body);
      req.headers['content-type'] = 'application/json';
      req.headers['content-length'] = String(Buffer.byteLength(payload));
      req.body = body;
      // express.json skips reading stream if req._body is true
      req._body = true;
    }

    const resHeaders = {};
    let statusCode = 200;
    let rawBody = '';

    const res = {
      statusCode: 200,
      locals: {},
      setHeader(k, v) {
        resHeaders[k.toLowerCase()] = v;
      },
      getHeader(k) {
        return resHeaders[k.toLowerCase()];
      },
      removeHeader(k) {
        delete resHeaders[k.toLowerCase()];
      },
      status(code) {
        statusCode = code;
        this.statusCode = code;
        return this;
      },
      json(obj) {
        resHeaders['content-type'] = 'application/json';
        rawBody = JSON.stringify(obj);
        resolve({ status: statusCode, headers: resHeaders, body: obj });
        return this;
      },
      send(chunk) {
        rawBody = String(chunk || '');
        resolve({ status: statusCode, headers: resHeaders, body: rawBody });
        return this;
      },
      end(chunk) {
        if (chunk) rawBody += String(chunk);
        try {
          resolve({ status: statusCode, headers: resHeaders, body: JSON.parse(rawBody) });
        } catch {
          resolve({ status: statusCode, headers: resHeaders, body: rawBody });
        }
      }
    };

    app.handle(req, res, (err) => {
      if (err) reject(err);
      else resolve({ status: res.statusCode, headers: resHeaders, body: rawBody });
    });
  });
}

describe('Phase 2: Auth Middleware & Route Protection', () => {
  it('blocks unauthenticated access in requireAuth middleware', async () => {
    let nextCalled = false;
    let capturedStatus = null;
    let capturedBody = null;

    const req = { cookies: {}, headers: {} };
    const res = {
      status(code) {
        capturedStatus = code;
        return this;
      },
      json(body) {
        capturedBody = body;
        return this;
      }
    };

    await requireAuth(req, res, () => {
      nextCalled = true;
    });

    assert.equal(nextCalled, false);
    assert.equal(capturedStatus, 401);
    assert.equal(capturedBody.success, false);
  });

  it('blocks unauthenticated access to protected routes via Express app', async () => {
    const app = createApp();
    const meRes = await invokeApp(app, { method: 'GET', url: '/api/auth/me' });
    assert.equal(meRes.status, 401);
    assert.equal(meRes.body.success, false);

    const dashRes = await invokeApp(app, { method: 'GET', url: '/api/dashboard/summary' });
    assert.equal(dashRes.status, 401);
    assert.equal(dashRes.body.success, false);
  });

  it('rejects empty login credentials with 400', async () => {
    const app = createApp();
    const loginRes = await invokeApp(app, {
      method: 'POST',
      url: '/api/auth/login',
      body: { email: '', password: '' }
    });
    assert.equal(loginRes.status, 400);
    assert.equal(loginRes.body.success, false);
  });
});
