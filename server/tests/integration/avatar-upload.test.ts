import express, { type ErrorRequestHandler } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { upload, UPLOAD_CONFIG } from '../../src/middleware/upload.js';

const app = express();
// Exercise the real multipart middleware in isolation, without authentication,
// database writes, or cloud storage. Production routing still requires auth.
app.post('/avatar', upload.single('avatar'), (req, res) => {
  res.json({ bytes: req.file?.size, mimetype: req.file?.mimetype });
});
const reportUploadError: ErrorRequestHandler = (error, _req, res, _next) => {
  res.status(400).json({ code: error.code, message: error.message });
};
app.use(reportUploadError);

const image = Buffer.from('test-image-bytes');

describe('avatar upload policy', () => {
  it('accepts one supported file and retains its memory buffer', async () => {
    const response = await request(app).post('/avatar')
      .attach('avatar', image, { filename: 'avatar.png', contentType: 'image/png' });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ bytes: image.length, mimetype: 'image/png' });
  });

  it('rejects files exceeding the existing 5 MiB limit', async () => {
    const response = await request(app).post('/avatar')
      .attach('avatar', Buffer.alloc(UPLOAD_CONFIG.maxSize + 1), { filename: 'avatar.png', contentType: 'image/png' });
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('LIMIT_FILE_SIZE');
  });

  it('rejects unsupported file types', async () => {
    const response = await request(app).post('/avatar')
      .attach('avatar', image, { filename: 'document.txt', contentType: 'text/plain' });
    expect(response.status).toBe(400);
    expect(response.body.message).toContain('Unsupported file type');
  });

  it('rejects extra form fields not required by the avatar flow', async () => {
    const response = await request(app).post('/avatar').field('caption', 'hello')
      .attach('avatar', image, { filename: 'avatar.png', contentType: 'image/png' });
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('LIMIT_FIELD_COUNT');
  });
});
