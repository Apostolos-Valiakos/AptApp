// The phone calendar's columns across (views/scheduler/phoneColumns.ts):
// 3 to 8, from a sideways pinch, each as wide as the screen allows.
import { beforeEach, describe, expect, test } from "vitest";
import { phoneColumnWidth, pinchColumns, setPhoneColumns, phoneColumns } from "../../client/src/views/scheduler/phoneColumns";

beforeEach(() => setPhoneColumns(3));

describe("phoneColumnWidth", () => {
  test("the screen less the time axis, shared out", () => {
    expect(phoneColumnWidth(390, 3)).toBe(115);
    expect(phoneColumnWidth(390, 6)).toBe(57);
    expect(phoneColumnWidth(390, 8)).toBe(43);
  });
});

describe("pinchColumns", () => {
  test("pinching in shows more columns; spreading out, fewer; never past 3–8", () => {
    expect(pinchColumns({ dx: 200, dy: 10 }, { dx: 100, dy: 12 }, 4)).toBe(8);
    expect(pinchColumns({ dx: 100, dy: 10 }, { dx: 200, dy: 12 }, 6)).toBe(3);
    expect(pinchColumns({ dx: 120, dy: 0 }, { dx: 180, dy: 0 }, 6)).toBe(4);
    expect(pinchColumns({ dx: 300, dy: 0 }, { dx: 60, dy: 0 }, 3)).toBe(8);
  });

  test("a small or up-and-down gesture leaves the columns alone", () => {
    expect(pinchColumns({ dx: 100, dy: 10 }, { dx: 115, dy: 10 }, 4)).toBeNull();
    expect(pinchColumns({ dx: 50, dy: 100 }, { dx: 90, dy: 250 }, 4)).toBeNull();
  });
});

describe("setPhoneColumns", () => {
  test("kept on the device, within 3–8", () => {
    setPhoneColumns(12);
    expect(phoneColumns.value).toBe(8);
    expect(localStorage.getItem("scheduler.phoneColumns")).toBe("8");
    setPhoneColumns(1);
    expect(phoneColumns.value).toBe(3);
  });
});
