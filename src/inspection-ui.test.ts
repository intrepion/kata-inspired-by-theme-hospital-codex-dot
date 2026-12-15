// @vitest-environment jsdom
import { expect, test, vi } from "vitest";
import {
  assignStaff,
  buildRoom,
  createGame,
  door,
  ENTRANCE,
  hireStaff,
  restoreGame,
  saveGame,
  SCENARIOS,
  step,
  type Game,
} from "./game";

const storageKey = "oddwell-hospital-v1";
const node = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
const click = (action: string) =>
  node<HTMLButtonElement>(`[data-action="${action}"]`).click();
function clinic() {
  const g = createGame();
  for (const [kind, x, y, role] of [
    ["consult", 1, 1, "clinician"],
    ["echo", 3, 3, "technician"],
  ] as const) {
    expect(buildRoom(g, kind, x, y)).toBe("");
    expect(hireStaff(g, role)).toBe("");
    expect(assignStaff(g, g.staff.at(-1)!.id, g.rooms.at(-1)!.id)).toBe("");
  }
  return g;
}

test("the inspector updates queued services, cash warnings, and the next-hospital action", async () => {
  document.body.innerHTML = '<div id="app"></div>';
  localStorage.clear();
  let frame: FrameRequestCallback | undefined;
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => {
    frame = fn;
    return 1;
  });
  const proto = HTMLDialogElement.prototype;
  const original = Object.getOwnPropertyDescriptors(proto);
  Object.defineProperty(proto, "showModal", {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = true;
    },
  });
  Object.defineProperty(proto, "close", {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = false;
    },
  });
  try {
    await import("./main");
    click("save");
    expect(localStorage.getItem(storageKey)).toBeNull();
    click("dialog-confirm");
    const load = (g: Game) => {
      expect(restoreGame(saveGame(g))).toEqual(g);
      localStorage.setItem(storageKey, saveGame(g));
      click("load");
      click("dialog-confirm");
    };
    const g = clinic(),
      room = g.rooms[0];
    g.tick = 20;
    for (const mode of ["waiting", "waiting", "walking", "service"] as const) {
      const location = mode === "walking" ? ENTRANCE : door(room);
      g.patients.push({
        id: g.nextId++,
        ailment: "echo",
        stage: "consult",
        mode,
        target: room.id,
        ...location,
        arrived: 5,
        patience: 100,
        progress: 0,
      });
      g.spawned++;
    }
    load(g);
    expect(node("#notice").textContent).toMatch(/Bottleneck at Consultation/);
    click("panel:patients");
    expect(node("#sidebar").textContent).toMatch(/Queued at room/);
    expect(node("#sidebar").textContent).toMatch(/Walking to room/);
    click("panel:rooms");
    click(`inspect:${room.id}`);
    expect(node("#room-queue").textContent).toBe("3");
    expect(node("#service-status").textContent).toContain("0% complete");
    let now = performance.now();
    frame?.((now += 100));
    click("pause");
    frame?.((now += 100));
    expect(node("#service-status").textContent).toContain("0% complete");
    frame?.((now += 1000));
    expect(node("#service-status").textContent).not.toMatch(/ · 0% complete/);
    click("pause");
    const funds = clinic();
    funds.expenses += funds.cash + 50;
    funds.cash = -50;
    funds.staff[0].name = "Ari & Rowan";
    load(funds);
    expect(node("#notice").textContent).toMatch(/Cash is tight/);
    expect(node("#app").textContent).toContain("−$50");
    click("panel:staff");
    expect(node("#sidebar").textContent).toContain("Treatment rooms only");
    expect(node("#sidebar").textContent).toContain("Ari & Rowan");
    expect(node("#sidebar").innerHTML).toContain("Ari &amp; Rowan");
    const assignment = node<HTMLSelectElement>("select[data-staff]");
    assignment.value = "";
    assignment.dispatchEvent(new Event("change", { bubbles: true }));
    click("save");
    expect(
      restoreGame(localStorage.getItem(storageKey)!).staff[0].room,
    ).toBeNull();
    const restoredAssignment = node<HTMLSelectElement>("select[data-staff]");
    restoredAssignment.value = String(room.id);
    restoredAssignment.dispatchEvent(new Event("change", { bubbles: true }));
    click("build:consult");
    click("pause");
    frame?.((now += 1000));
    expect(node("#preview .ghost")).not.toBeNull();
    click("pause");
    click("cancel-build");
    expect(node("select[data-staff] option[disabled]")).not.toBeNull();
    click("panel:rooms");
    click(`inspect:${room.id}`);
    expect(node("#service-status").textContent).toContain(
      "Ready for the next patient",
    );
    const assign = node<HTMLSelectElement>("select[data-room]");
    assign.value = "";
    assign.dispatchEvent(new Event("change", { bubbles: true }));
    click("pause");
    frame?.((now += 1000));
    expect(node("#service-status").textContent).toContain(
      "Waiting for an assigned staff member",
    );
    click("pause");

    const won = clinic();
    for (let i = 0; i < 720 && won.status === "active"; i++) step(won);
    expect(won.status).toBe("won");
    load(won);
    expect(node("#dialog-title").textContent).toMatch(
      /Accreditation, achieved/,
    );
    expect(node("#dialog-content").textContent).toMatch(
      /COUNCIL ACCREDITATION/,
    );
    click("close-dialog");
    click("panel:staff");
    expect(
      node<HTMLButtonElement>('[data-action="hire:expert"]').disabled,
    ).toBe(true);
    expect(node<HTMLSelectElement>("select[data-staff]").disabled).toBe(true);
    click("panel:rooms");
    click("inspect:" + won.rooms[0].id);
    expect(node<HTMLSelectElement>("select[data-room]").disabled).toBe(true);
    expect(
      node<HTMLButtonElement>('[data-action="sell:' + won.rooms[0].id + '"]')
        .disabled,
    ).toBe(true);
    const terminalSpace = new KeyboardEvent("keydown", {
      code: "Space",
      bubbles: true,
      cancelable: true,
    });
    document.body.dispatchEvent(terminalSpace);
    expect(terminalSpace.defaultPrevented).toBe(true);
    click("results");
    click("dialog-confirm");
    expect(node("#scenario-name").textContent).toBe(SCENARIOS[1].name);
    expect(node("#room-art").querySelectorAll(".room")).toHaveLength(0);
    expect(restoreGame(localStorage.getItem(storageKey)!).status).toBe("won");
  } finally {
    for (const key of ["showModal", "close"] as const) {
      if (original[key]) Object.defineProperty(proto, key, original[key]);
      else Reflect.deleteProperty(proto, key);
    }
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
