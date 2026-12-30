import type {
  SharedResizeObserverInterface,
  SharedResizeObserverResizeHandlerInterface,
} from '@internetarchive/shared-resize-observer';

/**
 * A shared resize observer that only records which handlers it's holding
 */
export class TrackingResizeObserver implements SharedResizeObserverInterface {
  readonly handlers = new Set<SharedResizeObserverResizeHandlerInterface>();

  addObserver(options: {
    handler: SharedResizeObserverResizeHandlerInterface;
  }): void {
    this.handlers.add(options.handler);
  }

  removeObserver(options: {
    handler: SharedResizeObserverResizeHandlerInterface;
  }): void {
    this.handlers.delete(options.handler);
  }

  shutdown(): void {
    this.handlers.clear();
  }
}
