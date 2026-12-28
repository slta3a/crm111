import request from 'supertest';
import type { Server } from 'http';

/** Cookie-preserving test client (mirrors the browser cookie session). */
export class Client {
  private cookie = '';

  constructor(private readonly serverRef: Server | (() => Server)) {}

  private get server(): Server {
    return typeof this.serverRef === 'function' ? this.serverRef() : this.serverRef;
  }

  async register(body: {
    companyName: string;
    fullName: string;
    email: string;
    phone?: string;
    password: string;
    locale?: 'ar' | 'en';
  }) {
    const res = await request(this.server).post('/v1/auth/register').send(body);
    this.capture(res);
    return res;
  }

  async login(email: string, password: string, workspaceId?: string) {
    const res = await request(this.server)
      .post('/v1/auth/login')
      .send({ email, password, ...(workspaceId ? { workspaceId } : {}) });
    this.capture(res);
    return res;
  }

  private capture(res: request.Response): void {
    const setCookie = res.headers['set-cookie'];
    if (setCookie) {
      const cookies = (Array.isArray(setCookie) ? setCookie : [setCookie])
        .map((c) => c.split(';')[0]);
      const access = cookies.find((c) => c.startsWith('insent_at='));
      const refresh = cookies.find((c) => c.startsWith('insent_rt='));
      this.cookie = [access, refresh].filter(Boolean).join('; ');
    }
  }

  get(url: string) {
    return request(this.server).get(url).set('Cookie', this.cookie);
  }
  postJson(url: string, body?: Record<string, unknown>) {
    return this.requestWithCsrf('post', url, body);
  }
  patchJson(url: string, body?: Record<string, unknown>) {
    return this.requestWithCsrf('patch', url, body);
  }
  delete(url: string) {
    return this.requestWithCsrf('delete', url);
  }

  private requestWithCsrf(method: 'post' | 'patch' | 'delete', url: string, body?: Record<string, unknown>) {
    const req = request(this.server)[method](url)
      .set('Cookie', this.cookie)
      .set('X-Insent-Client', 'web');
    return body !== undefined ? req.send(body) : req;
  }

  /** multipart (file upload) */
  upload(url: string, field: string, file: { data: Buffer; filename: string; mime: string }) {
    return request(this.server)
      .post(url)
      .set('Cookie', this.cookie)
      .set('X-Insent-Client', 'web')
      .attach(field, file.data, { filename: file.filename, contentType: file.mime });
  }
}
