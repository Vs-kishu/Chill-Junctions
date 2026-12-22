import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { app, resetDb, signedInUser } from './helpers';

beforeEach(resetDb);

const newUser = {
  name: 'Asha Rao',
  username: 'asha',
  email: 'Asha@Example.com',
  password: 'password123',
};

describe('signup', () => {
  it('creates the user, starts a session and never returns the password', async () => {
    const agent = request.agent(app);
    const res = await agent.post('/api/auth/signup').send(newUser);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      name: 'Asha Rao',
      username: 'asha',
      email: 'asha@example.com',
    });
    expect(res.body.$id).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.body.imageUrl).toBe('/api/avatars/initials?name=Asha%20Rao');
    expect(JSON.stringify(res.body)).not.toMatch(/password/i);

    const cookie = res.headers['set-cookie'][0];
    expect(cookie).toMatch(/^cj_session=/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);

    const stored = await prisma.user.findUniqueOrThrow({ where: { email: 'asha@example.com' } });
    expect(stored.passwordHash).not.toBe(newUser.password);

    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.$id).toBe(res.body.$id);
  });

  it('rejects a duplicate email or username with 409', async () => {
    await request(app).post('/api/auth/signup').send(newUser);
    const sameEmail = await request(app)
      .post('/api/auth/signup')
      .send({ ...newUser, username: 'other', email: 'ASHA@example.com' });
    const sameUsername = await request(app)
      .post('/api/auth/signup')
      .send({ ...newUser, email: 'other@example.com' });

    expect(sameEmail.status).toBe(409);
    expect(sameUsername.status).toBe(409);
  });

  it('rejects invalid input with 400', async () => {
    const res = await request(app)
      .post('/api/auth/signup')
      .send({ ...newUser, password: 'short' });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/password/i);
  });
});

describe('signin', () => {
  it('signs in with the right password (email is case-insensitive)', async () => {
    await request(app).post('/api/auth/signup').send(newUser);
    const agent = request.agent(app);
    const res = await agent
      .post('/api/auth/signin')
      .send({ email: 'ASHA@example.com', password: newUser.password });

    expect(res.status).toBe(200);
    expect(res.body.username).toBe('asha');
    expect((await agent.get('/api/auth/me')).status).toBe(200);
  });

  it('gives the same 401 for a wrong password and an unknown email', async () => {
    await request(app).post('/api/auth/signup').send(newUser);
    const wrongPassword = await request(app)
      .post('/api/auth/signin')
      .send({ email: newUser.email, password: 'wrong-password' });
    const unknownEmail = await request(app)
      .post('/api/auth/signin')
      .send({ email: 'nobody@example.com', password: 'wrong-password' });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
    expect(wrongPassword.headers['set-cookie']).toBeUndefined();
  });
});

describe('session', () => {
  it('me returns 401 without a session or with a forged cookie', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    const forged = await request(app).get('/api/auth/me').set('Cookie', 'cj_session=not-a-token');
    expect(forged.status).toBe(401);
  });

  it('me includes the liked and saved lists the pages read', async () => {
    const { agent } = await signedInUser();
    const me = await agent.get('/api/auth/me');
    expect(me.body.liked).toEqual([]);
    expect(me.body.save).toEqual([]);
  });

  it('signout ends the session', async () => {
    const { agent } = await signedInUser();
    expect((await agent.post('/api/auth/signout')).status).toBe(204);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  it('me returns 401 once the account no longer exists', async () => {
    const { agent, id } = await signedInUser();
    await prisma.user.delete({ where: { id } });
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  it('guest login works without credentials and reuses one guest account', async () => {
    const first = await request.agent(app).post('/api/auth/guest');
    const second = await request.agent(app).post('/api/auth/guest');
    expect(first.status).toBe(200);
    expect(second.body.$id).toBe(first.body.$id);
    expect(await prisma.user.count()).toBe(1);
  });

  it('protected routes need a session', async () => {
    expect((await request(app).get('/api/posts/recent')).status).toBe(401);
    expect((await request(app).get('/api/users')).status).toBe(401);
  });
});
