import { describe, expect, it, vi } from "vitest";
import { bootstrapApp } from "./bootstrap";

describe("bootstrapApp", () => {
  it("waits for native deep-link registration before mounting", async () => {
    const events: string[] = [];
    let releaseRegistration!: () => void;
    const registration = new Promise<void>((resolve) => { releaseRegistration = resolve; });

    const run = bootstrapApp(
      async () => { events.push("register-start"); await registration; events.push("register-finish"); },
      () => { events.push("mount"); },
    );

    await Promise.resolve();
    expect(events).toEqual(["register-start"]);

    releaseRegistration();
    await run;
    expect(events).toEqual(["register-start", "register-finish", "mount"]);
  });

  it("still mounts the app if native listener registration fails", async () => {
    const error = new Error("listener unavailable");
    const onError = vi.fn();
    const mount = vi.fn();

    await bootstrapApp(async () => { throw error; }, mount, onError);

    expect(onError).toHaveBeenCalledWith(error);
    expect(mount).toHaveBeenCalledOnce();
  });
});
