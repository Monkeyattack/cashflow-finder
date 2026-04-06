import type { PipelineEvent, AgentName, PipelineEventType } from '../../types';
import { eventBus } from '../pipeline/EventBus';

/**
 * Base class for all pipeline agents.
 * Each agent processes an incoming event and emits the next event in the chain.
 */
export abstract class BaseAgent {
  abstract readonly name: AgentName;
  abstract readonly outputEvent: PipelineEventType;

  abstract process(event: PipelineEvent): Promise<void>;

  protected async emit(
    runId: string,
    payload: Record<string, unknown>
  ): Promise<string> {
    return eventBus.emit(runId, this.outputEvent, this.name, payload);
  }

  protected log(message: string, data?: unknown): void {
    console.log(`[${this.name}] ${message}`, data ?? '');
  }

  protected error(message: string, err?: unknown): void {
    console.error(`[${this.name}] ERROR: ${message}`, err ?? '');
  }
}
