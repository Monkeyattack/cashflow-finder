import { randomUUID } from 'crypto';
import { pool, queries } from '../database';
import type { PipelineEventType, AgentName, PipelineEvent } from '../../types';

type EventHandler = (event: PipelineEvent) => Promise<void>;

/**
 * Simple in-process event bus backed by PostgreSQL for persistence.
 * Events flow through the pipeline: source_changed -> fetched -> classified -> ... -> published
 */
export class EventBus {
  private handlers = new Map<PipelineEventType, EventHandler[]>();

  on(eventType: PipelineEventType, handler: EventHandler): void {
    const existing = this.handlers.get(eventType) || [];
    existing.push(handler);
    this.handlers.set(eventType, existing);
  }

  async emit(
    runId: string,
    eventType: PipelineEventType,
    agentName: AgentName,
    payload: Record<string, unknown>
  ): Promise<string> {
    const eventId = randomUUID();

    // Persist the event
    await pool.query(queries.createPipelineEvent, [
      eventId,
      runId,
      eventType,
      agentName,
      JSON.stringify(payload),
    ]);

    // Dispatch to handlers
    const handlers = this.handlers.get(eventType) || [];
    for (const handler of handlers) {
      try {
        const event: PipelineEvent = {
          event_id: eventId,
          run_id: runId,
          event_type: eventType,
          agent_name: agentName,
          payload_json: payload,
          status: 'processing',
          created_at: new Date(),
          processed_at: null,
        };
        await handler(event);
        await pool.query(queries.completeEvent, [eventId, 'completed']);
      } catch (error) {
        console.error(`Event handler failed for ${eventType}:`, error);
        await pool.query(queries.completeEvent, [eventId, 'failed']);
      }
    }

    return eventId;
  }
}

export const eventBus = new EventBus();
