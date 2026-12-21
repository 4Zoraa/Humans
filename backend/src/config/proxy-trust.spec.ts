import express = require('express');
import * as request from 'supertest';
import { applyProxyTrust, ProxyTrustTarget, TRUSTED_PROXY_HOPS } from './proxy-trust';

function createTarget(): ProxyTrustTarget & { set: jest.Mock } {
  return { set: jest.fn() };
}

function createApp(trustProxy: boolean) {
  const app = express();
  applyProxyTrust(app, trustProxy);
  app.get('/ip', (req, res) => {
    res.json({ ip: req.ip });
  });
  return app;
}

describe('applyProxyTrust', () => {
  it('trusts exactly one hop when enabled', () => {
    const target = createTarget();

    applyProxyTrust(target, true);

    expect(TRUSTED_PROXY_HOPS).toBe(1);
    expect(target.set).toHaveBeenCalledTimes(1);
    expect(target.set).toHaveBeenCalledWith('trust proxy', 1);
    expect(target.set).not.toHaveBeenCalledWith('trust proxy', true);
  });

  it('does not configure trust when disabled', () => {
    const target = createTarget();

    applyProxyTrust(target, false);

    expect(target.set).not.toHaveBeenCalled();
  });
});

describe('proxy trust request IP derivation', () => {
  it('ignores forwarded headers when trust is disabled', async () => {
    const app = createApp(false);
    const baseline = await request(app).get('/ip').expect(200);
    const forwarded = await request(app)
      .get('/ip')
      .set('X-Forwarded-For', '6.6.6.6')
      .expect(200);

    expect(forwarded.body.ip).toBe(baseline.body.ip);
    expect(forwarded.body.ip).not.toBe('6.6.6.6');
  });

  it('uses the socket address when trust is enabled but no header is present', async () => {
    const res = await request(createApp(true)).get('/ip').expect(200);

    expect(res.body.ip).toMatch(/127\.0\.0\.1|::1/);
  });

  it('ignores spoofed left-side entries and returns the address appended by the proxy', async () => {
    const res = await request(createApp(true))
      .get('/ip')
      .set('X-Forwarded-For', '9.9.9.9, 203.0.113.7')
      .expect(200);

    expect(res.body.ip).toBe('203.0.113.7');
  });

  it('consumes exactly one hop from a longer forwarded chain', async () => {
    const res = await request(createApp(true))
      .get('/ip')
      .set('X-Forwarded-For', '9.9.9.9, 8.8.8.8, 203.0.113.7')
      .expect(200);

    expect(res.body.ip).toBe('203.0.113.7');
    expect(res.body.ip).not.toBe('8.8.8.8');
  });
});
