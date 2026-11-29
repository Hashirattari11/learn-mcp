type Notifier = () => void;

// A function reference, not request data: it points at the single handler's
// notify control, so a notification can reach an open listen stream. The
// default is a no-op until handler.ts wires it up.
let resourcesChanged: Notifier = () => {};

export function setResourcesNotifier(notifier: Notifier): void {
  resourcesChanged = notifier;
}

export function notifyResourcesChanged(): void {
  resourcesChanged();
}
