// @vitest-environment jsdom
import { expect, test, vi } from "vitest";
import { HEIGHT, WIDTH, restoreGame } from "./game";

const q = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
const action = (command: string) =>
  q<HTMLButtonElement>(`[data-action="${command}"]`).click();
const key = (target: EventTarget, key: string, code = "") =>
  target.dispatchEvent(
    new KeyboardEvent("keydown", {
      key,
      code,
      bubbles: true,
      cancelable: true,
    }),
  );
const tile = (x: number, y: number) =>
  q<HTMLButtonElement>(`.tile[data-x="${x}"][data-y="${y}"]`);
const storageKey = "oddwell-hospital-v1";

test("pointer blueprints are preview-only, validate doors, and recover from cancel or Escape", async () => {
  document.body.innerHTML = '<div id="app"></div>';
  localStorage.clear();
  vi.stubGlobal("requestAnimationFrame", () => 1);
  const prototype = HTMLDialogElement.prototype;
  const descriptors = Object.getOwnPropertyDescriptors(prototype);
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
    action("dialog-confirm");
    expect(q<HTMLButtonElement>('[data-action="build:groove"]').disabled).toBe(
      true,
    );
    const floor = q("#tiles");
    floor.getBoundingClientRect = () =>
      new DOMRect(0, 0, WIDTH * 10, HEIGHT * 10);
    floor.setPointerCapture = vi.fn();
    floor.hasPointerCapture = vi.fn(() => true);
    floor.releasePointerCapture = vi.fn();
    const pointer = (type: string, x: number, y: number, button = 0) => {
      const event = new MouseEvent(type, {
        clientX: x * 10 + 1,
        clientY: y * 10 + 1,
        button,
        bubbles: true,
        cancelable: true,
      });
      Object.defineProperty(event, "pointerId", { value: 3 });
      floor.dispatchEvent(event);
      return event;
    };
    pointer("pointerdown", 1, 1);
    expect(floor.setPointerCapture).not.toHaveBeenCalled();
    action("build:consult");
    pointer("pointerdown", 1, 1, 2);
    expect(floor.setPointerCapture).not.toHaveBeenCalled();
    pointer("pointerdown", 1, 1);
    pointer("pointermove", 3, 2);
    pointer("pointercancel", 3, 2);
    pointer("pointerup", 4, 4);
    expect(floor.releasePointerCapture).not.toHaveBeenCalled();
    expect(q(".ghost small").textContent).toBe("3×2");
    action("redraw-build");
    pointer("pointerdown", 3, 2);
    pointer("pointermove", 1, 1);
    pointer("pointerup", 1, 1);
    expect(floor.releasePointerCapture).toHaveBeenCalledWith(3);
    expect(q(".ghost small").textContent).toBe("3×2");
    expect(q("#plan-status").textContent).toContain("Click a corridor tile");
    tile(1, 1).click();
    expect(q(".ghost .door").classList.contains("south")).toBe(true);
    const sides = [
      [1, 0, "north"],
      [4, 1, "east"],
      [0, 1, "west"],
      [1, 3, "south"],
    ] as const;
    for (const [x, y, side] of sides) {
      tile(x, y).click();
      expect(q(".ghost .door").classList.contains(side)).toBe(true);
    }
    pointer("pointerdown", 5, 5);
    expect(floor.setPointerCapture).toHaveBeenCalledTimes(2);
    action("save");
    const initial = restoreGame(localStorage.getItem(storageKey)!);
    expect(initial.rooms).toHaveLength(0);
    key(document.body, "Escape");
    expect(q<HTMLElement>("#blueprint-controls").hidden).toBe(true);
    action("build:consult");
    tile(0, 0).click();
    tile(1, 2).click();
    const planInvalid = q(".ghost").classList.contains("invalid");
    expect(planInvalid).toBe(false);
    action("confirm-build");
    expect(q("#toast").textContent).toContain("Room built");
    action("build:echo");
    tile(0, 0).click();
    action("confirm-build");
    expect(q(".ghost").classList.contains("invalid")).toBe(true);
    expect(q("#room-art").querySelectorAll(".room")).toHaveLength(1);
    action("cancel-build");
    action("grant");
    expect(q("#grant").textContent).toContain("Grant received");
    action("save");
    const built = restoreGame(localStorage.getItem(storageKey)!);
    expect(built.rooms).toHaveLength(1);
    expect(built.grantUsed).toBe(true);
    expect(built.cash).toBe(initial.cash - built.rooms[0].purchasePrice + 1800);
    key(q("#pause"), " ", "Space");
    expect(q("#pause").textContent).toContain("Open clinic");
  } finally {
    for (const name of ["showModal", "close"]) {
      if (descriptors[name])
        Object.defineProperty(prototype, name, descriptors[name]);
      else Reflect.deleteProperty(prototype, name);
    }
    vi.unstubAllGlobals();
  }
});
