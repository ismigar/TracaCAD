// Pointer Events reports zero pressure for a pen lift. Coalesced pointermove
// samples are chronological and already include the final measured position.
export function sculptPressure(event, modulate = true) {
  if (event.pointerType !== 'pen') return 1
  const pressure = Number.isFinite(event.pressure)
    ? Math.max(0, Math.min(1, event.pressure))
    : (event.buttons & 1 ? .5 : 0)
  return modulate || !pressure ? pressure : 1
}

export function penSamples(event) {
  if (event.pointerType !== 'pen' || typeof event.getCoalescedEvents !== 'function') return [event]
  const samples = event.getCoalescedEvents()
  return samples?.length ? samples : [event]
}
