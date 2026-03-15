import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import request from 'supertest';
import { App } from 'supertest/types';
import { EventsModule } from '../src/events/events.module';
import { Event, EventStatus } from '../src/events/entities/event.entity';
import { User } from '../src/users/entities/user.entity';
import { UsersModule } from '../src/users/users.module';

describe('Events & Users (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot({
          type: 'better-sqlite3',
          database: ':memory:',
          entities: [Event, User],
          synchronize: true,
          dropSchema: true,
        }),
        EventsModule,
        UsersModule,
      ],
    }).compile();

    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
  });

  afterAll(async () => { await app.close(); });

  // ── Users CRUD ───────────────────────────────────────────────────────────────

  describe('Users', () => {
    let userId: number;

    it('POST /users creates a user', async () => {
      const res = await request(app.getHttpServer())
        .post('/users').send({ name: 'Alice' }).expect(201);
      expect(res.body.name).toBe('Alice');
      userId = res.body.id;
    });

    it('GET /users returns all users', async () => {
      const res = await request(app.getHttpServer()).get('/users').expect(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThan(0);
    });

    it('GET /users/:id returns the user', async () => {
      const res = await request(app.getHttpServer()).get(`/users/${userId}`).expect(200);
      expect(res.body.name).toBe('Alice');
    });

    it('GET /users/:id returns 404 for unknown user', () => {
      return request(app.getHttpServer()).get('/users/9999').expect(404);
    });
  });

  describe('Users DELETE', () => {
    let userId: number;
    let eventId: number;

    beforeEach(async () => {
      // Create a fresh user
      const userRes = await request(app.getHttpServer())
        .post('/users').send({ name: 'ToDelete' });
      userId = userRes.body.id;

      // Create an event with that user as invitee
      const eventRes = await request(app.getHttpServer())
        .post('/events')
        .send({
          title: 'Temp Event',
          status: EventStatus.TODO,
          startTime: '2024-07-01T10:00:00Z',
          endTime: '2024-07-01T11:00:00Z',
          inviteeIds: [userId],
        });
      eventId = eventRes.body.id;
    });

    it('DELETE /users/:id deletes the user', async () => {
      await request(app.getHttpServer()).delete(`/users/${userId}`).expect(204);
      await request(app.getHttpServer()).get(`/users/${userId}`).expect(404);
    });

    it('DELETE /users/:id returns 404 for unknown user', () => {
      return request(app.getHttpServer()).delete('/users/9999').expect(404);
    });

    it('DELETE /users/:id removes user from event invitees', async () => {
      await request(app.getHttpServer()).delete(`/users/${userId}`).expect(204);

      // Event should still exist
      const eventRes = await request(app.getHttpServer())
        .get(`/events/${eventId}`).expect(200);

      // But the deleted user should no longer be in invitees
      const inviteeIds = eventRes.body.invitees.map((i: { id: number }) => i.id);
      expect(inviteeIds).not.toContain(userId);
    });
  });

  // ── Events CRUD ──────────────────────────────────────────────────────────────

  describe('Events CRUD', () => {
    let eventId: number;
    let userId: number;

    beforeAll(async () => {
      const res = await request(app.getHttpServer())
        .post('/users').send({ name: 'Bob' });
      userId = res.body.id;
    });

    it('POST /events creates an event with invitees', async () => {
      const res = await request(app.getHttpServer())
        .post('/events')
        .send({ title: 'Sprint Planning', status: EventStatus.TODO, startTime: '2024-06-01T10:00:00Z', endTime: '2024-06-01T11:00:00Z', inviteeIds: [userId] })
        .expect(201);
      expect(res.body.title).toBe('Sprint Planning');
      expect(res.body.invitees).toHaveLength(1);
      eventId = res.body.id;
    });

    it('POST /events rejects invalid body (missing required field)', () => {
      return request(app.getHttpServer())
        .post('/events')
        .send({ title: 'No Status' })
        .expect(400);
    });

    it('GET /events returns all events', async () => {
      const res = await request(app.getHttpServer()).get('/events').expect(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('GET /events/:id returns the event', async () => {
      const res = await request(app.getHttpServer()).get(`/events/${eventId}`).expect(200);
      expect(res.body.title).toBe('Sprint Planning');
    });

    it('GET /events/:id returns 404 for unknown event', () => {
      return request(app.getHttpServer()).get('/events/9999').expect(404);
    });

    it('DELETE /events/:id deletes the event', async () => {
      await request(app.getHttpServer()).delete(`/events/${eventId}`).expect(204);
      await request(app.getHttpServer()).get(`/events/${eventId}`).expect(404);
    });
  });

  // ── MergeAll ─────────────────────────────────────────────────────────────────

  describe('MergeAll', () => {
    let userId: number;

    // Each test gets a fresh user to avoid state bleed
    beforeEach(async () => {
      const res = await request(app.getHttpServer())
        .post('/users').send({ name: 'Charlie' });
      userId = res.body.id;
    });

    it('returns empty array for user with no events', async () => {
      const res = await request(app.getHttpServer())
        .post(`/users/${userId}/events/merge`).expect(201);
      expect(res.body).toEqual([]);
    });

    it('returns 404 for unknown user', () => {
      return request(app.getHttpServer()).post('/users/9999/events/merge').expect(404);
    });

    it('merges two overlapping events — titles, descriptions, time span', async () => {
      await request(app.getHttpServer()).post('/events').send({ title: 'E1', description: 'First', status: EventStatus.TODO, startTime: '2024-06-10T14:00:00Z', endTime: '2024-06-10T15:00:00Z', inviteeIds: [userId] });
      await request(app.getHttpServer()).post('/events').send({ title: 'E2', description: 'Second', status: EventStatus.TODO, startTime: '2024-06-10T14:45:00Z', endTime: '2024-06-10T16:00:00Z', inviteeIds: [userId] });

      const res = await request(app.getHttpServer())
        .post(`/users/${userId}/events/merge`).expect(201);

      expect(res.body).toHaveLength(1);
      expect(res.body[0].title).toBe('E1/E2');
      expect(res.body[0].description).toBe('First\nSecond');
      expect(new Date(res.body[0].startTime).toISOString()).toBe('2024-06-10T14:00:00.000Z');
      expect(new Date(res.body[0].endTime).toISOString()).toBe('2024-06-10T16:00:00.000Z');
    });

    it('does not merge non-overlapping events', async () => {
      await request(app.getHttpServer()).post('/events').send({ title: 'Morning', status: EventStatus.TODO, startTime: '2024-06-11T09:00:00Z', endTime: '2024-06-11T10:00:00Z', inviteeIds: [userId] });
      await request(app.getHttpServer()).post('/events').send({ title: 'Afternoon', status: EventStatus.TODO, startTime: '2024-06-11T14:00:00Z', endTime: '2024-06-11T15:00:00Z', inviteeIds: [userId] });

      const res = await request(app.getHttpServer())
        .post(`/users/${userId}/events/merge`).expect(201);
      expect(res.body).toHaveLength(2);
    });

    it('status merge: IN_PROGRESS wins over TODO', async () => {
      await request(app.getHttpServer()).post('/events').send({ title: 'A', status: EventStatus.TODO, startTime: '2024-06-12T10:00:00Z', endTime: '2024-06-12T11:00:00Z', inviteeIds: [userId] });
      await request(app.getHttpServer()).post('/events').send({ title: 'B', status: EventStatus.IN_PROGRESS, startTime: '2024-06-12T10:30:00Z', endTime: '2024-06-12T12:00:00Z', inviteeIds: [userId] });

      const res = await request(app.getHttpServer())
        .post(`/users/${userId}/events/merge`).expect(201);
      expect(res.body[0].status).toBe(EventStatus.IN_PROGRESS);
    });

    it('status merge: TODO + COMPLETED = TODO', async () => {
      await request(app.getHttpServer()).post('/events').send({ title: 'A', status: EventStatus.TODO, startTime: '2024-06-13T10:00:00Z', endTime: '2024-06-13T11:00:00Z', inviteeIds: [userId] });
      await request(app.getHttpServer()).post('/events').send({ title: 'B', status: EventStatus.COMPLETED, startTime: '2024-06-13T10:30:00Z', endTime: '2024-06-13T12:00:00Z', inviteeIds: [userId] });

      const res = await request(app.getHttpServer())
        .post(`/users/${userId}/events/merge`).expect(201);
      expect(res.body[0].status).toBe(EventStatus.TODO);
    });

    it('invitees are the union of all merged events invitees', async () => {
      const u2Res = await request(app.getHttpServer()).post('/users').send({ name: 'Dana' });
      const u2Id = u2Res.body.id;

      await request(app.getHttpServer()).post('/events').send({ title: 'X', status: EventStatus.TODO, startTime: '2024-06-14T10:00:00Z', endTime: '2024-06-14T11:00:00Z', inviteeIds: [userId] });
      await request(app.getHttpServer()).post('/events').send({ title: 'Y', status: EventStatus.TODO, startTime: '2024-06-14T10:30:00Z', endTime: '2024-06-14T12:00:00Z', inviteeIds: [userId, u2Id] });

      // Trigger merge from userId's perspective
      const res = await request(app.getHttpServer())
        .post(`/users/${userId}/events/merge`).expect(201);
      const mergedInviteeIds = res.body[0].invitees.map((i: { id: number }) => i.id);
      expect(mergedInviteeIds).toContain(userId);
      expect(mergedInviteeIds).toContain(u2Id);
    });
  });
});