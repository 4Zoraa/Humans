import * as express from 'express';
import * as request from 'supertest';
import {
  bodyLimitErrorHandler,
  jsonBodyParser,
  urlencodedBodyParser,
} from './http-body';

function createApp(limit: string): express.Express {
  const app = express();
  app.use(jsonBodyParser(limit));
  app.use(urlencodedBodyParser(limit));
  app.use(bodyLimitErrorHandler);
  app.post('/echo', (req, res) => res.json({ body: req.body }));
  return app;
}

describe('request body limits', () => {
  it('accepts JSON within the configured limit', async () => {
    const app = createApp('2kb');
    const response = await request(app)
      .post('/echo')
      .send({ value: 'x'.repeat(256) })
      .expect(200);
    expect(response.body.body.value).toHaveLength(256);
  });

  it('rejects oversized JSON with 413 and a clear error envelope', async () => {
    const app = createApp('2kb');
    const response = await request(app)
      .post('/echo')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ value: 'x'.repeat(8 * 1024) }))
      .expect(413);
    expect(response.body.code).toBe('PAYLOAD_TOO_LARGE');
    expect(response.body.message).toMatch(/exceeds the configured limit/);
    expect(response.body.path).toBe('/echo');
  });

  it('applies the same limit to urlencoded bodies', async () => {
    const app = createApp('2kb');
    await request(app)
      .post('/echo')
      .type('form')
      .send({ value: 'x'.repeat(8 * 1024) })
      .expect(413);
  });

  it('lets non-limit errors fall through to the default handler', async () => {
    const app = express();
    app.get('/boom', () => {
      throw new Error('boom');
    });
    app.use(bodyLimitErrorHandler);
    app.use(
      (
        _error: Error,
        _req: express.Request,
        res: express.Response,
        _next: express.NextFunction,
      ) => {
        res.status(500).json({ code: 'INTERNAL_ERROR' });
      },
    );
    const response = await request(app).get('/boom').expect(500);
    expect(response.body.code).toBe('INTERNAL_ERROR');
  });
});
