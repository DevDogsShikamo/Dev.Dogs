// iOS Safari sends deviceorientation only after a permission asked from a tap (Custom Inclinacion listens for it).
// Other browsers have no such function and just send the events.
type ConPermiso = { requestPermission?: () => Promise<string> };
const sensor = (): ConPermiso | undefined => (globalThis as unknown as { DeviceOrientationEvent?: ConPermiso }).DeviceOrientationEvent;

export function movimientoPidePermiso(): boolean {
  return typeof sensor()?.requestPermission === "function";
}

export function pedirMovimiento(): void {
  sensor()?.requestPermission?.().catch(() => undefined);
}
