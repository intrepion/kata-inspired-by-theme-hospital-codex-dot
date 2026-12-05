// @vitest-environment jsdom
import { expect, test, vi } from "vitest";
import {
  assignStaff,
  buildRoom,
  createGame,
  hireStaff,
  restoreGame,
  saveGame,
  SCENARIOS,
  step,
  type RoomKind,
} from "./game";

const query = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
const click = (command: string) =>
  query<HTMLButtonElement>(`[data-action="${command}"]`).click();
const storageKey = "oddwell-hospital-v1";

test("a staffed saved campaign reaches its award; invalid saves and the award cannot spend resources", async () => {
  const city = createGame(2);
  const kinds: RoomKind[] = ["consult", ...SCENARIOS[2].ailments];
  const sites: [number, number][] = [
    [1, 1],
    [3, 3],
    [7, 1],
    [8, 3],
  ];
  kinds.forEach((kind, i) => {
    expect(buildRoom(city, kind, ...sites[i])).toBe("");
    expect(hireStaff(city, i === 0 ? "clinician" : "technician")).toBe("");
    expect(
      assignStaff(city, city.staff.at(-1)!.id, city.rooms.at(-1)!.id),
    ).toBe("");
  });
  const expected = restoreGame(saveGame(city));
  while (expected.status === "active") step(expected);
  expect(expected.status).toBe("won");
  document.body.innerHTML = '<div id="app"></div>';
  localStorage.clear();
  let raf: FrameRequestCallback | undefined;
  vi.stubGlobal("requestAnimationFrame", (next: FrameRequestCallback) => {
    raf = next;
    return 1;
  });
  const prototype = HTMLDialogElement.prototype;
  const open = Object.getOwnPropertyDescriptor(prototype, "showModal");
  const close = Object.getOwnPropertyDescriptor(prototype, "close");
  Object.defineProperty(prototype, "showModal", {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = true;
    },
  });
  Object.defineProperty(prototype, "close", {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = false;
    },
  });
  try {
    await import("./main");
    click("dialog-confirm");
    localStorage.setItem(storageKey, "broken hospital");
    click("load");
    expect(query("#toast").textContent?.toLowerCase()).toMatch(
      /invalid|damaged|save/,
    );
    expect(query("#room-art").querySelectorAll(".room")).toHaveLength(0);
    localStorage.setItem(storageKey, saveGame(city));
    click("load");
    click("dialog-confirm");
    expect(query("#scenario-name").textContent).toBe(SCENARIOS[2].name);
    expect(query("#room-art").querySelectorAll(".room")).toHaveLength(4);
    expect(query("#people").querySelectorAll(".staff-dot")).toHaveLength(4);
    expect(query<HTMLButtonElement>("#pause").textContent).toContain(
      "Open clinic",
    );
    click("panel:patients");
    click("speed:4");
    const space = new KeyboardEvent("keydown", {
      code: "Space",
      bubbles: true,
      cancelable: true,
    });
    document.body.dispatchEvent(space);
    expect(space.defaultPrevented).toBe(true);
    let now = performance.now();
    let witnessedTreatment = false;
    let witnessedConsultation = false;
    for (let f = 0; f < 180 && !query<HTMLDialogElement>("#dialog").open; f++) {
      raf?.((now += 1000));
      witnessedTreatment ||= /In treatment/.test(
        query("#sidebar").textContent ?? "",
      );
      witnessedConsultation ||= /In consultation/.test(
        query("#sidebar").textContent ?? "",
      );
    }
    expect(witnessedTreatment).toBe(true);
    expect(witnessedConsultation).toBe(true);
    expect(query("#dialog-title").textContent).toContain(
      "A wonderfully odd success",
    );
    expect(query("#dialog-content").textContent).toContain(
      "ODDWELL EXCELLENCE AWARD",
    );
    expect(query<HTMLButtonElement>("#pause").disabled).toBe(true);
    click("close-dialog");
    click("save");
    expect(restoreGame(localStorage.getItem(storageKey)!)).toEqual(expected);
    click("results");
    click("dialog-confirm");
    expect(query("#scenario-name").textContent).toBe(SCENARIOS[0].name);
    expect(restoreGame(localStorage.getItem(storageKey)!)).toEqual(expected);
    click("dialog-confirm");
    const lost = createGame(1);
    while (lost.status === "active") step(lost);
    expect(lost.status).toBe("lost");
    localStorage.setItem(storageKey, saveGame(lost));
    click("load");
    click("dialog-confirm");
    expect(query("#dialog-title").textContent).toContain(
      "Time for a fresh start",
    );
    expect(query("#dialog-content").textContent).toContain(lost.reason);
    click("dialog-confirm");
    expect(query("#scenario-name").textContent).toBe(SCENARIOS[1].name);
    expect(query("#room-art").querySelectorAll(".room")).toHaveLength(0);
  } finally {
    if (open) Object.defineProperty(prototype, "showModal", open);
    else Reflect.deleteProperty(prototype, "showModal");
    if (close) Object.defineProperty(prototype, "close", close);
    else Reflect.deleteProperty(prototype, "close");
    vi.unstubAllGlobals();
  }
}, 25000);
