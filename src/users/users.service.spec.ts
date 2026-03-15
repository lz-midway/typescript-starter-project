import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { UsersService } from './users.service';
import { User } from './entities/user.entity';

const mockUserRepo = () => ({
  create: jest.fn(),
  save: jest.fn(),
  find: jest.fn(),
  findOne: jest.fn(),
  remove: jest.fn(),
});

describe('UsersService', () => {
  let service: UsersService;
  let repo: ReturnType<typeof mockUserRepo>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: getRepositoryToken(User), useFactory: mockUserRepo },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
    repo = module.get(getRepositoryToken(User));
  });

  it('creates and saves a user', async () => {
    const user = { id: 1, name: 'Alice', events: [] } as User;
    repo.create.mockReturnValue(user);
    repo.save.mockResolvedValue(user);
    expect(await service.create({ name: 'Alice' })).toEqual(user);
  });

  it('returns all users with events', async () => {
    const users = [{ id: 1, name: 'Alice', events: [] }];
    repo.find.mockResolvedValue(users);
    const result = await service.findAll();
    expect(result).toEqual(users);
    expect(repo.find).toHaveBeenCalledWith({ relations: ['events'] });
  });

  it('returns a user by id', async () => {
    const user = { id: 1, name: 'Alice', events: [] };
    repo.findOne.mockResolvedValue(user);
    expect(await service.findOne(1)).toEqual(user);
  });

  it('throws NotFoundException for unknown user', async () => {
    repo.findOne.mockResolvedValue(null);
    await expect(service.findOne(99)).rejects.toThrow(NotFoundException);
  });

  // ── remove ──────────────────────────────────────────────────────────────────

  describe('remove', () => {
    it('removes the found user', async () => {
      const user = { id: 1, name: 'Alice', events: [] } as User;
      repo.findOne.mockResolvedValue(user);
      repo.remove.mockResolvedValue(user);

      await service.remove(1);

      expect(repo.findOne).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 1 } }),
      );
      expect(repo.remove).toHaveBeenCalledWith(user);
    });

    it('throws NotFoundException when removing unknown user', async () => {
      repo.findOne.mockResolvedValue(null);
      await expect(service.remove(99)).rejects.toThrow(NotFoundException);
      expect(repo.remove).not.toHaveBeenCalled();
    });
  });
});