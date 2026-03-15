import { Test, TestingModule } from '@nestjs/testing';
import { EventsService } from '../events/events.service';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

const mockUsersService = () => ({
  create: jest.fn(),
  findAll: jest.fn(),
  findOne: jest.fn(),
  remove: jest.fn(),
});
const mockEventsService = () => ({ mergeAllForUser: jest.fn() });

describe('UsersController', () => {
  let controller: UsersController;
  let usersService: ReturnType<typeof mockUsersService>;
  let eventsService: ReturnType<typeof mockEventsService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [
        { provide: UsersService, useFactory: mockUsersService },
        { provide: EventsService, useFactory: mockEventsService },
      ],
    }).compile();

    controller = module.get<UsersController>(UsersController);
    usersService = module.get(UsersService);
    eventsService = module.get(EventsService);
  });

  it('create delegates to usersService', async () => {
    usersService.create.mockResolvedValue({ id: 1, name: 'Alice' });
    expect(await controller.create({ name: 'Alice' })).toMatchObject({ name: 'Alice' });
  });

  it('findAll delegates to usersService', async () => {
    usersService.findAll.mockResolvedValue([]);
    expect(await controller.findAll()).toEqual([]);
  });

  it('findOne delegates to usersService', async () => {
    usersService.findOne.mockResolvedValue({ id: 1, name: 'Alice' });
    expect(await controller.findOne(1)).toMatchObject({ id: 1 });
  });

  it('remove delegates to usersService', async () => {
    usersService.remove.mockResolvedValue(undefined);
    await controller.remove(1);
    expect(usersService.remove).toHaveBeenCalledWith(1);
  });

  it('mergeAll delegates to eventsService with userId', async () => {
    eventsService.mergeAllForUser.mockResolvedValue([]);
    expect(await controller.mergeAll(1)).toEqual([]);
    expect(eventsService.mergeAllForUser).toHaveBeenCalledWith(1);
  });
});