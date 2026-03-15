import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { User } from '../users/entities/user.entity';
import { CreateEventDto } from './dto/create-event.dto';
import { Event, EventStatus } from './entities/event.entity';

@Injectable()
export class EventsService {
  constructor(
    @InjectRepository(Event)
    private readonly eventRepository: Repository<Event>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  async create(dto: CreateEventDto): Promise<Event> {
    const { inviteeIds, ...rest } = dto;

    let invitees: User[] = [];
    if (inviteeIds && inviteeIds.length > 0) {
      invitees = await this.userRepository.findBy({ id: In(inviteeIds) });
    }

    const event = this.eventRepository.create({
      ...rest,
      startTime: new Date(rest.startTime),
      endTime: new Date(rest.endTime),
      invitees,
    });

    return this.eventRepository.save(event);
  }

  async findAll(): Promise<Event[]> {
    return this.eventRepository.find({ relations: ['invitees'] });
  }

  async findOne(id: number): Promise<Event> {
    const event = await this.eventRepository.findOne({
      where: { id },
      relations: ['invitees'],
    });
    if (!event) throw new NotFoundException(`Event #${id} not found`);
    return event;
  }

  async remove(id: number): Promise<void> {
    const event = await this.findOne(id);
    await this.eventRepository.remove(event);
  }

  async mergeAllForUser(userId: number): Promise<Event[]> {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      relations: ['events', 'events.invitees'],
    });
    if (!user) throw new NotFoundException(`User #${userId} not found`);

    const events = user.events;
    if (events.length < 2) return events;

    // Sort by startTime ascending
    const sorted = [...events].sort(
      (a, b) => a.startTime.getTime() - b.startTime.getTime(),
    );

    // Group into clusters of overlapping events
    const groups = this.groupOverlapping(sorted);

    for (const group of groups) {
      if (group.length < 2) continue;
      await this.mergeGroup(group);
    }

    // Reload from DB to return fresh, accurate state
    const refreshed = await this.userRepository.findOne({
      where: { id: userId },
      relations: ['events', 'events.invitees'],
    });
    return refreshed?.events ?? [];
  }

  // ─── Private Helpers ─────────────────────────────────────────────────────────

  private groupOverlapping(sorted: Event[]): Event[][] {
    const groups: Event[][] = [];
    let current: Event[] = [sorted[0]];
    let maxEnd = sorted[0].endTime.getTime();

    for (let i = 1; i < sorted.length; i++) {
      const ev = sorted[i];
      if (ev.startTime.getTime() < maxEnd) {
        // Overlaps with current group
        current.push(ev);
        maxEnd = Math.max(maxEnd, ev.endTime.getTime());
      } else {
        groups.push(current);
        current = [ev];
        maxEnd = ev.endTime.getTime();
      }
    }
    groups.push(current);
    return groups;
  }

  private async mergeGroup(group: Event[]): Promise<void> {
    // Titles: "title1/title2/title3"
    const title = group.map((e) => e.title).join('/');

    // Descriptions: combine non-empty ones with newline, preserving order
    const description =
      group
        .map((e) => e.description ?? '')
        .filter(Boolean)
        .join('\n') || null;

    const status = this.resolveStatus(group.map((e) => e.status));

    const startTime = new Date(
      Math.min(...group.map((e) => e.startTime.getTime())),
    );
    const endTime = new Date(
      Math.max(...group.map((e) => e.endTime.getTime())),
    );

    // Union of all invitees across the group
    const inviteeMap = new Map<number, User>();
    for (const ev of group) {
      for (const u of ev.invitees) {
        inviteeMap.set(u.id, u);
      }
    }

    const merged = this.eventRepository.create({
      title,
      description,
      status,
      startTime,
      endTime,
      invitees: [...inviteeMap.values()],
    });

    await this.eventRepository.save(merged);

    // Delete old events — TypeORM automatically cleans up the junction table
    await this.eventRepository.remove(group);
  }

  private resolveStatus(statuses: EventStatus[]): EventStatus {
    const unique = new Set(statuses);
    // All same → keep it
    if (unique.size === 1) return statuses[0];
    // Any IN_PROGRESS → IN_PROGRESS
    if (unique.has(EventStatus.IN_PROGRESS)) return EventStatus.IN_PROGRESS;
    // TODO + COMPLETED (no IN_PROGRESS) → TODO
    return EventStatus.TODO;
  }
}