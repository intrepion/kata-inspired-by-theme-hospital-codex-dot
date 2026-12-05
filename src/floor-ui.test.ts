// @vitest-environment jsdom
import { expect, test, vi } from "vitest";
import { restoreGame } from "./game";

const el = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
const action = (command: string) =>
  el<HTMLButtonElement>(`[data-action="${command}"]`).click();
const title = () => el("#dialog-title").textContent;
const saved = () => restoreGame(localStorage.getItem("oddwell-hospital-v1")!);
const select = (selector: string, value: string) => {
  const input = el<HTMLInputElement>(selector);
  input.value = value;
  input.dispatchEvent(new Event("change", { bubbles: true }));
};

test("floor planning, room assignment and saved hospital restore keep costs and staff consistent", async () => {
  document.body.innerHTML = '<div id="app"></div>';
  localStorage.clear();
  let frame: FrameRequestCallback | undefined;
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => {
    frame = fn;
    return 1;
  });
  const prototype = HTMLDialogElement.prototype;
  const modal = Object.getOwnPropertyDescriptor(prototype, "showModal");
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
    expect(el<HTMLDialogElement>("#dialog").open).toBe(true);
    action("dialog-confirm");
    action("help");
    expect(title()).toMatch(/peculiar care/i);
    el("#dialog").dispatchEvent(new Event("cancel", { cancelable: true }));
    expect(el<HTMLDialogElement>("#dialog").open).toBe(false);
    action("load");
    expect(el("#toast").textContent).toMatch(/No hospital saved/);
    action("save");
    const empty = saved();
    expect(empty.rooms).toHaveLength(0);
    action("build:consult");
    expect(el("#plan-status").textContent).toMatch(/No cash spent/);
    select('[data-blueprint="x"]', "4");
    select('[data-blueprint="y"]', "3");
    select('[data-blueprint="width"]', "3");
    select('[data-blueprint="height"]', "4");
    select('[data-blueprint="side"]', "west");
    select('[data-blueprint="offset"]', "2");
    expect(el("#preview .door").classList.contains("west")).toBe(true);
    action("save");
    expect(saved().cash).toBe(empty.cash);
    action("confirm-build");
    expect(el("#toast").textContent).toMatch(/Room built/);
    action("save");
    const built = saved();
    const room = built.rooms[0];
    expect(room).toMatchObject({
      x: 3,
      y: 2,
      width: 3,
      height: 4,
      entry: { side: "west", offset: 1 },
    });
    expect(built.cash).toBe(empty.cash - room.purchasePrice);
    action("panel:staff");
    action("hire:clinician");
    const assignment = el<HTMLSelectElement>("select[data-staff]");
    select("select[data-staff]", String(room.id));
    action("save");
    const staffed = saved();
    expect(staffed.staff[0].room).toBe(room.id);
    expect(assignment.dataset.staff).toBe(String(staffed.staff[0].id));
    action("panel:rooms");
    el('.tile[data-x="0"][data-y="0"]').click();
    action(`inspect:${room.id}`);
    expect(el("#service-status").textContent).toBeTruthy();
    action(`sell:${room.id}`);
    expect(title()).toMatch(/Sell this room/);
    action("close-dialog");
    action(`sell:${room.id}`);
    action("dialog-confirm");
    expect(el("#toast").textContent).not.toMatch(/Room blocked/);
    action("load");
    expect(title()).toMatch(/Load your saved hospital/);
    action("dialog-confirm");
    action("save");
    expect(saved()).toEqual(staffed);
    el('.tile[data-x="3"][data-y="2"]').click();
    const roomSelect = `select[data-room="${room.id}"]`;
    select(roomSelect, "");
    action("save");
    expect(saved().staff[0].room).toBeNull();
    select(roomSelect, String(staffed.staff[0].id));
    action("save");
    expect(saved().staff[0].room).toBe(room.id);
    action("panel:staff");
    const dismiss = `dismiss:${staffed.staff[0].id}`;
    action(dismiss);
    expect(title()).toMatch(/Dismiss/);
    action("close-dialog");
    expect(el(`[data-action="${dismiss}"]`)).not.toBeNull();
    action(dismiss);
    action("dialog-confirm");
    action("save");
    expect(saved().staff).toHaveLength(0);
    const brokenStorage = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw Error("Storage denied");
      });
    action("save");
    expect(el("#toast").textContent).toContain("Saving is unavailable");
    brokenStorage.mockRestore();
    action("panel:patients");
    action("speed:4");
    action("pause");
    frame?.(performance.now() + 1000);
    action("save");
    expect(saved().tick).toBeGreaterThan(staffed.tick);
    action("restart");
    action("close-dialog");
    action("restart");
    action("dialog-confirm");
    expect(saved().rooms).toHaveLength(1);
    expect(el<HTMLDialogElement>("#dialog").open).toBe(true);
    action("dialog-confirm");
    action("save");
    expect(saved().rooms).toHaveLength(0);
  } finally {
    if (modal) Object.defineProperty(prototype, "showModal", modal);
    else Reflect.deleteProperty(prototype, "showModal");
    if (close) Object.defineProperty(prototype, "close", close);
    else Reflect.deleteProperty(prototype, "close");
    vi.unstubAllGlobals();
  }
}, 25000);
