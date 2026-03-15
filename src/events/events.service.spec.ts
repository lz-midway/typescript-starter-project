import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { User } from '../users/entities/user.entity';
import { CreateEventDto } from './dto/create-event.dto';
import { Event, EventStatus } from './entities/event.entity';
import { EventsService } from './events.service';

const makeEvent = (overrides: Partial<Event> = {}): Event =>
  ({
    id: 1,
    title: 'Default',
    description: null,
    status: EventStatus.TODO,
    invitees: [],
    startTime: new Date('2024-01-01T10:00:00Z'),
    endTime: new Date('2024-01-01T11:00:00Z'),
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  }) as Event;

const mockEventRepo = () => ({
  create: jest.fn(),
  save: jest.fn(),
  find: jest.fn(),
  findOne: jest.fn(),
  findBy: jest.fn(),
  remove: jest.fn(),
});

const mockUserRepo = () => ({
  create: jest.fn(),
  save: jest.fn(),
  findOne: jest.fn(),
  findBy: jest.fn(),
});

describe('EventsService', () => {
  let service: EventsService;
  let eventRepo: ReturnType<typeof mockEventRepo>;
  let userRepo: ReturnType<typeof mockUserRepo>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EventsService,
        { provide: getRepositoryToken(Event), useFactory: mockEventRepo },
        { provide: getRepositoryToken(User), useFactory: mockUserRepo },
      ],
    }).compile();

    service = module.get<EventsService>(EventsService);
    eventRepo = module.get(getRepositoryToken(Event));
    userRepo = module.get(getRepositoryToken(User));
  });

  // ── create ──────────────────────────────────────────────────────────────────

  describe('create', () => {
    const dto: CreateEventDto = {
      title: 'Stand-up',
      status: EventStatus.TODO,
      startTime: '2024-01-01T09:00:00Z',
      endTime: '2024-01-01T09:15:00Z',
    };

    it('creates and saves an event with no invitees', async () => {
      const event = makeEvent({ title: 'Stand-up' });
      eventRepo.create.mockReturnValue(event);
      eventRepo.save.mockResolvedValue(event);

      const result = await service.create(dto);
      expect(result).toEqual(event);
      expect(eventRepo.save).toHaveBeenCalledWith(event);
    });

    it('loads invitees and attaches them before saving', async () => {
      const user: User = { id: 2, name: 'Alice', events: [] } as User;
      userRepo.findBy.mockResolvedValue([user]);
      const event = makeEvent({ invitees: [user] });
      eventRepo.create.mockReturnValue(event);
      eventRepo.save.mockResolvedValue(event);

      const result = await service.create({ ...dto, inviteeIds: [2] });
      expect(userRepo.findBy).toHaveBeenCalled();
      expect(result.invitees).toContain(user);
    });
  });

  // ── findAll ─────────────────────────────────────────────────────────────────

  describe('findAll', () => {
    it('returns all events with invitees relation', async () => {
      const events = [makeEvent({ id: 1 }), makeEvent({ id: 2 })];
      eventRepo.find.mockResolvedValue(events);
      expect(await service.findAll()).toEqual(events);
      expect(eventRepo.find).toHaveBeenCalledWith({ relations: ['invitees'] });
    });
  });

  // ── findOne ─────────────────────────────────────────────────────────────────

  describe('findOne', () => {
    it('returns the event when found', async () => {
      const event = makeEvent({ id: 1 });
      eventRepo.findOne.mockResolvedValue(event);
      expect(await service.findOne(1)).toEqual(event);
    });

    it('throws NotFoundException when event does not exist', async () => {
      eventRepo.findOne.mockResolvedValue(null);
      await expect(service.findOne(999)).rejects.toThrow(NotFoundException);
    });
  });

  // ── remove ──────────────────────────────────────────────────────────────────

  describe('remove', () => {
    it('removes the found event', async () => {
      const event = makeEvent({ id: 1 });
      eventRepo.findOne.mockResolvedValue(event);
      eventRepo.remove.mockResolvedValue(event);
      await service.remove(1);
      expect(eventRepo.remove).toHaveBeenCalledWith(event);
    });
  });

  // ── mergeAllForUser ──────────────────────────────────────────────────────────

  describe('mergeAllForUser', () => {
    it('throws NotFoundException when user does not exist', async () => {
      userRepo.findOne.mockResolvedValue(null);
      await expect(service.mergeAllForUser(99)).rejects.toThrow(NotFoundException);
    });

    it('returns empty array when user has no events', async () => {
      userRepo.findOne.mockResolvedValue({ id: 1, name: 'A', events: [] });
      expect(await service.mergeAllForUser(1)).toEqual([]);
    });

    it('returns single event unchanged', async () => {
      const e = makeEvent({ id: 1 });
      userRepo.findOne.mockResolvedValue({ id: 1, events: [e] });
      expect(await service.mergeAllForUser(1)).toEqual([e]);
    });

    it('leaves non-overlapping events untouched', async () => {
      const e1 = makeEvent({ id: 1, startTime: new Date('2024-01-01T09:00:00Z'), endTime: new Date('2024-01-01T10:00:00Z') });
      const e2 = makeEvent({ id: 2, startTime: new Date('2024-01-01T14:00:00Z'), endTime: new Date('2024-01-01T15:00:00Z') });
      const user = { id: 1, events: [e1, e2] };
      userRepo.findOne.mockResolvedValueOnce(user).mockResolvedValueOnce(user);

      const result = await service.mergeAllForUser(1);
      expect(eventRepo.save).not.toHaveBeenCalled();
      expect(result).toEqual([e1, e2]);
    });

    it('merges two overlapping events into one', async () => {
      const u: User = { id: 1, name: 'Alice', events: [] } as User;
      const e1 = makeEvent({ id: 1, title: 'E1', description: 'desc1', status: EventStatus.TODO, invitees: [u], startTime: new Date('2024-01-01T14:00:00Z'), endTime: new Date('2024-01-01T15:00:00Z') });
      const e2 = makeEvent({ id: 2, title: 'E2', description: 'desc2', status: EventStatus.TODO, invitees: [u], startTime: new Date('2024-01-01T14:45:00Z'), endTime: new Date('2024-01-01T16:00:00Z') });
      const merged = makeEvent({ id: 3, title: 'E1/E2', description: 'desc1\ndesc2', invitees: [u], startTime: new Date('2024-01-01T14:00:00Z'), endTime: new Date('2024-01-01T16:00:00Z') });

      userRepo.findOne
        .mockResolvedValueOnce({ id: 1, events: [e1, e2] })
        .mockResolvedValueOnce({ id: 1, events: [merged] });

      eventRepo.create.mockReturnValue(merged);
      eventRepo.save.mockResolvedValue(merged);
      eventRepo.remove.mockResolvedValue(undefined);

      const result = await service.mergeAllForUser(1);

      expect(eventRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'E1/E2', description: 'desc1\ndesc2' }),
      );
      expect(eventRepo.remove).toHaveBeenCalledWith([e1, e2]);
      expect(result).toEqual([merged]);
    });

    it('unions invitees from all events in the group', async () => {
      const u1: User = { id: 1, name: 'Alice', events: [] } as User;
      const u2: User = { id: 2, name: 'Bob', events: [] } as User;
      const e1 = makeEvent({ id: 1, invitees: [u1], startTime: new Date('2024-01-01T10:00:00Z'), endTime: new Date('2024-01-01T11:00:00Z') });
      const e2 = makeEvent({ id: 2, invitees: [u2], startTime: new Date('2024-01-01T10:30:00Z'), endTime: new Date('2024-01-01T12:00:00Z') });

      userRepo.findOne
        .mockResolvedValueOnce({ id: 1, events: [e1, e2] })
        .mockResolvedValueOnce({ id: 1, events: [] });
      eventRepo.create.mockImplementation((val) => val as Event);
      eventRepo.save.mockResolvedValue({});
      eventRepo.remove.mockResolvedValue(undefined);

      await service.mergeAllForUser(1);

      const createCall = eventRepo.create.mock.calls[0][0];
      expect(createCall.invitees).toHaveLength(2);
    });

    it('returns empty array if user cannot be reloaded after merge', async () => {
      const u: User = { id: 1, name: 'Alice', events: [] } as User;
      const e1 = makeEvent({
        id: 1,
        title: 'E1',
        invitees: [u],
        startTime: new Date('2024-01-01T10:00:00Z'),
        endTime: new Date('2024-01-01T11:00:00Z'),
      });
      const e2 = makeEvent({
        id: 2,
        title: 'E2',
        invitees: [u],
        startTime: new Date('2024-01-01T10:30:00Z'),
        endTime: new Date('2024-01-01T12:00:00Z'),
      });

      // First call loads the user with events to merge
      // Second call (reload after merge) returns null — triggering the ?? [] fallback
      userRepo.findOne
        .mockResolvedValueOnce({ id: 1, events: [e1, e2] })
        .mockResolvedValueOnce(null);

      eventRepo.create.mockImplementation((val) => val as Event);
      eventRepo.save.mockResolvedValue({});
      eventRepo.remove.mockResolvedValue(undefined);

      const result = await service.mergeAllForUser(1);
      expect(result).toEqual([]);
    });
  });

  // ── resolveStatus (private, tested directly) ────────────────────────────────

  describe('resolveStatus', () => {
    const resolve = (statuses: EventStatus[]) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (service as any)['resolveStatus'](statuses) as EventStatus;

    it('keeps status when all events share the same status', () => {
      expect(resolve([EventStatus.COMPLETED, EventStatus.COMPLETED])).toBe(EventStatus.COMPLETED);
    });

    it('returns IN_PROGRESS when at least one event is IN_PROGRESS', () => {
      expect(resolve([EventStatus.TODO, EventStatus.IN_PROGRESS])).toBe(EventStatus.IN_PROGRESS);
      expect(resolve([EventStatus.COMPLETED, EventStatus.IN_PROGRESS])).toBe(EventStatus.IN_PROGRESS);
    });

    it('returns TODO for TODO + COMPLETED mix (no IN_PROGRESS)', () => {
      expect(resolve([EventStatus.TODO, EventStatus.COMPLETED])).toBe(EventStatus.TODO);
    });
  });
});