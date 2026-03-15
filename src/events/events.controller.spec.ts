import { Test, TestingModule } from '@nestjs/testing';
import { EventStatus } from './entities/event.entity';
import { EventsController } from './events.controller';
import { EventsService } from './events.service';

const mockEventsService = () => ({
  create: jest.fn(),
  findAll: jest.fn(),
  findOne: jest.fn(),
  remove: jest.fn(),
});

describe('EventsController', () => {
  let controller: EventsController;
  let service: ReturnType<typeof mockEventsService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [EventsController],
      providers: [{ provide: EventsService, useFactory: mockEventsService }],
    }).compile();

    controller = module.get<EventsController>(EventsController);
    service = module.get(EventsService);
  });

  it('create delegates to service', async () => {
    const dto = { title: 'Test', status: EventStatus.TODO, startTime: '2024-01-01T10:00:00Z', endTime: '2024-01-01T11:00:00Z' };
    service.create.mockResolvedValue({ id: 1, ...dto });
    expect(await controller.create(dto)).toMatchObject({ id: 1, title: 'Test' });
  });

  it('findAll delegates to service', async () => {
    service.findAll.mockResolvedValue([]);
    expect(await controller.findAll()).toEqual([]);
  });

  it('findOne delegates to service with parsed id', async () => {
    service.findOne.mockResolvedValue({ id: 5 });
    expect(await controller.findOne(5)).toMatchObject({ id: 5 });
    expect(service.findOne).toHaveBeenCalledWith(5);
  });

  it('remove delegates to service', async () => {
    service.remove.mockResolvedValue(undefined);
    await controller.remove(3);
    expect(service.remove).toHaveBeenCalledWith(3);
  });
});